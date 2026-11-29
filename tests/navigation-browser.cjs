const assert=require('node:assert/strict');
const {chromium,devices}=require('playwright');
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
(async()=>{
 const browser=await chromium.launch();
 try {
  for(const [name,device] of [['phone',devices['Pixel 7']],['desktop',{viewport:{width:1440,height:900}}]]) {
   const page=await browser.newPage(device);
   await page.goto(base+'?view=bill&type=SB&number=315');
   const sponsor=page.locator('#bill .bill-lead').getByRole('link',{name:'Mary Edly-Allen',exact:true});
   await sponsor.waitFor({timeout:65000});
   const target=await sponsor.getAttribute('href');
   assert.match(target,/view=profile&chamber=Senate&id=3407/);
   await page.route('**/api/chamber?*',route=>route.abort());
   // Hold the main module to inspect what users see on a slow connection.
   let release;const gate=new Promise(resolve=>release=resolve);
   await page.route('**/classic.mjs',async route=>{await gate;await route.continue();});
   const documents=[];page.on('request',request=>{if(request.isNavigationRequest()&&request.frame()===page.mainFrame())documents.push(request.url());});
   await sponsor.click({noWaitAfter:true});
   await page.waitForURL(new URL(target,base).href,{waitUntil:'commit'});
   await page.locator('#chamberPage h1').filter({hasText:'Senate Member'}).waitFor();
   assert.equal(await page.locator('#home').isVisible(),false);
   assert.equal(await page.locator('#chamberPage [role=status]').textContent(),'');
   assert.deepEqual(documents,[new URL(target,base).href]);
   release();
   await page.locator('#chamberPage h1').filter({hasText:'Mary Edly-Allen'}).waitFor({timeout:3000});
   await page.goBack();
   await sponsor.waitFor({timeout:65000});
   await page.unroute('**/classic.mjs');
   await page.goto(base);assert.equal(await page.locator('#home').isVisible(),true);
   console.log(name,'direct sponsor navigation and no home-page flash with delayed scripts passed');
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
