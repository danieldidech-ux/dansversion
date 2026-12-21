const assert=require('node:assert/strict');
const {chromium,devices}=require('playwright');
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const bills=Array.from({length:100},(_,i)=>({number:'SB'+String(301+i).padStart(4,'0'),title:'Test bill '+(301+i),url:'https://www.ilga.gov/Legislation/BillStatus?DocTypeID=SB&DocNum='+(301+i)+'&GAID=18&SessionID=114&GA=104'}));
const withSponsors=bills.map(b=>({...b,retrievedAt:new Date(Date.now()+60000).toISOString(),summary:{senateSponsor:'Original Sponsor',houseSponsor:'Other Sponsor',senateSponsorId:'1',houseSponsorId:'2',bothChambers:true,billStatus:'both'}}));
(async()=>{
 const browser=await chromium.launch(process.env.CHROME_CHANNEL?{channel:process.env.CHROME_CHANNEL}:{});
 try{
 for(const [name,device]of [['phone',devices['Pixel 7']],['desktop',{viewport:{width:1440,height:900}}]]){
  const page=await browser.newPage(device),errors=[];page.on('pageerror',e=>errors.push(e.message));
  let docs=0,batchCalls=0,billCalls=0;page.on('request',r=>{if(r.isNavigationRequest()&&r.frame()===page.mainFrame())docs++;});
  await page.route('**/api/**',async route=>{
   const u=new URL(route.request().url()),send=data=>route.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(data)});
   if(u.pathname.endsWith('/chamber'))return route.abort();
   if(u.pathname.endsWith('/range'))return send({bills});
   if(u.pathname.endsWith('/range-sponsors')){batchCalls++;await pause(200);return send(batchCalls===1?{bills:[],pending:true,retryAfter:500}:{bills:withSponsors,pending:false});}
   if(u.pathname.endsWith('/bill')){billCalls++;const n=u.searchParams.get('number');await pause(150);return send({number:'SB'+n.padStart(4,'0'),title:'Test bill '+n,summary:withSponsors[0].summary,officialUrl:bills.find(b=>Number(b.number.slice(2))===Number(n)).url,markup:'<h2>Synopsis As Introduced</h2><div>Synopsis for bill '+n+'</div><table><tr><th>Date</th><th>Chamber</th><th>Action</th></tr><tr><td>1/1</td><td>Senate</td><td>Filed</td></tr></table>'});}
   return route.abort();
  });
  await page.goto(base+'?view=legislation');
  // Every saved range shows at once, with the ILGA index unavailable.
  const savedRanges=await page.evaluate(()=>JSON.parse(document.getElementById('legislation-seed').textContent).groups.reduce((n,g)=>n+g.ranges.length,0));
  assert.ok(savedRanges>140);
  assert.equal(await page.locator('.range-grid a').count(),savedRanges);
  assert.doesNotMatch(await page.locator('#chamberPage').innerText(),/Checking ILGA|Loading/);
  await page.getByRole('link',{name:'SB 0301–0400',exact:true}).click();
  await page.locator('#billRows tr').last().waitFor();
  await page.evaluate(()=>{window.sponsorCounts=[];const body=document.getElementById('billRows');new MutationObserver(()=>sponsorCounts.push([...body.querySelectorAll('.bill-sponsors')].filter(el=>el.textContent.includes('Original Sponsor')).length)).observe(body,{childList:true,subtree:true});});
  await page.waitForFunction(()=>[...document.querySelectorAll('#billRows .bill-sponsors')].filter(el=>el.textContent.includes('Original Sponsor')).length===100);
  assert.ok((await page.evaluate(()=>sponsorCounts)).every(n=>n===0||n===100),'sponsors must appear in one update');
  assert.ok(batchCalls<=3,'one batch, not 100 sponsor requests');
  assert.equal(await page.locator('#type').isDisabled(),false);
  const link=page.locator('#billRows tr[data-bill="SB0315"] td:first-child a');
  await link.scrollIntoViewIfNeeded();await link.dispatchEvent('pointerover');await pause(250);
  const before=docs,requests=billCalls,top=await page.evaluate(()=>scrollY);
  await link.click();
  await page.locator('#bill-actions').waitFor();
  assert.equal(docs,before,'bill click must not reload the document');
  assert.ok(billCalls<=requests+1,'opening a prefetched snapshot starts at most one background refresh');
  assert.match(await page.locator('#bill h1').innerText(),/SB0315/);
  assert.doesNotMatch(await page.locator('#bill [role=status]').innerText(),/Loading/);
  await page.screenshot({path:'/tmp/bill-fast-'+name+'.png'});
  await page.locator('#bill .back').click();
  await page.locator('#billRows').waitFor({state:'visible'});await pause(100);
  assert.equal(docs,before,'Back must reuse the retained list');
  assert.ok(Math.abs(await page.evaluate(()=>scrollY)-top)<5);
  await page.reload();await page.locator('#billRows tr').last().waitFor();
  assert.equal(await page.locator('#billRows .bill-sponsors em').count(),100,'saved sponsors render immediately on revisit');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const beforeHash=docs;await page.evaluate(()=>{location.hash='local-section';});await pause(100);assert.equal(docs,beforeHash,'ordinary fragment navigation must not reload');
  assert.deepEqual(errors,[]);console.log(name,'static directory, atomic 100 sponsors, cached reload, prefetched bill, no document navigation, Back position passed');
  await page.close();
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

