const assert=require('node:assert/strict');
const {chromium,devices}=require('playwright');
const {readFileSync}=require('node:fs');
const {gunzipSync}=require('node:zlib');
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
const original=JSON.parse(gunzipSync(readFileSync('web/classic/bill-snapshots/104-SB3527.json.gz')));
const fulltext=new URL(original.officialUrl);fulltext.pathname='/Legislation/BillStatus/FullText';
const fixture=(text,ago=0)=>({...original,retrievedAt:new Date(Date.now()-ago).toISOString(),markup:'<nav id="menuTabs"><a href="'+fulltext.href+'">Full Text</a></nav><h2>Statutes Amended In Order of Appearance</h2><p>765 ILCS 605/1</p><h2>Synopsis As Introduced</h2><div><p>'+text+'</p></div><div id="sponsorDiv">All saved sponsors</div><table><thead><tr><th>Date</th><th>Chamber</th><th>Action</th></tr></thead><tbody>'+Array.from({length:100},(_,i)=>'<tr><td>11/01/2026</td><td>Senate</td><td>Recorded action '+i+'</td></tr>').join('')+'</tbody></table>'});
const response=(route,data)=>route.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(data)});
(async()=>{const browser=await chromium.launch();try{
 for(const [name,opts]of [['phone',devices['Pixel 7']],['desktop',{viewport:{width:1440,height:900}}]]){
  const context=await browser.newContext(opts),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  // First visit: the entire overview works with every live data request blocked.
  await page.route('**/api/**',r=>r.abort());
  await page.goto(base+'?view=bills&type=SB&first=3501&last=3600');
  const bill=page.locator('#billRows tr[data-bill="SB3527"] td:first-child a');await bill.waitFor();
  const start=Date.now();await bill.click();await page.locator('#bill-actions').waitFor({timeout:2000});
  const elapsed=Date.now()-start;assert.ok(elapsed<2000,'cold saved overview is independent of the API');
  assert.match(await page.locator('#bill h1').innerText(),/SB3527.*CONDO/);
  assert.doesNotMatch(await page.locator('#bill [role=status]').innerText(),/Loading|could not/);
  await page.screenshot({path:'/tmp/bill-snapshot-'+name+'.png'});
  console.log(name,'SB3527 first-visit snapshot visible in',elapsed,'ms with the API blocked');
  await page.close();
  // Seed a prior successful visit, much older than the former one-minute/five-minute expiry.
  const seed=await context.newPage();await seed.route('**/snapshot-seed',r=>r.fulfill({contentType:'text/html',body:'<title>Seed cached record</title>'}));await seed.goto(new URL('snapshot-seed',base).href);
  const stale=fixture('Saved bill from a previous visit',2*86400000),savedText={...stale,officialUrl:fulltext.href,markup:'<div id="billtextanchor">Saved full text from a previous visit</div>'};
  await seed.evaluate(async({base,stale,savedText,documentUrl})=>{
   localStorage.clear();sessionStorage.clear();
   const cache=await caches.open('ogilga-bill-records-104-v2');
   await cache.put(new URL('saved-bill/104?number=3527&type=SB',base).href,new Response(JSON.stringify({at:Date.now()-2*86400000,record:stale})));
   const q=new URLSearchParams({document:documentUrl,number:'3527',type:'SB'});q.sort();
   await cache.put(new URL('saved-bill/104?'+q,base).href,new Response(JSON.stringify({at:Date.now()-2*86400000,record:savedText})));
  },{base,stale,savedText,documentUrl:fulltext.href});await seed.close();
  const revisit=await context.newPage();revisit.on('pageerror',e=>errors.push(e.message));
  let release,releaseText,requests=0;const gate=new Promise(r=>release=r),textGate=new Promise(r=>releaseText=r),fresh=fixture('Freshly updated bill record',-1000),freshText={...savedText,retrievedAt:fresh.retrievedAt,markup:'<div id="billtextanchor">Updated full text</div>'};
  await revisit.route('**/api/**',async r=>{const u=new URL(r.request().url());if(u.pathname.endsWith('/bill')&&u.searchParams.get('number')==='3527'&&!u.searchParams.has('document')){requests++;await gate;return response(r,fresh);}if(u.pathname.endsWith('/bill')&&u.searchParams.get('document')===fulltext.href){await textGate;return response(r,freshText);}return r.abort();});
  await revisit.goto(base+'?view=bills&type=SB&first=3501&last=3600');await revisit.locator('#billRows tr').last().waitFor();await revisit.locator('#filterBills').fill('3527');
  await revisit.locator('#billRows td:first-child a').click();await revisit.getByText('Saved bill from a previous visit',{exact:true}).waitFor({timeout:1500});
  await revisit.getByText('Statutes affected',{exact:true}).click();await revisit.evaluate(()=>scrollTo(0,700));
  const top=await revisit.evaluate(()=>scrollY);await revisit.waitForTimeout(650);
  assert.doesNotMatch(await revisit.locator('#bill [role=status]').innerText(),/Loading/);assert.equal(requests,1,'opening the snapshot starts exactly one background refresh');
  release();await revisit.getByText('Freshly updated bill record',{exact:true}).waitFor();
  assert.equal(await revisit.locator('#bill details').filter({hasText:'Statutes affected'}).evaluate(el=>el.open),true);
  assert.ok(Math.abs(await revisit.evaluate(()=>scrollY)-top)<5,'background refresh preserves reading position');
  await revisit.waitForFunction(async({base})=>{const r=await(await caches.open('ogilga-bill-records-104-v2')).match(new URL('saved-bill/104?number=3527&type=SB',base).href);return r&&(await r.text()).includes('Freshly updated bill record');},{base});
  await revisit.getByRole('navigation',{name:'Bill records'}).getByRole('link',{name:'Full Text',exact:true}).click();
  await revisit.getByText('Saved full text from a previous visit',{exact:true}).waitFor({timeout:1500});
  await revisit.getByRole('navigation',{name:'Bill records'}).getByRole('link',{name:'Overview',exact:true}).click();
  releaseText();await revisit.waitForTimeout(200);
  await revisit.getByText('Freshly updated bill record',{exact:true}).waitFor();assert.equal(await revisit.getByText('Updated full text',{exact:true}).count(),0,'a late document response cannot replace the selected overview');
  await revisit.getByRole('navigation',{name:'Bill records'}).getByRole('link',{name:'Full Text',exact:true}).click();
  await revisit.getByText('Updated full text',{exact:true}).waitFor({timeout:1500});
  await revisit.locator('#bill .back').click();await revisit.locator('#billRows').waitFor({state:'visible'});assert.equal(await revisit.locator('#filterBills').inputValue(),'3527');
  await revisit.close();
  // A new tab reuses the updated snapshot and remains readable when refresh fails.
  const reopened=await context.newPage();await reopened.addInitScript(()=>{const now=Date.now.bind(Date);Date.now=()=>now()+120000;});await reopened.route('**/api/**',r=>r.abort());await reopened.goto(base+'?view=bill&type=SB&number=3527');
  await reopened.getByText('Freshly updated bill record',{exact:true}).waitFor({timeout:1500});
  await reopened.waitForTimeout(650);assert.doesNotMatch(await reopened.locator('#bill [role=status]').innerText(),/Loading|could not/);assert.deepEqual(errors,[]);await context.close();
  console.log(name,'aged persistent snapshot, silent refresh, reading position, Back filter and new-tab persistence passed');
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
