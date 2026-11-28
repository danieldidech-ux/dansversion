const assert=require('node:assert/strict');
const {chromium,devices}=require('playwright');
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const [name,device] of [['phone',devices['Pixel 7']],['desktop',{viewport:{width:1440,height:900}}]]) {
   const page=await browser.newPage(device),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(base+'?view=bill&type=SB&number=315');
   const root=page.locator('#bill');
   await root.locator('#bill-actions').waitFor({timeout:65000});
   assert.match(await root.locator('h1').innerText(),/SB0315/);
   assert.match(await root.locator('.bill-lead .bill-sponsors em').innerText(),/Daniel Didech/);
   assert.equal(await root.locator('.bill-lead.bill-signed').count(),1);
   assert.match(await root.innerText(),/Synopsis As Introduced/);
   assert.equal(await root.locator('script,iframe,object').count(),0);
   await page.screenshot({path:'/tmp/bill-'+name+'.png',fullPage:false});
   const nav=root.getByRole('navigation',{name:'Bill records'});
   await nav.getByRole('link',{name:'Full Text',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('#bill .bill-document')?.textContent.includes('Artificial Intelligence Safety Measures Act'),null,{timeout:65000});
   assert.equal(new URL(page.url()).origin,new URL(base).origin);
   await root.locator('.bill-content').getByRole('link',{name:'Introduced',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('#bill .bill-document')?.textContent.includes('Predatory Loan Prevention'),null,{timeout:65000});
   await root.locator('.bill-content').getByRole('link',{name:'Senate Amendment 002',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('#bill .bill-document')?.textContent.includes('frontier'),null,{timeout:65000});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await nav.getByRole('link',{name:'Votes',exact:true}).click();
   await root.locator('.bill-content').getByRole('link',{name:/Third Reading - May 27, 2026/}).waitFor({timeout:65000});
   assert.ok(await root.locator('.bill-content a[href$=".pdf" i]').count());
   await nav.getByRole('link',{name:'Witness Slips',exact:true}).click();
   await root.getByLabel('Find a witness').waitFor({timeout:65000});
   if(!await root.locator('.bill-content tbody tr').count()) {const q=new URL(page.url()).searchParams;const data=await page.request.get(new URL('api/bill?'+q,base).href).then(r=>r.json());console.log('Witness response',data.witnessMarkup?.slice(0,5000));}
   assert.ok(await root.locator('.bill-content tbody tr').count());
   await root.locator('.bill-content').getByRole('link',{name:/Opponents:/}).click();
   await page.waitForFunction(()=>document.querySelector('#bill .bill-content input') && !document.querySelector('#bill .bill-content[aria-busy]'),null,{timeout:65000});
   await root.locator('.bill-content').getByRole('link',{name:'Senate Amendment 002',exact:true}).click();
   await root.getByLabel('Find a witness').waitFor({timeout:65000});
   await root.locator('.bill-content').getByRole('link',{name:/Opponents:/}).click();
   await page.waitForFunction(()=>document.querySelector('#bill .bill-content input') && !document.querySelector('#bill .bill-content[aria-busy]'),null,{timeout:65000});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await nav.getByRole('link',{name:'Overview',exact:true}).click();
   await root.locator('#bill-actions').waitFor();
   await root.locator('.bill-lead').getByRole('link',{name:'Daniel Didech',exact:true}).click();
   await page.locator('#chamberPage h1').filter({hasText:'Daniel Didech'}).waitFor({timeout:65000});
   assert.deepEqual(errors,[]);
   console.log(name,'native overview, sponsor, full text, amendment, votes, witness positions and responsive layout passed');
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
