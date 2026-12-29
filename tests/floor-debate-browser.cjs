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
  await fold.locator('summary').click();const rows=fold.locator('li');await rows.nth(1).waitFor();
  assert.deepEqual(await rows.allInnerTexts(),['Senate, May 21, 2026: Passage, with floor amendments 1, 2, 3 and 4, pages 32 to 41','House, May 27, 2026: Passage, pages 49 to 54']);
  await fits();await shot('open');
  await rows.nth(1).locator('a').click();
  const start=page.locator('.debate-start');await start.waitFor();assert.equal(await start.innerText(),'SB 315 is taken up here\nHouse, 113th Legislative Day, 5/27/2026, Regular Session');
  const box=await start.boundingBox();assert.ok(box.y>=0&&box.y<400,'the reader lands on the debate, at '+box.y);
  assert.match(await start.locator('xpath=following-sibling::p[1]').innerText(),/Senate Bill 315, Representative Didech/);
  assert.equal(await page.locator('.debate-page').first().innerText(),'Page 49');assert.equal(await page.locator('.debate-page').last().innerText(),'Page 54');
  await fits();await shot('transcript');
  await page.getByRole('button',{name:'Show page 55',exact:true}).click();assert.equal(await page.locator('.debate-page').last().innerText(),'Page 55');
  await page.getByRole('button',{name:'Show page 48',exact:true}).click();assert.equal(await page.locator('.debate-page').first().innerText(),'Page 48');
  const pdf=await page.getByRole('link',{name:'Official transcript (PDF)',exact:true}).getAttribute('href');assert.match(pdf,/files\/[a-f0-9]{64}\.pdf#page=49$/);assert.equal((await page.request.get(pdf)).status(),200);
  await page.getByRole('link',{name:'Back to SB 315',exact:true}).click();await fold.waitFor();
  // A debate whose transcript ILGA has not posted, a bill on the agreed list, one never called.
  await page.goto(base+'?view=bill&type=HB&number=3811');await fold.locator('summary').click();await rows.nth(1).waitFor();
  const listed=await rows.allInnerTexts();console.log(name,listed);
  assert.ok(listed.some(t=>/^House, May 31, 2026: Concurrence\. ILGA has not posted this transcript yet\.$/.test(t))||listed.every(t=>/page/.test(t)));await fold.scrollIntoViewIfNeeded();await shot('pending');
  await page.goto(base+'?view=bill&type=HB&number=1287');await fold.locator('summary').click();await rows.filter({hasText:'agreed bill list'}).waitFor();
  await page.goto(base+'?view=bill&type=HB&number=1');await page.locator('#bill-actions').waitFor();assert.equal(await fold.count(),0);
  assert.deepEqual(errors,[]);await page.close();console.log(name,'floor debate section, transcript pages and return path passed offline');
 }
 // After the handover the 104th's bill pages are archive records and keep the section.
 const later=await browser.newPage(),errors=[];later.on('pageerror',e=>errors.push(e.message));await later.addInitScript(()=>{Date.now=()=>Date.parse('2027-01-13T18:00:01Z');});await offline(later);
 const bill=snapshot('SB0315');
 await later.route('**/api/archive?*',r=>r.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({ga:104,markup:bill.markup,officialUrl:bill.officialUrl,retrievedAt:'2027-01-13T18:00:01Z'})}));
 const u=new URL(bill.officialUrl);
 await later.goto(base+'?'+new URLSearchParams({view:'archive',ga:104,source:u.pathname+u.search}));
 const fold=later.locator('.bill-debate');await fold.locator('summary').click();await fold.locator('li a').nth(1).click();await later.locator('.debate-start').waitFor();
 assert.match(await later.locator('.mast-edition').innerText(),/104th/);await later.getByRole('link',{name:'Back to SB 315',exact:true}).click();await fold.waitFor();assert.deepEqual(errors,[]);
 console.log('Archived 104th bill keeps its floor debates after the handover');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
