const assert=require('node:assert/strict');
const {chromium,devices}=require('playwright');
const {readFileSync}=require('node:fs');
const {gunzipSync}=require('node:zlib');
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
const snapshot=n=>JSON.parse(gunzipSync(readFileSync('web/classic/bill-snapshots/104-'+n+'.json.gz')));
const offline=page=>page.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===new URL(base).origin&&!u.pathname.includes('/api/')?route.continue():route.abort();});
(async()=>{const browser=await chromium.launch();try{
 for(const [name,opts] of [['phone',{...devices['Pixel 7'],viewport:{width:390,height:844}}],['tablet',{viewport:{width:820,height:1180}}],['desktop',{viewport:{width:1440,height:900}}]]){
  const page=await browser.newPage(opts),errors=[],asked=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>asked.push(r.url()));await offline(page);
  const shot=(label,options={})=>page.screenshot({path:'/tmp/bill-debate-'+label+'-'+name+'.png',...options});
  const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no sideways scrolling');
  await page.goto(base+'?view=bill&type=SB&number=315');
  const fold=page.locator('.bill-debate');await fold.waitFor();
  assert.equal(await fold.evaluate(el=>el.open),false,'the section starts folded');
  assert.equal(await fold.evaluate(el=>!!(el.compareDocumentPosition(document.querySelector('#bill-actions'))&Node.DOCUMENT_POSITION_FOLLOWING)),true,'above the action list');
  assert.equal(asked.some(u=>/debates\.json/.test(u)),false,'nothing is downloaded until it is opened');
  await fold.scrollIntoViewIfNeeded();await shot('folded');
  const top=fold.locator('> summary'),rows=fold.locator('li'),days=fold.locator('.debate-day'),heading=days.locator('> summary');
  await top.click();await rows.nth(1).waitFor();
  assert.deepEqual(await heading.allInnerTexts(),['Senate, May 21, 2026: Passage, with floor amendments 1, 2, 3 and 4, pages 32 to 41','House, May 27, 2026: Passage, pages 49 to 54']);
  assert.equal(asked.some(u=>/records\/text\//.test(u)),false,'no transcript is downloaded until its day is opened');
  await fits();await shot('open');
  const address=page.url(),day=days.nth(1),box=()=>heading.nth(1).boundingBox();
  await heading.nth(1).scrollIntoViewIfNeeded();const before=await box();await heading.nth(1).click();
  const words=day.locator('.debate-text p');await words.first().waitFor();
  assert.equal(page.url(),address,'the reader stays on the bill page');assert.ok(Math.abs((await box()).y-before.y)<2,'the page does not jump');
  assert.match(await words.first().innerText(),/Senate Bill 315, Representative Didech/);assert.match(await words.last().innerText(),/110 voting[^]*hereby declared passed\./);
  assert.deepEqual(await day.locator('.debate-page').allInnerTexts(),[49,50,51,52,53,54].map(n=>'Page '+n));
  const pdf=day.getByRole('link',{name:'Official transcript (PDF)',exact:true});assert.match(await pdf.getAttribute('href'),/files\/[a-f0-9]{64}\.pdf#page=49$/);assert.equal(await pdf.getAttribute('target'),'_blank');assert.equal((await page.request.get(await pdf.getAttribute('href'))).status(),200);
  await fits();await page.evaluate(()=>scrollTo(0,document.querySelectorAll('.debate-day')[1].getBoundingClientRect().top+scrollY-120));await shot('day');
  await words.nth(8).evaluate(el=>el.scrollIntoView());await page.waitForTimeout(100);assert.ok(Math.abs((await box()).y)<2,'the heading stays in view while reading');await shot('reading');
  const done=day.getByRole('button',{name:'Close this debate',exact:true});await done.scrollIntoViewIfNeeded();await shot('end');await done.click();
  const back=async n=>{assert.equal(await days.nth(n).evaluate(el=>el.open),false);const b=await heading.nth(n).boundingBox();assert.ok(b.y>=0&&b.y+b.height<=page.viewportSize().height,'closing returns to the heading, at '+b.y);};
  await back(1);
  // Closing from the heading while part way down a long debate does the same.
  await heading.nth(0).click();const long=days.nth(0).locator('.debate-text p');await long.first().waitFor();await long.nth(15).evaluate(el=>el.scrollIntoView());await heading.nth(0).click();await back(0);
  await heading.nth(1).click();assert.equal(await words.first().isVisible(),true,'opening again needs no download');
  // A transcript that cannot be fetched says so in place and can be asked for again.
  await page.reload();await fold.waitFor();await top.click();await page.route('**/records/text/**',r=>r.abort());await heading.nth(1).click();await day.getByRole('button',{name:'Retry'}).waitFor();
  await page.unroute('**/records/text/**');await day.getByRole('button',{name:'Retry'}).click();await words.first().waitFor();
  // A debate whose transcript ILGA has not posted, a bill on the agreed list, one never called.
  await page.goto(base+'?view=bill&type=HB&number=3811');await top.click();await rows.nth(1).waitFor();
  const listed=await rows.allInnerTexts();console.log(name,listed);
  assert.ok(listed.some(t=>/^House, May 31, 2026: Concurrence\. ILGA has not posted this transcript yet\.$/.test(t))||listed.every(t=>/page/.test(t)));await fold.scrollIntoViewIfNeeded();await shot('pending');
  await page.goto(base+'?view=bill&type=HB&number=1287');await top.click();const agreed=rows.filter({hasText:'passed on the agreed bill list, with no separate debate.'});await agreed.waitFor();assert.match(await agreed.locator('a').getAttribute('href'),/\.pdf#page=\d+$/);await fold.scrollIntoViewIfNeeded();await shot('agreed');
  await page.goto(base+'?view=bill&type=HB&number=1');await page.locator('#bill-actions').waitFor();assert.equal(await fold.count(),0);
  assert.deepEqual(errors,[]);await page.close();console.log(name,'floor debates open, read and close on the bill page, offline');
 }
 // New information arriving for the bill leaves an open debate and the reader's place alone.
 const live=await browser.newPage({viewport:{width:390,height:844}});let release;const gate=new Promise(r=>release=r),saved=snapshot('SB0315');
 await live.route('**/api/**',async r=>{const u=new URL(r.request().url());if(!u.pathname.endsWith('/bill')||u.searchParams.get('number')!=='315')return r.abort();await gate;return r.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({...saved,retrievedAt:new Date(Date.now()+1000).toISOString(),markup:saved.markup.replace('Synopsis As Introduced</h2>','Synopsis As Introduced</h2><p>Newer text from ILGA</p>')})});});
 await live.goto(base+'?view=bill&type=SB&number=315');const open=live.locator('.debate-day').nth(1);await live.locator('.bill-debate > summary').click();await open.locator('> summary').click();const line=open.locator('.debate-text p').nth(9);await line.waitFor();await line.evaluate(el=>{el.scrollIntoView();el.dataset.mark='same';});const was=(await line.boundingBox()).y;
 release();await live.getByText('Newer text from ILGA').waitFor({state:'attached'});await live.waitForTimeout(200);
 assert.equal(await open.evaluate(el=>el.open),true);assert.equal(await line.getAttribute('data-mark'),'same');const at=(await line.boundingBox()).y;assert.ok(Math.abs(at-was)<3,'the reader keeps the place in the debate, from '+was+' to '+at);await live.close();
 // After the handover the 104th's bill pages are archive records and keep the section.
 const later=await browser.newPage(),errors=[];later.on('pageerror',e=>errors.push(e.message));await later.addInitScript(()=>{Date.now=()=>Date.parse('2027-01-13T18:00:01Z');});await offline(later);
 const bill=snapshot('SB0315');
 await later.route('**/api/archive?*',r=>r.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({ga:104,markup:bill.markup,officialUrl:bill.officialUrl,retrievedAt:'2027-01-13T18:00:01Z'})}));
 const u=new URL(bill.officialUrl);
 await later.goto(base+'?'+new URLSearchParams({view:'archive',ga:104,source:u.pathname+u.search}));
 const fold=later.locator('.bill-debate');await fold.locator('> summary').click();const day=fold.locator('.debate-day').nth(1);await day.locator('> summary').click();
 assert.match(await day.locator('.debate-text p').first().innerText(),/Senate Bill 315, Representative Didech/);assert.match(await later.locator('.mast-edition').innerText(),/104th/);assert.deepEqual(errors,[]);
 console.log('Archived 104th bill keeps its floor debates after the handover');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
