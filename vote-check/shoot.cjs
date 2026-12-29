// Test only (never on main): opens real Votes pages with the vote map and saves pictures.
const {chromium,devices}=require('playwright');
const base='http://127.0.0.1:10009/classic/',dir='vote-check/shots/';
(async()=>{
 const browser=await chromium.launch(),step=async(name,f)=>{try{await f();console.log('ok',name);}catch(e){console.log('FAILED',name,e.message.split('\n').slice(0,3).join(' '));}};
 const phone=devices['iPhone 13'],desktop={viewport:{width:1366,height:900}},ipad={viewport:{width:820,height:1180},deviceScaleFactor:1.5,hasTouch:true};
 async function votes(opts,type,number){
  const page=await browser.newPage({...opts,defaultBrowserType:undefined});page.on('pageerror',e=>console.log('PAGE ERROR',e.message));
  await page.goto(base+'?view=bill&type='+type+'&number='+number);
  await page.getByRole('navigation',{name:'Bill records'}).getByRole('link',{name:'Votes',exact:true}).click({timeout:20000});
  await page.locator('.vmap').waitFor({timeout:30000});return page;
 }
 async function open(page){await page.locator('.vmap>summary').click();await page.locator('.vmap-frame').waitFor({timeout:20000});await page.waitForTimeout(500);}
 const facts=async page=>console.log(JSON.stringify(await page.evaluate(()=>({vote:document.querySelector('.vmap-one,.vmap-pick select')?.selectedOptions?.[0]?.textContent||document.querySelector('.vmap-one')?.textContent,key:document.querySelector('.vmap-key')?.innerText.replace(/\s+/g,' '),rows:document.querySelectorAll('.vmap-list tbody tr').length,wide:document.documentElement.scrollWidth-innerWidth,labels:[...document.querySelectorAll('.vmap-labels')].map(g=>g.childNodes.length),note:[...document.querySelectorAll('.vmap-note')].map(n=>n.textContent)}))));
 const shot=(page,name)=>page.screenshot({path:dir+name+'.png'});
 const clip=async(page,name)=>page.locator('.vmap').screenshot({path:dir+name+'.png'});
 await Promise.all([
  step('desktop SB315',async()=>{const p=await votes(desktop,'SB',315);await p.locator('.vmap').scrollIntoViewIfNeeded();await shot(p,'1-desktop-folded');await open(p);await facts(p);await clip(p,'2-desktop-sb315-house');
   await p.locator('.vmap-panel[data-view=metro] .vmap-d').nth(58).hover();await p.waitForTimeout(200);console.log('tip',await p.locator('.vmap-tip').innerText());await shot(p,'3-desktop-tip');
   await p.locator('.vmap-pick select').selectOption('1');await p.waitForTimeout(700);await facts(p);await clip(p,'4-desktop-sb315-senate');await p.locator('.vmap-list>summary').click();await clip(p,'5-desktop-list');}),
  step('desktop HB22',async()=>{const p=await votes(desktop,'HB',22);await open(p);console.log(await p.locator('.vmap-pick option').allInnerTexts());await facts(p);await clip(p,'6-desktop-hb22');}),
  step('desktop HB3799',async()=>{const p=await votes(desktop,'HB',3799);await open(p);await facts(p);await clip(p,'7-desktop-hb3799');
   const cdp=await p.context().newCDPSession(p);for(const type of ['deuteranopia','protanopia','achromatopsia']){await cdp.send('Emulation.setEmulatedVisionDeficiency',{type});await clip(p,'20-'+type);}}),
  step('phone HB3799',async()=>{const p=await votes(phone,'HB',3799);await open(p);await facts(p);await clip(p,'13-phone-hb3799');
   await p.getByRole('button',{name:'Chicago area',exact:true}).click();await p.waitForTimeout(300);await clip(p,'14-phone-hb3799-area');
   await p.getByRole('button',{name:'Chicago',exact:true}).click();await p.waitForTimeout(300);await clip(p,'15-phone-hb3799-chicago');}),
  step('desktop HB5281',async()=>{const p=await votes(desktop,'HB',5281);await open(p);await p.locator('.vmap-pick select').selectOption('1');await p.waitForTimeout(700);await facts(p);await clip(p,'16-desktop-hb5281');}),
  step('phone HB22',async()=>{const p=await votes(phone,'HB',22);await open(p);await facts(p);await clip(p,'8-phone-illinois');
   await p.getByRole('button',{name:'Chicago area',exact:true}).click();await p.waitForTimeout(300);await clip(p,'9-phone-area');
   await p.getByRole('button',{name:'Chicago',exact:true}).click();await p.waitForTimeout(300);const b=await p.locator('.vmap-panel[data-view=city] .vmap-labels text',{hasText:/^20$/}).boundingBox();await p.touchscreen.tap(b.x+b.width/2,b.y+b.height/2);await p.waitForTimeout(300);console.log('tap',await p.locator('.vmap-tip').innerText());await shot(p,'10-phone-chicago');}),
  step('ipad HB22',async()=>{const p=await votes(ipad,'HB',22);await open(p);await p.getByRole('button',{name:'Chicago area',exact:true}).click();await p.waitForTimeout(300);await facts(p);await shot(p,'11-ipad-area');}),
  step('archive HB4951',async()=>{const p=await browser.newPage(phone);p.on('pageerror',e=>console.log('PAGE ERROR',e.message));
   await p.goto(base+'?view=archive&ga=103&source='+encodeURIComponent('/Legislation/RegularSession/HB?DocTypeID=HB&GaId=17&SessionId=112&num1=4901&num2=5000'));
   await p.getByRole('link',{name:/^HB4951/}).first().click();await p.getByRole('link',{name:'Votes',exact:true}).first().click();console.log(p.url());await p.locator('.vmap').waitFor({timeout:30000});await open(p);console.log(await p.locator('.vmap-pick option').allInnerTexts());await facts(p);await clip(p,'12-phone-103rd');}),
  step('no floor vote',async()=>{const p=await browser.newPage(desktop);await p.goto(base+'?view=bill&type=HB&number=1');await p.getByRole('navigation',{name:'Bill records'}).getByRole('link',{name:'Votes',exact:true}).click({timeout:20000});await p.waitForTimeout(3000);console.log('HB1 maps',await p.locator('.vmap').count());}),
 ]);
 await browser.close();
})();
