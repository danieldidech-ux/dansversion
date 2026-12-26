// Opening the folded District map near the end of a member page shows the section's top
// (heading, detail buttons and map), not its bottom; closing it keeps the heading on screen.
const assert=require('node:assert/strict');const pw=require('playwright');
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
const engine=process.env.BROWSER||'chromium';
(async()=>{const browser=await pw[engine].launch();try{
 const phone=engine==='webkit'?pw.devices['iPhone 13']:pw.devices['Pixel 7'];
 for(const [name,options] of [['phone',phone],['desktop',{viewport:{width:1440,height:900}}]]){
  const ctx=await browser.newContext(options),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'?view=profile&chamber=House&id=3347');
  const fold=page.locator('details.dmap-fold'),summary=fold.locator('summary');
  await summary.waitFor({timeout:5000});
  const view=()=>page.evaluate(()=>{const s=document.querySelector('details.dmap-fold>summary').getBoundingClientRect(),b=document.querySelector('.dmap-bar').getBoundingClientRect(),f=document.querySelector('.dmap-frame').getBoundingClientRect();
    return {summary:s.top,bar:b.top,frame:f.top,h:innerHeight,open:document.querySelector('details.dmap-fold').open};});
  const tap=()=>name==='phone'?summary.tap():summary.click();
  for(const round of [1,2]){
   // Like a reader who scrolled to the end of the page before opening the section.
   if(round===1)await page.keyboard.press('End');else await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));
   await page.waitForTimeout(400);
   console.log(engine,name,'round',round,'before open',JSON.stringify(await view()),'scrollY',await page.evaluate(()=>scrollY));
   await tap();await page.waitForTimeout(700);
   const v=await view();console.log(engine,name,'round',round,'after open',JSON.stringify(v));
   assert.ok(v.open,name+' opened');
   assert.ok(v.summary>=0&&v.summary<=v.h*0.35,name+' round '+round+': heading at the top, got '+JSON.stringify(v));
   assert.ok(v.bar>=0&&v.bar<v.h&&v.frame<v.h,name+' round '+round+': detail buttons and map in view, got '+JSON.stringify(v));
   await tap();await page.waitForTimeout(500);
   const c=await view();
   assert.ok(!c.open&&c.summary>=0&&c.summary<c.h,name+' round '+round+': closed heading stays on screen, got '+JSON.stringify(c));
  }
  // Opening while the heading is already near the top does not move the page.
  await page.evaluate(()=>{document.body.style.paddingBottom='3000px';const s=document.querySelector('details.dmap-fold>summary');scrollBy({top:s.getBoundingClientRect().top-60,behavior:'instant'});});await page.waitForTimeout(400);
  const before=await page.evaluate(()=>scrollY),near=await view();await tap();await page.waitForTimeout(600);
  const after=await view();console.log(engine,name,'near the top: before',JSON.stringify(near),'after',JSON.stringify(after));
  assert.ok(Math.abs(after.summary-near.summary)<4,name+' no jump when the heading is already in view');
  // A link straight to the map opens it with its top in view.
  await page.goto(base+'?view=profile&chamber=House&id=3347#district-map');await page.locator('.dmap-facts').waitFor({timeout:5000});await page.waitForTimeout(500);
  const d=await view();assert.ok(d.open&&d.summary>=-2&&d.summary<d.h*0.5,name+' direct link shows the map, got '+JSON.stringify(d));
  assert.deepEqual(errors,[]);
  console.log(engine,name,'district map opens at its top, closes in place, direct link works');
  await ctx.close();
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});
