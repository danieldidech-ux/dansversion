const assert=require('node:assert/strict');const {chromium,devices}=require('playwright');
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
(async()=>{const browser=await chromium.launch();try{
 for(const [name,options] of [['phone',devices['Pixel 7']],['desktop',{viewport:{width:1440,height:900}}]]){
  const page=await browser.newPage(options),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/api/**',route=>route.abort());
  for(const [chamber,count,firstName] of [['House',118,'Carol Ammons'],['Senate',59,'Neil Anderson']]) {
   await page.goto(base);
   const started=Date.now();
   await page.locator('#'+chamber.toLowerCase()).getByRole('link',{name:'Members',exact:true}).click();
   const rows=page.locator('#memberRows tr');
   await rows.nth(count-1).waitFor({timeout:2000});
   assert.equal(await rows.count(),count);
   assert.equal(await rows.first().locator('a').first().innerText(),firstName);
   assert.doesNotMatch(await page.locator('#members').innerText(),/Checking ILGA|Could not load/);
   // Members who left during the assembly follow the roster, as on ILGA.
   const former=page.locator('#formerRows tr'),left=chamber==='House'?['Harry Benton','Terra Costa Howard','Paul Jacobs','Martin J. Moylan']:['Dale Fowler','Dan McConchie'];
   for(const who of left)assert.equal(await former.getByRole('link',{name:who,exact:true}).count(),1,who);
   assert.ok(await page.getByRole('heading',{name:'Former Members',exact:true}).isVisible());
   await page.locator('#filterMembers').fill(left[0]);assert.equal(await former.count(),1);assert.equal(await page.locator('#memberEmpty').isVisible(),false);await page.locator('#filterMembers').fill('');
   await page.locator('#sort').selectOption('District');
   assert.equal(await rows.first().locator('td').nth(1).innerText(),'1');
   await page.locator('#filterMembers').fill(chamber==='House'?'Didech':'Harmon');
   assert.equal(await rows.count(),1);assert.equal(await page.locator('#formerMembers').isVisible(),false);
   await rows.first().locator('a').click();
   await page.locator('#chamberPage details').first().waitFor({timeout:3000});
   await page.goBack();await page.locator('#memberRows tr').first().waitFor();
   assert.equal(await page.locator('#filterMembers').inputValue(),chamber==='House'?'Didech':'Harmon');
   assert.equal(await page.locator('#sort').inputValue(),'District');
   assert.equal(await page.locator('#memberRows tr').count(),1);
   console.log(name,chamber,'complete directory usable with all APIs blocked; filter, district order and Back passed in',Date.now()-started,'ms');
  }
  for(const query of ['view=profile&chamber=House&id=3400','view=profile&chamber=House&id=3347&primary=1']){
   await page.goto(base+'?'+query);await page.locator('#chamberPage details').first().waitFor({timeout:3000});
   assert.equal(await page.locator('#chamberPage details:not(.dmap-fold)').count(),2);assert.equal(await page.locator('#chamberPage details.dmap-fold:not([open])').count(),1);assert.doesNotMatch(await page.locator('#chamberPage').innerText(),/Loading|Checking ILGA|Could not load/);
   assert.ok(await page.locator('#chamberPage .bill-sponsors a').count()>0);
  }
  for(const chamber of ['House','Senate']) {
   await page.goto(base+'?view=committees&chamber='+chamber);
   await page.locator('#chamberPage table a[href*="view=committees"]').first().waitFor({timeout:3000});
   assert.ok(await page.locator('#chamberPage table tr').count()>10);
   assert.doesNotMatch(await page.locator('#chamberPage').innerText(),/Could not load/);
  }
  await page.goto(base+'?view=acts');await page.locator('#acts .range-grid a').first().waitFor({timeout:3000});
  await page.locator('#acts .range-grid a').first().click();await page.locator('#acts tbody tr').nth(99).waitFor({timeout:3000});assert.equal(await page.locator('#acts .bill-sponsors > div:first-child a').count(),100);
  await page.goto(base+'?view=statutes');const statutes=page.locator('#statutes');await statutes.getByRole('link',{name:/CHAPTER\s+5\s+GENERAL PROVISIONS/i}).click({timeout:3000});await statutes.getByRole('link',{name:/Open Meetings Act/i}).click({timeout:3000});await statutes.locator('.statute-text').waitFor({timeout:3000});assert.match(await statutes.innerText(),/5 ILCS 120/);
  await page.goto(base+'?view=statutes');await statutes.getByRole('link',{name:/CHAPTER\s+105\s+SCHOOLS/i}).click();await statutes.getByRole('link',{name:/^105 ILCS 5\/\s*School Code/i}).click();await statutes.getByRole('link',{name:/^Article 1 - Short Title/i}).first().click();await statutes.locator('.statute-text').waitFor({timeout:3000});assert.match(await statutes.innerText(),/105 ILCS 5\/1-1/);
  await page.goto(base);await page.getByRole('link',{name:'Illinois Constitution',exact:true}).click();const constitution=page.locator('#constitution');await constitution.getByRole('link',{name:'ARTICLE I - BILL OF RIGHTS',exact:true}).click({timeout:3000});await constitution.locator('.constitution-text').waitFor({timeout:3000});assert.match(await constitution.innerText(),/INHERENT AND INALIENABLE RIGHTS/);
  const equal=await page.evaluate(async()=>{const response=await fetch('./snapshots/constitution-con1.json.gz');const data=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();const doc=new DOMParser().parseFromString(data.markup,'text/html');const normalize=s=>s.replace(/\s+/g,'');return normalize([...doc.querySelectorAll('pre')].map(p=>p.textContent).join(''))===normalize(document.querySelector('.constitution-text').textContent);});assert.equal(equal,true,'every word of the official article is preserved');
  await constitution.locator('.statute-toc summary').click();await constitution.getByRole('link',{name:/^SECTION 2\. DUE PROCESS/}).click();assert.match(page.url(),/#constitution-section-2/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);await page.screenshot({path:'/tmp/bill-snapshots-'+name+'.png'});console.log(name,'member profiles, Public Acts, all statute levels and Constitution work with ILGA APIs blocked');await page.close();
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
