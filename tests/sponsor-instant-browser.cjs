const assert=require('node:assert/strict');
const {chromium,devices}=require('playwright');
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
(async()=>{
 const browser=await chromium.launch();
 try{for(const [name,device] of [['phone',devices['Pixel 7']],['desktop',{viewport:{width:1440,height:900}}]]){
  for(const [type,first] of [['HB',1001],['HB',101],['HB',5601],['SB',301],['SB',4001]]){
   const page=await browser.newPage(device),errors=[];page.on('pageerror',e=>errors.push(e.message));
   // Each page has a new storage context. No feed response can provide these sponsors.
   await page.route('**/api/**',route=>route.abort());
   await page.goto(base+`?view=bills&type=${type}&first=${first}&last=${first+99}`);
   await page.locator('#billRows tr').nth(99).waitFor({timeout:3000});
   assert.equal(await page.locator('#billRows tr').count(),100);
   assert.equal(await page.locator('#billRows .bill-sponsors > div:first-child a').count(),100);
   assert.ok((await page.locator('#billRows .bill-sponsors').allTextContents()).every(s=>s.trim()),'all 100 sponsor cells appear without an API response');
   assert.doesNotMatch(await page.locator('#bills').innerText(),/Loading sponsors|Checking ILGA/);
   assert.match(await page.locator('#billRows .bill-sponsors a').first().getAttribute('href'),/view=profile/);
   if(type==='SB'&&first===301){
    const bill=page.locator('[data-bill="SB0315"]');
    assert.match(await bill.locator('.bill-sponsors em').innerText(),/Daniel Didech/);
    assert.match(await bill.locator('.bill-sponsors a').first().innerText(),/Mary Edly-Allen/);
    assert.match(await bill.getAttribute('class'),/bill-signed/);
   }
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.deepEqual(errors,[]);console.log(name,type,first,'100 sponsor rows visible with all APIs blocked');
   await page.close();
  }
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
