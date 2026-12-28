// Legislative Reports, with every outside source blocked: the reports come from saved
// samples of ILGA's own pages and files, read by the same code the feed uses.
const assert=require('node:assert/strict'),{readFileSync}=require('node:fs');
const {chromium,devices}=require('playwright');
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
const fixture=name=>readFileSync(__dirname+'/fixtures/'+name,'utf8');
(async()=>{
 const {parseReportPage,parseStandingReport}=await import('../web/classic/report-parse.mjs'),{partition}=await import('../web/classic/report-store.mjs');
 const saved=(id,file,name,ga,session)=>{const r=parseStandingReport(fixture(file),name),parts=partition(r.blocks);return {id,ga,session,issued:r.issued,empty:false,part:0,parts:parts.map(({blocks,...p})=>p),blocks:parts[0].blocks,source:'https://www.ilga.gov/documents/reports/static/x.pdf',retrievedAt:'2026-12-28T21:00:00Z'};};
 const answers={
  'cr-8':{...parseReportPage(fixture('report-pending-governor.html'),{id:'cr-8'}),id:'cr-8',source:'https://www.ilga.gov/Reports/Preview?t=cr&k=8',retrievedAt:'2026-12-28T21:00:00Z'},
  'bills-by-sponsor-house-r':saved('bills-by-sponsor-house-r','report-by-sponsor.txt','Bills by Sponsor-House-R.pdf',104,'114'),
  'bills-in-opposite-chamber-with-description':{id:'x',ga:104,issued:'12/28/2026 07:10 AM',parts:[{l:'',n:2}],part:0,source:'https://www.ilga.gov/x',retrievedAt:'2026-12-28T21:00:00Z',blocks:[{k:'table',head:['Bill','Sponsors','Description','Date','Chamber','Last Action'],rows:[['HB2714','Martin J. Moylan\nLaura M. Murphy','HEROES WAY SIGN','04/25/2025','S','Referred to Assignments'],['HB0495','Emanuel "Chris" Welch\nNo Senate sponsor','EMPLOYMENT-TECH','06/01/2026','S','Referred to Assignments']]}]},
  'bills-in-opposite-chamber-with-synopsis-senate':{id:'x',ga:104,issued:'12/28/2026 02:53 PM',parts:[],part:0,source:'https://www.ilga.gov/x',retrievedAt:'2026-12-28T21:00:00Z',blocks:[{k:'open',rows:[['SB0040','ENERGY-VARIOUS','Willie Preston\nJay Hoffman'],['SB0042','VEH CD-CANNABIS IN VEHICLE','Rachel Ventura\nLisa Davis']]}]},
  'status-of-bills-cumulative':saved('status-of-bills-cumulative','report-93-status.txt','Status of Bills-Cumulative.pdf',93,'3')
 };
 const browser=await chromium.launch();
 const open=async(opts,asked=[])=>{
  const page=await browser.newPage(opts);page.errors=[];page.on('pageerror',e=>page.errors.push(e.message));
  await page.route('**/*',route=>{
   const u=new URL(route.request().url());if(u.origin!==new URL(base).origin)return route.abort();
   if(u.pathname.endsWith('/api/reports'))return route.fulfill({json:{ga:104,reports:{'status-of-bills-monday':{issued:'x',empty:true}}}});
   if(u.pathname.endsWith('/api/report')){asked.push(u.search);const a=u.searchParams.get('bill')?{blocks:[{k:'syn',n:u.searchParams.get('bill'),s:['Sen. Willie Preston'],b:[['c','5 ILCS 375/6.11'],['p','Amends the Illinois Insurance Code.']]}]}:answers[u.searchParams.get('report')];return a?route.fulfill({json:a}):route.fulfill({status:404,body:'Report not issued'});}
   return u.pathname.includes('/api/')?route.abort():route.continue();
  });return page;
 };
 const fits=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
 try{
  for(const [name,opts] of [['phone',devices['Pixel 7']],['desktop',{viewport:{width:1440,height:900}}]]){
   const asked=[],page=await open(opts,asked);
   await page.goto(base);await page.getByRole('link',{name:'Legislative Reports',exact:true}).click();
   await page.locator('.report-group li a').nth(122).waitFor();
   const links=await page.locator('.report-group li a').evaluateAll(all=>all.map(a=>a.href));
   assert.equal(links.length,123);for(const href of links)assert.equal(new URL(href).origin,new URL(base).origin);
   assert.match(await page.locator('li[data-report="status-of-bills-monday"]').innerText(),/no entries/);
   assert.ok(await fits(page));await page.screenshot({path:'/tmp/bill-reports-'+name+'.png'});
   await page.getByLabel('Find a report').fill('pending governor');assert.equal(await page.locator('.report-group li:visible').count(),1);
   await page.locator('.report-group li:visible a').click();
   await page.locator('.report-bills tbody tr').nth(13).waitFor();
   assert.match(await page.locator('#chamberPage h1').innerText(),/Bills Pending Governor Action/);
   assert.match(asked.at(-1),/report=cr-8/);assert.match(asked.at(-1),/year=[12]/);
   const first=page.locator('.report-bills tbody tr').first();
   assert.match(await first.innerText(),/HB0226/);assert.match(await first.innerText(),/Jennifer Gong-Gershowitz/);assert.match(await first.innerText(),/Michael E. Hastings/);
   assert.match(await first.locator('a').first().getAttribute('href'),/view=bill&type=HB&number=226/);
   assert.equal(await page.locator('#chamberPage .bill-key').count(),1);
   await page.getByLabel('Find in this list').fill('procurement');await page.waitForFunction(()=>[...document.querySelectorAll('.report-bills tbody tr')].filter(r=>!r.hidden).length===1);
   assert.ok(await fits(page));
   await page.goto(base+'?view=reports&report=bills-by-sponsor-house-r');
   const bill=page.locator('.report-bill',{has:page.getByRole('link',{name:'HB3205',exact:true})});await bill.waitFor();
   assert.match(await bill.innerText(),/Amends the Illinois Vehicle Code/);
   await bill.locator('summary').click();await bill.locator('.report-actions tr').nth(5).waitFor();assert.ok(await fits(page));
   // Both sponsors, a former member's page, and a plain note where there is no second sponsor.
   await page.goto(base+'?view=reports&report=bills-in-opposite-chamber-with-description');await page.locator('.report-table tbody tr').nth(1).waitFor();
   assert.match(await page.getByRole('link',{name:'Martin J. Moylan',exact:true}).getAttribute('href'),/chamber=House&id=3300/);
   assert.equal(await page.locator('.report-table .opposite-chamber').count(),1);assert.match(await page.locator('.report-table .opposite-chamber a').getAttribute('href'),/chamber=Senate&id=3313/);
   assert.equal(await page.locator('.report-table .opposite-chamber').evaluate(e=>getComputedStyle(e).fontStyle),'italic');
   assert.equal(await page.getByText('No Senate sponsor').locator('a').count(),0);assert.ok(await fits(page));
   // One list of bills; a synopsis is asked for only when its bill is opened, and only once.
   await page.goto(base+'?view=reports&report=bills-in-opposite-chamber-with-synopsis-senate');const line=page.locator('.report-line').first();await line.waitFor();
   assert.equal(await page.locator('.report-line').count(),2);assert.equal(await page.locator('.report-parts').count(),0);
   assert.match((await line.locator('summary').innerText()).replace(/\s+/g,' '),/SB0040 ENERGY-VARIOUS Willie Preston Jay Hoffman/);
   const before=asked.length;await line.getByText('ENERGY-VARIOUS').click();await line.getByText('Amends the Illinois Insurance Code.').waitFor();assert.match(asked.at(-1),/bill=SB0040/);
   await line.getByText('ENERGY-VARIOUS').click();await line.getByText('Amends the Illinois Insurance Code.').waitFor({state:'hidden'});await line.getByText('ENERGY-VARIOUS').click();await line.getByText('Amends the Illinois Insurance Code.').waitFor();
   assert.equal(asked.length,before+1);assert.ok(await fits(page));
   // An earlier assembly keeps its own heading, and its bills open its own records.
   await page.goto(base+'?view=reports&ga=93&report=status-of-bills-cumulative');await page.locator('.report-table tbody tr').first().waitFor();
   assert.match(await page.locator('.mast-edition').innerText(),/93rd/);
   assert.match(await page.locator('.report-table tbody a').first().getAttribute('href'),/view=archive.*ga=93/);
   const special=page.locator('td',{hasText:'SJR0001 · 1st Special Session'});if(await special.count())assert.equal(await special.first().locator('a').count(),0);
   assert.ok(await fits(page));
   assert.deepEqual(page.errors,[]);await page.close();console.log(name,'report list, bills, synopses and an earlier assembly stay on this site');
  }
  const page=await open();await page.addInitScript(()=>{Date.now=()=>Date.parse('2027-01-13T18:00:01Z');});
  await page.goto(base+'?view=reports&report=status-of-bills-monday');await page.getByText('has not issued this report for the 105th General Assembly yet').waitFor();
  assert.match(await page.getByRole('link',{name:/104th General Assembly/}).getAttribute('href'),/view=reports&ga=104/);
  await page.goto(base+'?view=reports&ga=104');await page.locator('.report-group li a').nth(122).waitFor();assert.match(await page.locator('.mast-edition').innerText(),/104th/);
  assert.deepEqual(page.errors,[]);console.log('After the handover the 104th keeps its reports and the 105th waits for its own');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
