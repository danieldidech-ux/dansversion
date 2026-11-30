const assert=require('node:assert/strict');const {chromium,devices}=require('playwright');
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
const path=(ga,source,extra={})=>base+'?'+new URLSearchParams({view:'archive',ga,...(source?{source}:{}),...extra});
(async()=>{const browser=await chromium.launch();try{
 const initial=await browser.newPage();await initial.route('**/classic.mjs*',route=>route.abort());for(const query of ['view=assemblies','view=archive&ga=103']){await initial.goto(base+'?'+query);assert.equal(await initial.locator('#chamberPage .chamber-content').isVisible(),false,'current bill placeholder stays hidden before archive initialization');}await initial.close();
 for(const [name,options] of [['phone',devices['Pixel 7']],['desktop',{viewport:{width:1440,height:900}}]]){
  const page=await browser.newPage(options),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/api/**',route=>route.abort());
  await page.goto(base+'?view=assemblies');await page.locator('.assembly-grid a').nth(27).waitFor();assert.equal(await page.locator('.assembly-grid a').count(),28);
  await page.getByRole('link',{name:'103rd General Assembly 2023-2024',exact:true}).click();await page.locator('.archive-home').waitFor();assert.match(await page.locator('.mast-edition').innerText(),/103rd/);
  await page.goto(path(103,'/House/Members/List'));const rows=page.locator('#myTable').first().locator('tbody tr');await rows.nth(117).waitFor({timeout:3000});assert.equal(await rows.count(),118);assert.match(await rows.first().innerText(),/Carol Ammons/);
  await page.getByLabel('Sort members',{exact:true}).selectOption('district');assert.equal(await rows.first().locator('td').nth(1).innerText(),'1');
  await page.getByLabel('Filter members',{exact:true}).fill('Ammons');assert.equal(await rows.count(),1);await rows.first().locator('a').click();await page.locator('#chamberPage').getByText('Carol Ammons',{exact:false}).first().waitFor({timeout:3000});assert.equal(new URL(page.url()).searchParams.get('ga'),'103');await page.goBack();await page.getByLabel('Filter members',{exact:true}).waitFor();assert.equal(await page.getByLabel('Filter members',{exact:true}).inputValue(),'Ammons');
  // ILGA includes both desktop tables and mobile cards in saved member markup.
  await page.route('**/api/archive?*',r=>{const u=new URL(r.request().url());if(u.searchParams.get('ga')==='98'&&u.searchParams.get('source')==='/House/Members/Details/2063?Primary=True')return r.fulfill({contentType:'application/json',body:JSON.stringify(require('./fixtures/archive-member-98.json'))});return r.abort();});
  await page.goto(path(98,'/House/Members/Details/2063?Primary=True'));await page.locator('.archive-tools').waitFor();
  assert.equal(await page.getByRole('link',{name:'HB0189',exact:true}).count(),1,'one bill entry, without the duplicate mobile card');
  assert.equal(await page.getByRole('link',{name:'View All Bills',exact:true}).count(),1,'one bill-list toggle');
  assert.equal(await page.getByRole('link',{name:'Agriculture & Conservation',exact:true}).count(),1,'one committee entry');
  assert.equal(await page.locator('.archive-content table').count(),2,'bills and committees retained');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:'/tmp/bill-archive-profile-'+name+'.png'});
  await page.goto(path(103,'/House/Committees'));const toggle=page.locator('.archive-toggle').first();await toggle.waitFor({timeout:3000});assert.equal(await toggle.getAttribute('aria-expanded'),'false');await toggle.click();assert.equal(await toggle.getAttribute('aria-expanded'),'true');
  await page.goto(path(103,'/Legislation/PublicActs'));await page.locator('.archive-content .range-grid a').first().waitFor({timeout:3000});await page.locator('.archive-content .range-grid a').first().click();await page.locator('.archive-content table tr').nth(99).waitFor({timeout:3000});assert.equal(await page.locator('.archive-content table tr').count(),100);
  await page.goto(path(103,'/House/Journals'));await page.locator('.archive-content a[href*=".pdf"]').first().waitFor({timeout:3000});const pdf=await page.locator('.archive-content a[href*=".pdf"]').first().getAttribute('href');assert.match(pdf,/view=archive/);assert.match(pdf,/ga=103/);
  await page.goto(path(77,'/Legislation'));await page.locator('.archive-tools').waitFor({timeout:3000});assert.match(await page.locator('#chamberPage h1').innerText(),/77th/);
  await page.goto(path(103,'/Legislation'));await page.getByRole('link',{name:'SB 1902–2001',exact:true}).click();await page.getByRole('link',{name:'SB1999',exact:true}).first().waitFor({timeout:3000});await page.getByRole('link',{name:'SB1999',exact:true}).first().click();await page.getByRole('heading',{name:'ABANDONED INFANTS',exact:true}).waitFor({timeout:3000});assert.match(await page.locator('#chamberPage h1').innerText(),/103rd/);assert.equal(new URL(page.url()).searchParams.get('ga'),'103');
  await page.getByRole('link',{name:'Full Text',exact:true}).click();await page.getByRole('link',{name:'Enrolled',exact:true}).first().waitFor({timeout:3000});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);await page.screenshot({path:'/tmp/bill-archives-'+name+'.png'});
  await page.goto(path(102,'/House/Members/List'));await page.locator('#myTable tbody tr').first().waitFor({timeout:3000});assert.match(await page.locator('#chamberPage h1').innerText(),/102nd/);await page.close();console.log(name,'historical directories, filtering, Back, committees, Public Acts, journals, bill status and text passed with API blocked');
 }
 const page=await browser.newPage();await page.goto(path(103,'/Search?q=abandoned'));await page.locator('.archive-content ol li').first().waitFor({timeout:45000});assert.match(await page.locator('#chamberPage h1').innerText(),/103rd/);assert.ok(await page.locator('.archive-content a[href*="ga=103"]').count()>0);await page.close();console.log('Native historical keyword search passed');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
