// Test branch only. Pictures with the real lists.
const {chromium,devices}=require('playwright');const base='http://127.0.0.1:10009/classic/',out='statute-check/out/';
(async()=>{const browser=await chromium.launch();
 for(const [size,opts] of [['desktop',{viewport:{width:1366,height:900},deviceScaleFactor:1.5}],['phone',{...devices['Pixel 7']}]]){
  const shot=async(name,query,section,act)=>{const c=await browser.newContext(opts),p=await c.newPage();p.on('pageerror',e=>console.log(size,name,'ERROR',e.message));
   try{await p.goto(base+query);await p.locator('.statute-text .statute-bills, .statute-body > .statute-bills').first().waitFor({timeout:40000});await p.waitForTimeout(4000);
    const at=section?p.locator('[id="'+section+'"]'):p.locator('.statute-bills').first();
    const fold=section?at.locator('xpath=following-sibling::details[1]'):at;
    if(act)await act(fold,p);await at.evaluate(e=>{e.scrollIntoView({block:'start'});scrollBy(0,-90);});await p.waitForTimeout(500);
    console.log(size,name,(await fold.locator('summary').innerText()),'folds',await p.locator('.statute-bills').count(),'fits',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await p.screenshot({path:out+name+', '+size+'.png'});}catch(e){console.log(size,name,'FAILED',e.message.split('\n')[0]);await p.screenshot({path:out+'failed '+name+' '+size+'.png'}).catch(()=>{});}
   await c.close();};
  const open=async fold=>{await fold.locator('summary').click();await fold.locator('tbody tr').first().waitFor();},all=async fold=>{await open(fold);await fold.getByRole('button',{name:/Show all/}).click();};
  const oma='?view=statutes&part=Articles&ChapterID=2&ActID=84&Chapter=GENERAL+PROVISIONS&MajorTopic=GOVERNMENT';
  await shot('1 Folded',oma,'s-5-ILCS-120-2');await shot('2 Opened',oma,'s-5-ILCS-120-2',open);await shot('3 All 34',oma,'s-5-ILCS-120-2',all);
  await shot('4 Required high school courses','?MajorTopic=EDUCATION&Chapter=SCHOOLS&ActName=School+Code.&ActID=1005&ChapterID=17&ChapAct=105+ILCS+5%2F&SeqStart=190200000&SeqEnd=190600000&view=statutes&part=details','s-105-ILCS-5-27-605',open);
  await shot('5 Act with repeal bills','?ActID=1657&ChapterID=39&Chapter=PUBLIC+SAFETY&MajorTopic=HEALTH+AND+SAFETY&view=statutes&part=Articles',null,open);
 }
 await browser.close();})().catch(e=>{console.error(e);process.exit(1);});
