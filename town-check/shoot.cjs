// Test only (never on main): pictures of the lists with ILGA's live roster.
const {chromium,devices}=require('playwright');
const base='http://127.0.0.1:10009/classic/',dir='town-check/out/';
(async()=>{
 const browser=await chromium.launch();
 const ids=Object.fromEntries(await Promise.all(['House','Senate'].map(async c=>[c,new Map((await (await fetch(base+'api/members?chamber='+c)).json()).members.map(m=>[m.district,m.url.split('/').at(-1)]))])));
 const sizes={desktop:{viewport:{width:1366,height:900}},phone:{...devices['iPhone 13'],defaultBrowserType:undefined}};
 const jobs=[['House',59,'Lake County','','Counties'],['House',59,'Cook County','','Counties'],['House',26,'Cook County','','Counties'],['Senate',30,'Lake County','','Counties'],['House',100,'Greene County','','Counties'],['House',59,'Buffalo Grove','']];
 await Promise.all(Object.entries(sizes).flatMap(([size,opts])=>jobs.map(async([c,n,place,level,list='Municipalities'],i)=>{
  const tag=size+'-'+(i+1)+'-'+c+n+'-'+place.split(' ')[0];
  try{
   const p=await browser.newPage(opts);p.on('pageerror',e=>console.log('PAGE ERROR',tag,e.message));
   await p.goto(base+'?view=profile&chamber='+c+'&id='+ids[c].get(n)+'#district-map');
   if(level.startsWith('Schools')){list=level==='Schools'?'High school':'Elementary';await p.locator('.dmap-level',{hasText:'Schools'}).click();if(level==='Schools-e')await p.locator('.dmap-set',{hasText:'Elementary'}).click();}
   const t=p.locator('.dmap-list:visible',{has:p.locator('.dmap-list-head',{hasText:new RegExp('^'+list)})});await t.waitFor({timeout:60000});
   if(level==='more')await t.getByRole('button',{name:/^Show all/}).click();
   const b=t.locator('.dmap-opens',{hasText:new RegExp('^'+place.replace(/[.]/g,'\\.'))}).first();await b.waitFor({timeout:60000});
   if(i===0){await p.evaluate(()=>0);await p.evaluate(()=>{const r=document.querySelectorAll('.dmap-opens')[0];});await b.evaluate(e=>scrollTo(0,e.getBoundingClientRect().top+scrollY-120));await p.screenshot({path:dir+tag+'-closed.png'});}
   await b.click();const box=p.locator('.dmap-who:visible .dmap-who-box');await box.waitFor();
   await p.waitForResponse(r=>/api\/members/.test(r.url()),{timeout:4000}).catch(()=>{});await p.waitForTimeout(1500);
   await b.evaluate(e=>scrollTo(0,e.getBoundingClientRect().top+scrollY-120));await p.waitForTimeout(200);
   await p.screenshot({path:dir+tag+'.png'});await box.screenshot({path:dir+tag+'-list.png'});
   if(n===59&&place==='Cook County'){await box.getByRole('button',{name:/^Show all 59/}).click();await box.screenshot({path:dir+tag+'-list-all.png'});console.log(tag,'all',(await box.innerText()).replace(/\s+/g,' '));}
   console.log(tag,'too wide by',await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),'|',(await box.innerText()).replace(/\s+/g,' '));
   await p.close();
  }catch(e){console.log('FAILED',tag,e.message.split('\n').slice(0,3).join(' '));}
 })));
 await browser.close();
})();
