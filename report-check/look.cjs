const {chromium,devices}=require('playwright'),{writeFileSync}=require('node:fs');
const base='http://127.0.0.1:10009/classic/',out=process.env.OUT+'/',lines=[];
(async()=>{
 const browser=await chromium.launch();
 for(const [name,opts] of [['phone',{...devices['iPhone 14'],defaultBrowserType:undefined}],['desktop',{viewport:{width:1440,height:1000}}]]){
  const context=await browser.newContext({...opts,timezoneId:'America/Chicago'});
  await Promise.all([
   ['both','bills-in-opposite-chamber-with-description'],['senate','bills-in-opposite-chamber-with-synopsis-senate'],['house','bills-in-opposite-chamber-with-synopsis-house'],['lists','house-bills-in-senate'],['status','status-of-bills-cumulative-first-year'],['members','committee-member-report-house'],['committee','committee-status-report-house']
  ].map(async([shot,id])=>{const page=await context.newPage();page.on('pageerror',e=>lines.push(name+' ERROR '+e.message));
   try{await page.goto(base+'?view=reports&report='+id);await page.locator('.report-content tbody tr,.report-line').first().waitFor({timeout:40000});await page.waitForTimeout(800);
    const plain=await page.evaluate(()=>[...new Set([...document.querySelectorAll('.bill-sponsors span:not(:has(a)),.bill-sponsors div:not(:has(a))')].filter(e=>!e.closest('a')&&!e.children.length).map(e=>e.textContent))]);
    lines.push(name+' '+shot+' rows '+await page.locator('.report-content tbody tr,.report-line').count()+' overflow '+await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)+' unlinked '+plain.slice(0,12).join('; '));
    await page.screenshot({path:out+name+'-'+shot+'.png'});
    if(shot==='both'){for(const n of ['Martin J. Moylan','Dr. Paul Jacobs']){const a=page.getByRole('link',{name:n,exact:true}).first();lines.push(name+' '+n+' '+(await a.count()?await a.getAttribute('href'):'NO LINK'));}await page.getByRole('link',{name:/Jacobs/}).first().scrollIntoViewIfNeeded();await page.screenshot({path:out+name+'-jacobs.png'});}
    if(/senate|house/.test(shot)){await page.locator('.report-line>summary>span:nth-of-type(2)').nth(1).click();await page.locator('.report-line .report-bill').first().waitFor();await page.screenshot({path:out+name+'-'+shot+'-open.png'});await page.getByLabel('Find in this list').fill('hoffman');await page.waitForTimeout(400);lines.push(name+' find '+await page.locator('.report-line:visible').count());
     if(name==='desktop'){const all=await page.locator('.report-line').evaluateAll(async els=>{let bad=0;for(const d of els)d.open=true;for(let i=0;i<60;i++){bad=els.filter(d=>!d.querySelector('.report-bill p')).length;if(!bad)break;await new Promise(r=>setTimeout(r,500));}return els.length+' opened, '+bad+' without a synopsis';});lines.push(shot+' '+all);}}
   }catch(e){lines.push(name+' '+shot+' FAILED '+e.message.slice(0,200));await page.screenshot({path:out+name+'-'+shot+'-failed.png'});}}));
  if(name==='desktop')for(const [n,id] of [['moylan',3300],['jacobs',3394]]){const page=await context.newPage();await page.goto(base+'?view=profile&chamber=House&id='+id);await page.getByText('Biography').first().waitFor({timeout:40000}).catch(()=>{});await page.screenshot({path:out+'member-'+n+'.png'});lines.push(n+' '+(await page.locator('main').innerText()).replace(/\s+/g,' ').slice(0,260));}
  await context.close();}
 await browser.close();writeFileSync(out+'compare.txt',lines.join('\n')+'\n');
})().catch(e=>{writeFileSync(out+'compare.txt',lines.join('\n')+'\n'+e.stack);process.exitCode=1;});
