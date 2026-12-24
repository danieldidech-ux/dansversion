// Review screenshots of the map detail levels (test branch only).
const {chromium}=require('playwright');
const fs=require('fs');
const [,,site,out]=process.argv;
const log=[];
const shots=[
  {name:'1-hd59-desktop-basic',chamber:'House',id:3347,vp:[1280,900,2],level:'Basic'},
  {name:'2-hd59-desktop-local',chamber:'House',id:3347,vp:[1280,900,2],level:'Local'},
  {name:'3-hd59-desktop-roads',chamber:'House',id:3347,vp:[1280,900,2],level:'Roads'},
  {name:'4-hd26-chicago-desktop-local',chamber:'House',id:3366,vp:[1280,900,2],level:'Local'},
  {name:'5-hd59-ipad-local',chamber:'House',id:3347,vp:[820,1180,2],touch:true,level:'Local'},
  {name:'6-hd59-phone-local',chamber:'House',id:3347,vp:[390,844,3],touch:true,level:'Local'},
  {name:'7-hd18-evanston-tables',chamber:'House',id:3278,vp:[1280,900,2],tables:true},
  {name:'8-hd8-cicero-tables',chamber:'House',id:3272,vp:[1280,900,2],tables:true},
  {name:'9-hd117-commission-county-tables',chamber:'House',id:3364,vp:[1280,900,2],tables:true},
  {name:'11-hd113-belleville-tables',chamber:'House',id:3306,vp:[1280,900,2],tables:true},
  {name:'10-hd59-tables',chamber:'House',id:3347,vp:[1280,900,2],tables:true},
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
      if(s.tables){
        // The resident-count tables, every row shown, with each table's total.
        await page.evaluate(()=>{for(const b of document.querySelectorAll('.dmap-show button'))b.click();});
        await page.waitForTimeout(300);
        await page.locator('.dmap-facts').screenshot({path:out+'/'+s.name+'.png'});
        log.push(s.name+' ok: '+await page.evaluate(()=>[...document.querySelectorAll('.dmap-list')].map(l=>l.querySelector('.dmap-list-head').textContent+' => '+(l.querySelector('.dmap-total')?.textContent||'no total')+' / '+[...l.querySelectorAll('.dmap-uninc')].map(r=>r.textContent).join('; ')+' / former: '+[...l.querySelectorAll('.dmap-former')].map(f=>f.parentElement.textContent).join('; ')).join(' || ')));
        await ctx.close();continue;
      }
      await page.locator('.dmap-level',{has:page.locator('.dmap-level-name',{hasText:new RegExp('^'+s.level+'$')})}).click();
      await page.waitForTimeout(1200);
      await page.evaluate(()=>document.querySelector('.dmap-bar').scrollIntoView({block:'start'}));
      await page.waitForTimeout(400);
      // The controls, the map and its key, as one picture.
      const box=await page.evaluate(()=>{const r=[...document.querySelectorAll('.dmap-bar,.dmap-frame,.dmap-key')].map(e=>e.getBoundingClientRect());
        const top=Math.min(...r.map(b=>b.top)),bottom=Math.max(...r.map(b=>b.bottom)),left=Math.min(...r.map(b=>b.left)),right=Math.max(...r.map(b=>b.right));
        return {x:Math.max(0,left-8),y:Math.max(0,top-8),width:right-left+16,height:bottom-top+16};});
      box.width=Math.min(box.width,s.vp[0]-box.x);box.height=Math.min(box.height,s.vp[1]-box.y);
      await page.screenshot({path:out+'/'+s.name+'.png',clip:box});
      log.push(s.name+' ok: pressed='+await page.evaluate(()=>[...document.querySelectorAll('.dmap-level')].map(b=>b.textContent+':'+b.getAttribute('aria-pressed')).join(' | '))
        +' key='+await page.evaluate(()=>document.querySelector('.dmap-key').textContent));
    }catch(e){log.push(s.name+' failed: '+e.message.split('\n')[0]);}
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(out+'/screenshots-log.txt',log.join('\n')+'\n');
  console.log(log.join('\n'));
})().catch(e=>{console.error(e);process.exit(1);});
