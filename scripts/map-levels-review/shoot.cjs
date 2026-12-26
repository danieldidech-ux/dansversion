// Review screenshots of the school district overlay (test branch only).
const {chromium}=require('playwright');
const fs=require('fs');
const [,,site,out]=process.argv;
const log=[];
const D=[1280,900,2],P=[390,844,3];
const shots=[
  {name:'1-hd59-desktop-schools-high',id:3347,vp:D,level:'Schools'},
  {name:'2-hd59-desktop-schools-elementary',id:3347,vp:D,level:'Schools',set:'Elementary districts'},
  {name:'3-hd59-phone-schools-high',id:3347,vp:P,touch:true,level:'Schools'},
  {name:'4-hd59-phone-schools-elementary',id:3347,vp:P,touch:true,level:'Schools',set:'Elementary districts'},
  {name:'5-hd26-chicago-desktop-schools',id:3366,vp:D,level:'Schools'},
  {name:'6-hd26-chicago-phone-schools',id:3366,vp:P,touch:true,level:'Schools'},
  {name:'7-hd18-evanston-chicago-desktop-schools-high',id:3278,vp:D,level:'Schools'},
  {name:'8-hd18-evanston-chicago-desktop-schools-elementary',id:3278,vp:D,level:'Schools',set:'Elementary districts'},
  {name:'9-hd59-desktop-local-unchanged',id:3347,vp:D,level:'Local'},
  {name:'10-hd59-school-tables-high',id:3347,vp:D,level:'Schools',tables:true},
  {name:'11-hd59-school-tables-elementary',id:3347,vp:D,level:'Schools',set:'Elementary districts',tables:true},
];
(async()=>{
  const browser=await chromium.launch();
  for(const s of shots){
    const ctx=await browser.newContext({viewport:{width:s.vp[0],height:s.vp[1]},deviceScaleFactor:s.vp[2],isMobile:!!s.touch,hasTouch:!!s.touch});
    const page=await ctx.newPage();page.setDefaultTimeout(60000);
    page.on('pageerror',e=>log.push(s.name+' page error: '+e.message));
    page.on('console',m=>{if(m.type()==='error')log.push(s.name+' console: '+m.text());});
    try{
      await page.goto(site+'?view=profile&chamber=House&id='+s.id);
      await page.locator('.dmap-fold').waitFor({state:'attached'});
      await page.evaluate(()=>{document.querySelector('.dmap-fold').open=true;});
      await page.locator('.dmap-facts').waitFor();
      await page.evaluate(n=>{[...document.querySelectorAll('.dmap-level')].find(b=>b.querySelector('.dmap-level-name').textContent===n).click();},s.level);
      if(s.set)await page.evaluate(n=>{[...document.querySelectorAll('.dmap-set')].find(b=>b.textContent===n).click();},s.set);
      await page.waitForTimeout(1200);
      if(s.tables){
        await page.evaluate(()=>{for(const b of document.querySelectorAll('.dmap-school-set:not([hidden]) .dmap-show button'))b.click();});
        await page.waitForTimeout(300);
        await page.locator('.dmap-school-tables').screenshot({path:out+'/'+s.name+'.png'});
        log.push(s.name+' ok: '+await page.evaluate(()=>[...document.querySelectorAll('.dmap-school-set:not([hidden]) .dmap-list')].map(l=>l.querySelector('.dmap-list-head').textContent+' => '+(l.querySelector('.dmap-total')?.textContent||'no total')).join(' || ')));
        await ctx.close();continue;
      }
      await page.evaluate(()=>document.querySelector('.dmap-bar').scrollIntoView({block:'start'}));
      await page.waitForTimeout(400);
      const box=await page.evaluate(()=>{const r=[...document.querySelectorAll('.dmap-bar,.dmap-frame,.dmap-key')].map(e=>e.getBoundingClientRect());
        const top=Math.min(...r.map(b=>b.top)),bottom=Math.max(...r.map(b=>b.bottom)),left=Math.min(...r.map(b=>b.left)),right=Math.max(...r.map(b=>b.right));
        return {x:Math.max(0,left-8),y:Math.max(0,top-8),width:right-left+16,height:bottom-top+16};});
      box.width=Math.min(box.width,s.vp[0]-box.x);box.height=Math.min(box.height,s.vp[1]-box.y);
      await page.screenshot({path:out+'/'+s.name+'.png',clip:box});
      log.push(s.name+' ok: pressed='+await page.evaluate(()=>[...document.querySelectorAll('.dmap-level,.dmap-set')].map(b=>b.textContent+':'+b.getAttribute('aria-pressed')).join(' | '))
        +' key='+await page.evaluate(()=>document.querySelector('.dmap-key').textContent)
        +' labels='+await page.evaluate(()=>[...document.querySelectorAll('.dmap-labels text')].map(t=>t.textContent).join(', ')));
    }catch(e){log.push(s.name+' failed: '+e.message.split('\n')[0]);}
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(out+'/screenshots-log.txt',log.join('\n')+'\n');
  console.log(log.join('\n'));
})().catch(e=>{console.error(e);process.exit(1);});
