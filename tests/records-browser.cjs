const assert=require('node:assert/strict');
const {chromium,devices}=require('playwright');
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
(async()=>{const browser=await chromium.launch();try{
 for(const [name,opts] of [['phone',devices['Pixel 7']],['desktop',{viewport:{width:1440,height:900}}]]){
  const page=await browser.newPage(opts),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===new URL(base).origin&&!u.pathname.includes('/api/')?route.continue():route.abort();});
  for(const chamber of ['House','Senate'])for(const kind of ['journals','transcripts']){
   await page.goto(base+'?'+new URLSearchParams({view:kind,chamber}));
   await page.locator('.record-list tbody tr').nth(89).waitFor();
   if(chamber==='House'&&kind==='journals')await page.screenshot({path:'/tmp/bill-records-'+name+'.png'});
   const first=page.locator('.record-list tbody a').first(),label=await first.innerText();
   await page.getByLabel('Find a record',{exact:false}).fill(label);
   assert.equal(await page.locator('.record-list tbody tr').count(),1);
   await page.locator('.record-list tbody a').click();
   const open=page.getByRole('link',{name:'Open saved PDF',exact:true});await open.waitFor();
   const pdf=await open.getAttribute('href');assert.equal(new URL(pdf).origin,new URL(base).origin);
   assert.equal(await page.locator('.record-document').getAttribute('src'),pdf);
   const response=await page.request.get(pdf);assert.equal(response.status(),200);assert.match(response.headers()['content-type'],/pdf/);assert.equal((await response.body()).subarray(0,5).toString(),'%PDF-');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.goBack();await page.locator('.record-list tbody tr').waitFor();assert.equal(await page.getByLabel('Find a record',{exact:false}).inputValue(),label);
  }
  await page.goto(base+'?view=bills&type=HB&first=1601&last=1700');await page.locator('#billRows tr').first().waitFor();
  const key=page.locator('#bills .bill-key');assert.equal(await key.locator('.bill-key-title').innerText(),'Bill status');
  assert.equal(await key.locator('span').count(),6);
  assert.equal(await key.locator('.signed').evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
  assert.equal(await key.locator('.signed').evaluate(el=>getComputedStyle(el,'::before').backgroundColor),'rgb(247, 237, 187)');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:'/tmp/bill-legend-'+name+'.png'});
  assert.deepEqual(errors,[]);await page.close();console.log(name,'native journals, transcripts, saved PDFs, return filter and refined legend pass with all external sources blocked');
 }
 const rollover=await browser.newPage();
 await rollover.addInitScript(()=>{Date.now=()=>Date.parse('2027-01-13T18:00:01Z');});
 await rollover.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===new URL(base).origin&&!u.pathname.includes('/api/')?route.continue():route.abort();});
 await rollover.goto(base+'?view=journals&chamber=House&ga=104');await rollover.locator('.record-list tbody tr').nth(100).waitFor();
 assert.match(await rollover.locator('.mast-edition').innerText(),/104th/);
 assert.match(await rollover.locator('.archive-warning').innerText(),/Historical/);
 await rollover.route('**/api/assembly-context',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({number:105,id:42,label:'105th General Assembly (2027-2028)',years:'2027-2028',regularSession:900,ready:true})}));
 await rollover.route('**/api/archive?*',r=>{const u=new URL(r.request().url());assert.equal(u.searchParams.get('ga'),'105');assert.equal(u.searchParams.get('source'),'/House/Journals');return r.fulfill({contentType:'application/json',body:JSON.stringify({ga:105,markup:'<h2>House Journals - 105th General Assembly (2027-2028)</h2><p>New assembly journal fixture</p>',officialUrl:'https://www.ilga.gov/House/Journals',retrievedAt:'2027-01-13T18:00:01Z'})});});
 await rollover.goto(base+'?view=journals&chamber=House');await rollover.getByText('New assembly journal fixture',{exact:true}).waitFor();
 assert.match(await rollover.locator('.mast-edition').innerText(),/105th/);assert.equal(await rollover.locator('.record-list').count(),0);await rollover.close();
 console.log('Record handover retains saved 104th documents and routes current requests to 105th');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
