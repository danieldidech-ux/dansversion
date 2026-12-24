// Review screenshots of the district map section (test branch only).
const {chromium}=require('playwright');
const fs=require('fs');
const [,,site,out]=process.argv;
const log=[];
const shots=[
  {name:'hd59-desktop',chamber:'House',id:3347,vp:[1280,900,2]},
  {name:'hd59-ipad-standard',chamber:'House',id:3347,vp:[820,1180,2],touch:true,level:'Standard'},
  {name:'hd59-phone',chamber:'House',id:3347,vp:[390,844,3],touch:true},
  {name:'hd59-desktop-pick-buffalo-grove',chamber:'House',id:3347,vp:[1280,900,2],pick:'Buffalo Grove'},
  {name:'hd59-ipad-pick-vernon-township',chamber:'House',id:3347,vp:[820,1180,2],touch:true,pick:'Vernon'},
  {name:'hd59-ipad-full-screen',chamber:'House',id:3347,vp:[820,1180,2],touch:true,level:'Detailed',full:true},
  {name:'hd26-chicago-ipad-detailed',chamber:'House',id:3366,vp:[820,1180,2],touch:true,level:'Detailed'},
  {name:'sd51-downstate-desktop-standard',chamber:'Senate',id:3295,vp:[1280,900,2],level:'Standard'},
  {name:'hd118-phone-standard',chamber:'House',id:3464,vp:[390,844,3],touch:true,level:'Standard'},
];
(async()=>{
  const browser=await chromium.launch();
  for(const s of shots){
    const ctx=await browser.newContext({viewport:{width:s.vp[0],height:s.vp[1]},deviceScaleFactor:s.vp[2],isMobile:!!s.touch,hasTouch:!!s.touch});
    const page=await ctx.newPage();page.setDefaultTimeout(60000);
    page.on('pageerror',e=>log.push(s.name+' page error: '+e.message));
    page.on('console',m=>{if(m.type()==='error')log.push(s.name+' console: '+m.text());});
    try{
      await page.goto(site+'?view=profile&chamber='+s.chamber+'&id='+s.id);
      await page.locator('.dmap-facts').waitFor();
      if(s.level)await page.locator('.dmap-levels button',{hasText:s.level}).click();
      await page.waitForTimeout(900);
      if(s.pick){await page.locator('.dmap-pick',{hasText:s.pick}).first().click();await page.waitForTimeout(900);}
      if(s.full){await page.locator('.dmap-full-button').click();await page.waitForTimeout(900);await page.screenshot({path:out+'/'+s.name+'.png'});}
      else if(s.pick){await page.evaluate(()=>document.querySelector('.dmap').scrollIntoView({block:'start'}));await page.waitForTimeout(300);
        await page.screenshot({path:out+'/'+s.name+'.png'});}
      else await page.locator('.dmap').screenshot({path:out+'/'+s.name+'.png'});
      log.push(s.name+' ok: '+await page.evaluate(()=>[...document.querySelectorAll('.dmap-stats div')].map(d=>d.textContent).join(' | ')));
    }catch(e){log.push(s.name+' failed: '+e.message.split('\n')[0]);}
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(out+'/screenshots-log.txt',log.join('\n')+'\n');
  console.log(log.join('\n'));
})().catch(e=>{console.error(e);process.exit(1);});
