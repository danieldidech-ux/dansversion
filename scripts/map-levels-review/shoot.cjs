// Review screenshots of the "Show other districts" switch (test branch only).
const {chromium}=require('playwright');
const fs=require('fs');
const [,,site,out]=process.argv;
const log=[];
const D=[1280,900,2],P=[390,844,3];
const shots=[];
for(const [vp,w,touch] of [[D,'desktop',false],[P,'phone',true]])for(const level of ['Schools','Local'])for(const others of [true,false])
  shots.push({name:`hd59-${w}-${level.toLowerCase()}-${others?'1-before-others-on':'2-after-others-off'}`,id:3347,vp,touch,level,others});
(async()=>{
  const browser=await chromium.launch();
  for(const s of shots){
    const ctx=await browser.newContext({viewport:{width:s.vp[0],height:s.vp[1]},deviceScaleFactor:s.vp[2],isMobile:!!s.touch,hasTouch:!!s.touch});
    const page=await ctx.newPage();page.setDefaultTimeout(60000);
    page.on('pageerror',e=>log.push(s.name+' page error: '+e.message));
    try{
      await page.goto(site+'?view=profile&chamber=House&id='+s.id);
      await page.locator('.dmap-fold').waitFor({state:'attached'});
      await page.evaluate(()=>{document.querySelector('.dmap-fold').open=true;});
      await page.locator('.dmap-facts').waitFor();
      await page.evaluate(n=>{[...document.querySelectorAll('.dmap-level')].find(b=>b.querySelector('.dmap-level-name').textContent===n).click();},s.level);
      await page.evaluate(on=>{const b=document.querySelector('.dmap-others input');if(b.checked!==on)b.click();},s.others);
      await page.waitForTimeout(1200);
      await page.evaluate(()=>document.querySelector('.dmap-bar').scrollIntoView({block:'start'}));
      await page.waitForTimeout(400);
      const box=await page.evaluate(()=>{const r=[...document.querySelectorAll('.dmap-bar,.dmap-frame,.dmap-key')].map(e=>e.getBoundingClientRect());
        const top=Math.min(...r.map(b=>b.top)),bottom=Math.max(...r.map(b=>b.bottom)),left=Math.min(...r.map(b=>b.left)),right=Math.max(...r.map(b=>b.right));
        return {x:Math.max(0,left-8),y:Math.max(0,top-8),width:right-left+16,height:bottom-top+16};});
      box.width=Math.min(box.width,s.vp[0]-box.x);box.height=Math.min(box.height,s.vp[1]-box.y);
      await page.screenshot({path:out+'/'+s.name+'.png',clip:box});
      log.push(s.name+' ok: others='+await page.evaluate(()=>document.querySelector('.dmap-others input').checked)
        +' neighbors shown='+await page.evaluate(()=>getComputedStyle(document.querySelector('.dmap-neighbors')).display)
        +' key='+await page.evaluate(()=>document.querySelector('.dmap-key').textContent)
        +' labels='+await page.evaluate(()=>[...document.querySelectorAll('.dmap-labels text')].map(t=>t.textContent).join(', ')));
    }catch(e){log.push(s.name+' failed: '+e.message.split('\n')[0]);}
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(out+'/screenshots-log.txt',log.join('\n')+'\n');
  console.log(log.join('\n'));
})().catch(e=>{console.error(e);process.exit(1);});
