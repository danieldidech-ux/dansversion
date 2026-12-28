// Test branch only: pictures, and every report asked for through the feed, compared with ILGA's own page.
const {chromium,devices}=require('playwright'),{writeFileSync,mkdirSync}=require('node:fs');
const base='http://127.0.0.1:10009/classic/',out=process.env.OUT+'/';mkdirSync(out,{recursive:true});
(async()=>{
 const {reportGroups,reportById,savedInquiries}=await import('../web/classic/reports-data.mjs'),{liveReportUrl}=await import('../web/classic/report-source.mjs');
 const lines=[],ids=reportGroups.flatMap(g=>g.sections.flatMap(([,i])=>i.map(x=>x.id)));let k=0;
 const one=async(id,ga=104,q0={})=>{
  const r=reportById(id),q=new URLSearchParams({report:id,...(r.by==='year'?{year:'2'}:r.by==='date'?{date:'2026-05-31'}:r.by==='range'?{date:'2026-05-29',end:'2026-05-31'}:{}),...q0});
  const t=Date.now(),a=await fetch(base+'api/report?ga='+ga+'&'+q),d=a.ok?await a.json():null,ms=Date.now()-t;let note='';
  if(d&&!r.file&&!savedInquiries.includes(id)){
   const url=liveReportUrl(r,q,{number:ga,id:ga===104?18:17});const html=(await(await fetch(url,{headers:{'user-agent':'DansVersion-ILGA-Feed/1.0'}})).text()),links=[...html.matchAll(/BillStatus\?[^"]*?DocNum=(\d+)[^"]*?DocTypeID=\s*(\w+)/gi)].map(m=>m[2].toUpperCase()+m[1].padStart(4,'0'));
   const mine=JSON.stringify(d.blocks),missing=[...new Set(links)].filter(n=>!mine.includes(n)&&!mine.includes(n.replace(/(\d+)$/,' $1')));
   const rows=d.blocks.reduce((n,b)=>n+(b.rows?.length||0),0),total=d.totals.match(/Totals: (\d+)/)?.[1];
   note=' ilga links '+links.length+' bills '+new Set(links).size+' rows '+rows+(total?' total '+total+(Number(total)===rows?'':' MISMATCH'):'')+(missing.length?' MISSING '+missing.slice(0,5):'');
  }else if(d)note=' saved parts '+d.parts.length+' n '+d.parts.reduce((n,p)=>n+p.n,0)+(d.layout?' LAYOUT':'')+(d.empty?' empty':'');
  if(!a.ok&&!r.file){const u=liveReportUrl(r,q,{number:ga,id:18}),h=await(await fetch(u,{headers:{'user-agent':'DansVersion-ILGA-Feed/1.0'}})).text();writeFileSync(out+'failed-'+id+'.html',h);}
  lines.push(a.status+' '+ms+'ms '+ga+' '+id+note);
 };
 await Promise.all(Array.from({length:4},async()=>{while(k<ids.length){const id=ids[k++];try{await one(id);}catch(e){lines.push('ERR '+id+' '+e.message);}}}));
 const more=ids.filter(i=>reportById(i).by).flatMap(i=>{const by=reportById(i).by;return by==='year'?[[i,{year:'1'}]]:by==='date'?[[i,{date:'2026-12-25'}],[i,{date:'2025-05-31'}],[i,{date:'2025-08-15'}]]:[[i,{date:'2026-12-25',end:'2026-12-25'}],[i,{date:'2025-05-25',end:'2025-05-31'}]];});k=0;
 await Promise.all(Array.from({length:4},async()=>{while(k<more.length){const [id,q]=more[k++];try{await one(id,104,q);lines[lines.length-1]+=' '+JSON.stringify(q);}catch(e){lines.push('ERR '+id+' '+e.message);}}}));
 lines.sort();writeFileSync(out+'compare.txt',lines.join('\n')+'\n');
 const browser=await chromium.launch(),shots=[
  ['list','?view=reports'],['pending','?view=reports&report=cr-8&year=2'],['bills','?view=reports&report=cr-6&year=2'],['day','?view=reports&report=dir-12&date=2026-05-31'],
  ['synopsis','?view=reports&report=bills-by-sponsor-house-d'],['sponsor','?view=reports&report=bills-by-house-sponsor'],['votes','?view=reports&report=member-votes'],['status','?view=reports&report=status-of-bills-cumulative'],
  ['committee','?view=reports&report=committee-status-report-house'],['acts','?view=reports&report=public-acts'],['amendments','?view=reports&report=dir-28&date=2026-05-31&end=2026-05-31'],['notes','?view=reports&report=dir-32&date=2025-04-11'],
  ['opposite','?view=reports&report=house-bills-in-senate'],['roster','?view=reports&report=committee-member-report-house'],['old-list','?view=reports&ga=103'],['old-status','?view=reports&ga=98&report=status-of-bills-cumulative'],['old-sponsor','?view=reports&ga=101&report=sponsor-bill-listing-by-name-senate'],['empty','?view=reports&report=cr-3&year=1']];
 for(const [name,opts] of [['phone',{...devices['iPhone 14'],defaultBrowserType:undefined}],['desktop',{viewport:{width:1440,height:1000}}]]){
  const context=await browser.newContext(opts);
  await Promise.all([0,1,2].map(async w=>{const page=await context.newPage();page.on('pageerror',e=>lines.push(name+' ERROR '+e.message));
   for(const [i,[shot,url]] of shots.entries())if(i%3===w){try{await page.goto(base+url);await page.locator('.report-content tbody tr,.report-content .report-bill,.report-group li,.report-content>p').first().waitFor({timeout:40000});await page.waitForTimeout(1500);
    const over=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);lines.push(name+' '+shot+' overflow '+over+' '+(await page.locator('[role=status]').first().innerText()).slice(0,80));
    await page.screenshot({path:out+name+'-'+shot+'.png'});}catch(e){lines.push(name+' '+shot+' FAILED '+e.message.slice(0,120));await page.screenshot({path:out+name+'-'+shot+'.png'});}}}));
  {const page=await context.newPage();await page.goto(base+'?view=reports&ga=101&report=sponsor-bill-listing-by-name-senate');const a=page.locator('.report-table tbody a').first(),label=await a.innerText();await a.click();await page.waitForTimeout(9000);lines.push(name+' old bill '+label+' '+page.url()+' '+(await page.locator('main').innerText()).replace(/\s+/g,' ').slice(0,300));await page.screenshot({path:out+name+'-old-bill.png'});await page.goto(base+'?view=reports&report=status-of-bills-cumulative');await page.getByLabel('Bill',{exact:true}).fill('sb 25');await page.getByRole('button',{name:'Go',exact:true}).last().click();await page.waitForTimeout(3000);lines.push(name+' jump '+page.url());await page.screenshot({path:out+name+'-jump.png'});}
  await context.close();}
 await browser.close();writeFileSync(out+'compare.txt',lines.join('\n')+'\n');
})().catch(e=>{console.error(e);process.exitCode=1;});
