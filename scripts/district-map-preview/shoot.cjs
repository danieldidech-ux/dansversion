// Screenshots for the district map comparison: OGILGA's own map on a member page,
// and the same district over a street-level background.
const {chromium}=require('playwright');
const [,,site,street,out]=process.argv;
(async()=>{
  const browser=await chromium.launch();
  const page=await browser.newPage({viewport:{width:1100,height:1000},deviceScaleFactor:2});
  page.setDefaultTimeout(60000);
  await page.goto(site+'?view=profile&chamber=House&id=3347');
  await page.locator('.dmap-facts').waitFor();
  await page.waitForTimeout(800);
  await page.locator('.dmap').screenshot({path:out+'/ogilga-map-hd59.png'});
  await page.goto(site+'?view=profile&chamber=Senate&id=3378');
  await page.locator('.dmap-facts').waitFor();
  await page.waitForTimeout(800);
  await page.locator('.dmap').screenshot({path:out+'/ogilga-map-sd30.png'});
  // HD 59 with every boundary overlay on.
  await page.goto(site+'?view=profile&chamber=House&id=3347');
  await page.locator('.dmap-facts').waitFor();
  for(const name of ['Townships','Municipalities'])await page.getByLabel(name,{exact:true}).check();
  await page.evaluate(()=>document.querySelector('.dmap').scrollIntoView({block:'start'}));
  await page.waitForTimeout(800);
  // Point at Buffalo Grove so the screenshot shows a town name popping up.
  const spot=await page.evaluate(()=>{
    const m=[...document.querySelectorAll('.dmap-munis path')].find(p=>p.townName==='Buffalo Grove');
    const b=m.getBBox(),ctm=m.getScreenCTM();
    for(let i=0;i<40;i++){const x=b.x+b.width*(0.3+0.4*Math.random()),y=b.y+b.height*(0.3+0.4*Math.random());
      if(m.isPointInFill(new DOMPoint(x,y))&&document.querySelector('.dmap-district').isPointInFill(new DOMPoint(x,y))){const p=new DOMPoint(x,y).matrixTransform(ctm);return [p.x,p.y];}}
    const p=new DOMPoint(b.x+b.width/2,b.y+b.height/2).matrixTransform(ctm);return [p.x,p.y];
  });
  page.on('pageerror',e=>console.log('page error:',e.message));
  await page.mouse.move(spot[0]-20,spot[1]-20);
  await page.mouse.move(spot[0],spot[1],{steps:5});
  await page.waitForTimeout(400);
  console.log('tip:',spot,await page.evaluate(()=>{const t=document.querySelector('.dmap-tip');return [t.hidden,t.textContent];}).catch(e=>e.message));
  // Clip from the page as it stands, so the pointer stays where it is.
  const box=await page.locator('.dmap').boundingBox();
  await page.screenshot({path:out+'/ogilga-map-hd59-all-boundaries.png',clip:{x:box.x,y:Math.max(0,box.y),width:box.width,height:Math.min(box.height,1000-Math.max(0,box.y))}});
  // Roads instead of local boundaries.
  for(const name of ['Townships','Municipalities'])await page.getByLabel(name,{exact:true}).uncheck();
  for(const name of ['Interstates and U.S. highways','State routes'])await page.getByLabel(name,{exact:true}).check();
  await page.mouse.move(5,5);
  await page.waitForTimeout(500);
  const box2=await page.locator('.dmap').boundingBox();
  await page.screenshot({path:out+'/ogilga-map-hd59-roads.png',clip:{x:box2.x,y:Math.max(0,box2.y),width:box2.width,height:Math.min(box2.height,1000-Math.max(0,box2.y))}});
  // A rural district with its roads on.
  await page.goto(site+'?view=profile&chamber=House&id=3365');
  await page.locator('.dmap-facts').waitFor();
  await page.evaluate(()=>document.querySelector('.dmap').scrollIntoView({block:'start'}));
  await page.waitForTimeout(800);
  const box3=await page.locator('.dmap').boundingBox();
  await page.screenshot({path:out+'/ogilga-map-hd110-roads.png',clip:{x:box3.x,y:Math.max(0,box3.y),width:box3.width,height:Math.min(box3.height,1000-Math.max(0,box3.y))}});
  await page.evaluate(()=>localStorage.clear());
  const phone=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true});
  await phone.goto(site+'?view=profile&chamber=House&id=3347');
  await phone.locator('.dmap-facts').waitFor();
  await phone.waitForTimeout(800);
  await phone.locator('.dmap').screenshot({path:out+'/ogilga-map-hd59-phone.png'});
  // Whole member pages at desktop, iPad and phone widths, for the page layout.
  for(const [name,viewport,extra] of [['desktop',{width:1280,height:1000},{}],['ipad',{width:820,height:1180},{isMobile:true,hasTouch:true}],['phone',{width:390,height:844},{isMobile:true,hasTouch:true}]]){
    const p=await browser.newPage({viewport,deviceScaleFactor:2,...extra});
    await p.goto(site+'?view=profile&chamber=House&id=3347');
    await p.locator('.dmap-facts').waitFor();
    await p.waitForTimeout(1200);
    await p.screenshot({path:out+'/member-page-'+name+'.png',fullPage:true});
    await p.close();
  }
  const s=await browser.newPage({viewport:{width:850,height:500},deviceScaleFactor:2});
  await s.goto(street);
  await s.waitForFunction(()=>document.body.dataset.ready==='1');
  await s.screenshot({path:out+'/street-map-hd59.png'});
  await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
