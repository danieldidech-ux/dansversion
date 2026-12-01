const assert=require('node:assert/strict');
const {chromium,devices}=require('playwright');
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
(async()=>{const browser=await chromium.launch();try{
 for(const [name,opts] of [['phone',devices['Pixel 7']],['desktop',{viewport:{width:1440,height:900}}]]){
  const context=await browser.newContext(opts),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));let fail=false,offline=false;
  const rooms=[{id:6,name:'Committee Room 115',location:'Capitol Building, Springfield',audioOnly:false,virtual:false,vimeoId:'4443390',status:'offline'},{id:5,name:'Committee Room 114',location:'Capitol Building, Springfield',audioOnly:false,virtual:false,vimeoId:'4443382',status:'online'},{id:7,name:'Committee Room 413',location:'Stratton Building, Springfield',audioOnly:true,virtual:false,vimeoId:'4443441',status:'offline'}];
  await context.route('**/*',route=>{const u=new URL(route.request().url());
   if(u.pathname.endsWith('/api/media')){if(fail)return route.abort();const chamber=u.searchParams.get('chamber');return route.fulfill({contentType:'application/json',body:JSON.stringify({chamber,rooms:rooms.map(r=>({...r,status:offline?'offline':r.status})),stale:false,retrievedAt:new Date().toISOString()})});}
   if(u.hostname==='www.ilga.gov')return route.fulfill({contentType:'text/html',body:'Official player destination test'});
   return u.origin===new URL(base).origin&&!u.pathname.includes('/api/')?route.continue():route.abort();
  });
  await page.goto(base);await page.locator('#house a[href*="view=media"]').click();
  await page.getByText('1 feed is live.',{exact:true}).waitFor();
  assert.equal(await page.locator('.media-room').count(),3);
  assert.match(await page.locator('.media-room').first().innerText(),/Committee Room 114/);
  assert.equal(await page.locator('iframe,video,audio').count(),0);
  for(const [label,id] of [['Committee Room 114','4443382'],['Committee Room 413','4443441']]){
   const link=page.getByRole('link',{name:label+' — opens on ILGA in a new tab',exact:true});
   assert.equal(await link.getAttribute('target'),'_blank');assert.equal(await link.getAttribute('rel'),'noopener');
   assert.equal(await link.getAttribute('href'),'https://www.ilga.gov/House/AudioVideo?video='+id);
   const [popup]=await Promise.all([page.waitForEvent('popup'),link.click()]);await popup.waitForLoadState();assert.equal(popup.url(),'https://www.ilga.gov/House/AudioVideo?video='+id);await popup.close();assert.match(page.url(),/view=media/);
  }
  fail=true;await page.getByRole('button',{name:'Refresh availability'}).click();await page.getByText('Live availability is temporarily unavailable. You can still try a room or open ILGA.',{exact:true}).waitFor();
  assert.equal(await page.locator('.media-badge.online').count(),0);assert.equal(await page.locator('.media-room a').count(),3);
  fail=false;offline=true;await page.getByRole('button',{name:'Refresh availability'}).click();await page.getByText('No feeds are currently live. Choose a room to check on ILGA.',{exact:true}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'/tmp/bill-media-'+name+'.png'});
  await page.getByRole('link',{name:'Senate',exact:true}).last().click();await page.getByRole('heading',{name:'Senate Live Audio/Video'}).waitFor();assert.match(page.url(),/chamber=Senate/);
  assert.deepEqual(errors,[]);await context.close();console.log(name,'native live directory, new-tab video/audio links, outage recovery, active-first ordering and layout pass');
 }
 const page=await browser.newPage();await page.addInitScript(()=>{Date.now=()=>Date.parse('2027-01-13T18:00:01Z');});
 await page.route('**/api/**',r=>r.abort());await page.goto(base+'?view=media&chamber=House');await page.getByRole('heading',{name:'House Live Audio/Video'}).waitFor();assert.equal(new URL(page.url()).searchParams.get('view'),'media');assert.equal(await page.locator('iframe,video,audio').count(),0);assert.ok(await page.locator('.media-room a').count()>10);await page.close();
 console.log('Live directory and fallback links survive assembly handover');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
