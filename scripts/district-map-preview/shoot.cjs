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
  await page.waitForTimeout(800);
  await page.locator('.dmap').screenshot({path:out+'/ogilga-map-hd59-all-boundaries.png'});
  await page.evaluate(()=>localStorage.clear());
  const phone=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true});
  await phone.goto(site+'?view=profile&chamber=House&id=3347');
  await phone.locator('.dmap-facts').waitFor();
  await phone.waitForTimeout(800);
  await phone.locator('.dmap').screenshot({path:out+'/ogilga-map-hd59-phone.png'});
  const s=await browser.newPage({viewport:{width:850,height:500},deviceScaleFactor:2});
  await s.goto(street);
  await s.waitForFunction(()=>document.body.dataset.ready==='1');
  await s.screenshot({path:out+'/street-map-hd59.png'});
  await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
