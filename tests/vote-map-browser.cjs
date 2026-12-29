// The vote map on Votes pages, with every outside source blocked and ILGA's page and the feed's
// answer replaced by samples.
const assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),{gunzipSync}=require('node:zlib');
const {chromium,devices}=require('playwright');
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
const at='https://www.ilga.gov/Documents/legislation/votehistory/',row=(href,label,chamber)=>'<tr><td><a href="'+href+'">'+label+'</a></td><td>'+chamber+'</td></tr>';
const page=(ga,number)=>'<div class="tab-content"><table><thead><tr><th>Voting Record</th><th>Chamber</th></tr></thead><tbody>'+row(at+ga+'/house/'+ga+'00'+number+'_05272026_007000T.pdf',number+' - Third Reading - May 27, 2026','House')+row(at+ga+'/senate/'+ga+'00'+number+'_05212026_015000T.pdf',number+' - Third Reading - May 21, 2026','Senate')+
 '</tbody></table><table><thead><tr><th>Committee Hearing Votes</th><th>Chamber</th></tr></thead><tbody>'+row(at+ga+'/house/committeevotes/x_47211.pdf',number+' - Executive - May 26, 2026','House')+'</tbody></table></div>';
const bill=JSON.parse(gunzipSync(readFileSync('web/classic/bill-snapshots/104-SB0315.json.gz')));
const source=bill.markup.match(/href="([^"]*\/VoteHistory\?[^"]*)"/i)[1].replace(/&amp;/g,'&'),votesUrl=new URL(source,bill.officialUrl).href;
const house='N'+'Y'.repeat(57)+'P'+'Y'.repeat(20)+'V'.repeat(20)+'E'.repeat(10)+'A'.repeat(8)+'-',senate='Y'.repeat(30)+'N'.repeat(29);
const seat=n=>n===59?['Daniel Didech','D','3347']:['Member '+n,n%2?'D':'R',String(n)];
const answer=ga=>({ga,issued:'12/28/2026 10:45 PM',seatings:{H0:[...house].map((v,i)=>v==='-'?null:seat(i+1)),S0:[...senate].map((_,i)=>seat(i+1))},
 votes:[{chamber:'House',motion:'Third reading',date:'2026-05-27',votes:house,seating:'H0'},{chamber:'Senate',motion:'Third reading',date:'2026-05-21',votes:senate,seating:'S0'}]});
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const [name,opts] of [['phone',devices['Pixel 7']],['desktop',{viewport:{width:1440,height:900}}]]){
   const errors=[],asked=[];let fail=true;
   const context=await browser.newContext(opts),p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
   await p.route('**/*',route=>{
    const u=new URL(route.request().url());if(u.origin!==new URL(base).origin)return route.abort();
    const json=data=>route.fulfill({json:data,headers:{'access-control-allow-origin':'*'}});
    if(u.pathname.endsWith('/api/bill-votes')){asked.push(u.search);if(fail){fail=false;return route.fulfill({status:502,body:''});}return json(answer(Number(u.searchParams.get('ga'))));}
    if(u.pathname.endsWith('/api/bill')&&u.searchParams.get('document'))return json({markup:page(104,'SB0315'),officialUrl:votesUrl,retrievedAt:new Date().toISOString(),number:'SB0315',title:'',ga:104});
    if(u.pathname.endsWith('/api/archive'))return json({ga:103,markup:page(103,'HB0001'),officialUrl:'https://www.ilga.gov/Legislation/BillStatus/VoteHistory?DocNum=1&DocTypeID=HB&GAID=17&LegId=1&SessionID=112',retrievedAt:new Date().toISOString(),witnesses:{}});
    return u.pathname.includes('/api/')?route.abort():route.continue();
   });
   const fold=p.locator('.vmap'),fits=()=>p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
   await p.goto(base+'?view=bill&type=SB&number=315&document='+encodeURIComponent(votesUrl));await fold.waitFor();
   // Folded under the floor votes, above the committee votes, and nothing is fetched yet.
   assert.equal(await fold.evaluate(e=>e.open),false);assert.equal(asked.length,0);
   assert.ok(await fold.evaluate(e=>/Voting Record/.test(e.previousElementSibling.textContent)&&/Committee/.test(e.nextElementSibling.textContent)));
   await fold.locator('summary').first().click();await p.getByRole('button',{name:'Try again'}).click();
   await p.locator('.vmap-frame').waitFor();assert.equal(asked.length,2);assert.match(asked[1],/ga=104&type=SB&number=315&session=114/);
   assert.match((await p.locator('.vmap-key').innerText()).replace(/\s+/g,' '),/^Yea 77 Nay 1 Present 1 Not voting 20 Excused 10 Absent 8 Vacant seat 1$/);
   const top=await fold.evaluate(e=>e.getBoundingClientRect().top);assert.ok(top>=-1&&top<innerHeightOf(opts),name+' heading stays in view: '+top);
   if(name==='phone'){assert.equal(await p.locator('.vmap-panel:visible').count(),1);await p.getByRole('button',{name:'Chicago area',exact:true}).click();assert.equal(await p.locator('.vmap-panel:visible').getAttribute('data-view'),'metro');}
   else assert.equal(await p.locator('.vmap-panel:visible').count(),3);
   // A tap names the district, its member and the vote.
   const spot=await p.locator('.vmap-panel[data-view=metro] .vmap-labels text',{hasText:/^59$/}).evaluate(t=>{t.scrollIntoView({block:'center'});const r=t.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];});
   if(name==='phone')await p.touchscreen.tap(...spot);else await p.mouse.click(...spot);
   const tip=p.locator('.vmap-tip');await tip.waitFor();assert.equal((await tip.innerText()).replace(/\s+/g,' '),'House District 59 Daniel Didech (D) Present');
   assert.match(await tip.locator('a').getAttribute('href'),/view=profile&chamber=House&id=3347/);assert.ok(await fits());
   await fold.screenshot({path:'/tmp/bill-vote-map-'+name+'.png'});
   await p.locator('.vmap-list summary').click();assert.equal(await p.locator('.vmap-list tbody tr').count(),118);
   assert.match(await p.locator('.vmap-list tbody tr').last().innerText(),/118\s+—\s+Vacant seat/);
   await p.locator('.vmap-pick select').selectOption('1');await p.waitForFunction(()=>document.querySelectorAll('.vmap-list tbody tr').length===59);
   assert.ok(await fits());
   // The Votes page of an earlier assembly under the same lines has the map; the one before does not.
   const votes='/Legislation/BillStatus/VoteHistory?DocNum=1&DocTypeID=HB&GAID=17&LegId=1&SessionID=112';
   await p.goto(base+'?view=archive&ga=103&source='+encodeURIComponent(votes));await fold.waitFor();await fold.locator('summary').first().click();await p.locator('.vmap-frame').waitFor();
   assert.match(asked.at(-1),/ga=103&type=HB&number=1&session=112/);assert.match(await p.locator('.vmap-list a').first().getAttribute('href'),/view=archive&ga=103/);
   assert.deepEqual(errors,[]);await context.close();console.log(name,'vote map passed');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
function innerHeightOf(opts){return opts.viewport.height;}
