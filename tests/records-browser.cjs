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
  assert.equal(await key.locator('span').count(),5);
  assert.equal(await key.locator('.signed').evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
  assert.equal(await key.locator('.signed').evaluate(el=>getComputedStyle(el,'::before').backgroundColor),'rgb(247, 237, 187)');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:'/tmp/bill-legend-'+name+'.png'});
  assert.deepEqual(errors,[]);await page.close();console.log(name,'native journals, transcripts, saved PDFs, return filter and refined legend pass with all external sources blocked');
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
