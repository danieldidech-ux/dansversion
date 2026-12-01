const assert=require('node:assert/strict');const {chromium,devices}=require('playwright');
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
(async()=>{const browser=await chromium.launch();try{
 for(const [name,opts] of [['phone',devices['Pixel 7']],['desktop',{viewport:{width:1440,height:900}}]]){
  const page=await browser.newPage(opts);let mode='live';await page.clock.install();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{const u=new URL(route.request().url());
   if(u.pathname.endsWith('/api/live-hearings'))return route.fulfill({contentType:'application/json',body:JSON.stringify({chamber:'House',hearings:mode==='live'?[{committeeId:'3222',hearingId:'23238',videoId:'4443382'}]:[],stale:mode==='failed'})});
   return u.origin===new URL(base).origin&&!u.pathname.includes('/api/')?route.continue():route.abort();
  });
  await page.goto(base+'?view=committees&chamber=House');
  const row=page.locator('tr').filter({has:page.getByRole('link',{name:/^Special Investigating(?: Committee)?$/i})});await row.waitFor();
  await page.waitForFunction(()=>document.querySelector('tr.hearing-live'));
  assert.equal(await page.locator('tr.hearing-live').count(),1);assert.equal(await row.evaluate(n=>getComputedStyle(n).animationName),'hearing-pulse');
  assert.equal(await row.locator('.hearing-live-badge').getAttribute('href'),'https://www.ilga.gov/House/AudioVideo?video=4443382');
  await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await row.evaluate(n=>getComputedStyle(n).animationName),'none');
  await page.getByRole('link',{name:/^Special Investigating(?: Committee)?$/i}).click();await page.locator('h1.hearing-live').waitFor();
  assert.equal(await page.locator('h1 .hearing-live-badge').count(),1);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:'/tmp/bill-hearing-live-'+name+'.png'});
  // A status refresh must remove the highlight and badge when the hearing ends.
  mode='ended';await page.clock.fastForward(21000);await page.waitForFunction(()=>!document.querySelector('.hearing-live'));
  assert.equal(await page.locator('.hearing-live-badge').count(),0);
  mode='failed';const checked=page.waitForResponse(r=>r.url().includes('/api/live-hearings'));await page.goto(base+'?view=committees&chamber=House');await checked;await page.locator('.chamber-content table').first().waitFor();assert.equal(await page.locator('.hearing-live').count(),0);
  assert.deepEqual(errors,[]);await page.close();console.log(name,'live committee row, detail heading, reduced motion and end/error clearing passed');
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
