const assert=require('node:assert/strict');
const {chromium,devices}=require('playwright');
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
(async()=>{const browser=await chromium.launch();try{
 for(const [name,opts] of [['phone',devices['Pixel 7']],['desktop',{viewport:{width:1440,height:900}}]]){
  const page=await browser.newPage(opts),errors=[];page.on('pageerror',e=>errors.push(e.message));let fail=false,offline=false,statusCalls=0,playerLoads=0;
  const rooms=[{id:5,name:'Committee Room 114',location:'Capitol Building, Springfield',audioOnly:false,virtual:false,vimeoId:'4443382',status:'online'},{id:6,name:'Committee Room 115',location:'Capitol Building, Springfield',audioOnly:false,virtual:false,vimeoId:'4443390',status:'offline'}];
  await page.route('**/*',route=>{const u=new URL(route.request().url());
   if(u.pathname.endsWith('/api/media')){statusCalls++;if(fail)return route.abort();const chamber=u.searchParams.get('chamber');return route.fulfill({contentType:'application/json',body:JSON.stringify({chamber,rooms:rooms.map(r=>({...r,status:offline?'offline':r.status})),stale:false,retrievedAt:new Date().toISOString()})});}
   if(u.hostname==='vimeo.com'){playerLoads++;return route.fulfill({contentType:'text/html',body:'<html><body>Test player</body></html>'});}
   return u.origin===new URL(base).origin&&!u.pathname.includes('/api/')?route.continue():route.abort();
  });
  await page.goto(base);await page.locator('#house a[href*="view=media"]').click();
  await page.getByText('1 feed is live.',{exact:true}).waitFor();
  assert.equal(await page.locator('.media-room').count(),2);
  await page.getByRole('button',{name:'Committee Room 114',exact:true}).click();
  const iframe=page.locator('.media-screen iframe');await iframe.waitFor();assert.match(await iframe.getAttribute('src'),/vimeo.com\/event\/4443382\/embed\/interaction/);
  await page.frameLocator('.media-screen iframe').getByText('Test player').waitFor();
  await iframe.evaluate(n=>n.dataset.preserved='yes');
  await page.getByRole('button',{name:'Refresh availability'}).click();await page.getByRole('button',{name:'Refresh availability'}).isEnabled();
  await page.waitForTimeout(100);assert.equal(await iframe.getAttribute('data-preserved'),'yes');assert.equal(playerLoads,1);
  fail=true;await page.getByRole('button',{name:'Refresh availability'}).click();await page.getByText('Live availability is temporarily unavailable. You can still try a room or open ILGA.',{exact:true}).waitFor();
  assert.equal(await page.locator('.media-badge.online').count(),0);assert.equal(await iframe.getAttribute('data-preserved'),'yes');
  fail=false;offline=true;await page.getByRole('button',{name:'Refresh availability'}).click();await page.getByText('No feeds are currently live. Select a room to open its player.',{exact:true}).waitFor();
  assert.equal(await iframe.getAttribute('data-preserved'),'yes');
  await page.getByRole('button',{name:'Committee Room 115',exact:true}).click();assert.match(await iframe.getAttribute('src'),/4443390/);assert.equal(await page.locator('iframe').count(),1);
  await page.screenshot({path:'/tmp/bill-media-'+name+'.png'});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByRole('button',{name:'Close player'}).click();assert.equal(await page.locator('.media-screen iframe').count(),0);
  await page.getByRole('link',{name:'Senate',exact:true}).last().click();await page.getByRole('heading',{name:'Senate Live Audio/Video'}).waitFor();assert.match(page.url(),/chamber=Senate/);
  assert.deepEqual(errors,[]);await page.close();console.log(name,'native media navigation, room switching, uninterrupted refresh, outage recovery and layout pass');
 }
 const page=await browser.newPage();await page.addInitScript(()=>{Date.now=()=>Date.parse('2027-01-13T18:00:01Z');});
 await page.route('**/api/**',r=>r.abort());await page.goto(base+'?view=media&chamber=House&room=5');await page.getByRole('heading',{name:'House Live Audio/Video'}).waitFor();assert.equal(new URL(page.url()).searchParams.get('view'),'media');assert.equal(await page.locator('.media-screen iframe').count(),1);await page.close();
 console.log('Live media remains current across assembly handover');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
