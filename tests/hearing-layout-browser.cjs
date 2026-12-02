const assert=require('node:assert/strict');const {chromium,devices}=require('playwright');
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
const official='https://www.ilga.gov/House/Hearings/Details/3062/23244';
const markup=`<h2>House Judiciary - Civil Committee Hearing Details - 104th General Assembly</h2><table><tr><td>Date: 12/01/2026 2:00 PM</td></tr><tr><td>Location: Room D-1</td></tr></table><table><tr><th>Bill #</th><th>Motion</th><th>Vote Motion</th><th>Vote Total</th><th>Vote Result</th><th>Witness Slip Results</th></tr>${[['HB5329 (SFA1)','Concur','Recommends Be Adopted','15 - 0 - 0','Recommends Be Adopted'],['SB3401','','','','']].map(([bill,motion,vm,total,result])=>`<tr><td><a href="/Legislation/BillStatus?DocTypeID=${bill.slice(0,2)}&DocNum=${bill.slice(2,6)}&GAID=18">${bill}</a></td><td>${motion}</td><td>${vm}</td><td>${total}</td><td>${result}</td><td><a href="/House/Hearings/Results?committeeid=3062&hearingid=23244&view=Witness">View Witness Slips</a> <a href="/House/Hearings/Results?committeeid=3062&hearingid=23244&view=Bill">View Vote Details</a></td></tr>`).join('')}</table>`;
(async()=>{const browser=await chromium.launch();try{
 for(const [name,opts] of [['phone',devices['Pixel 7']],['desktop',{viewport:{width:1440,height:900}}]]){
  const page=await browser.newPage(opts);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/**',route=>{const u=new URL(route.request().url());return u.pathname.endsWith('/chamber')?route.fulfill({contentType:'application/json',body:JSON.stringify({markup,officialUrl:official,retrievedAt:new Date().toISOString()})}):route.abort();});
  await page.goto(base+'?view=committees&chamber=House&id=3062&tab=HearingDetails&hearing=23244');
  const table=page.locator('.hearing-bills');await table.waitFor();
  assert.deepEqual(await table.locator('th').allTextContents(),['Bill','Sponsors','Motion','Vote','Records']);
  const rows=table.locator('tr[data-bill]');assert.equal(await rows.count(),2);
  const first=rows.first();assert.equal(await first.locator('td').count(),5);
  assert.equal(await first.locator('td').nth(3).getByText('Recommends Be Adopted',{exact:true}).count(),1);
  assert.equal(await first.locator('.hearing-vote-total').innerText(),'15 - 0 - 0');
  assert.equal(await first.locator('.hearing-vote-total').evaluate(n=>getComputedStyle(n).whiteSpace),'nowrap');
  const links=first.locator('td:last-child a');assert.equal(await links.count(),2);
  const positions=await links.evaluateAll(ns=>ns.map(n=>n.getBoundingClientRect().top));assert.ok(positions[1]>positions[0]);
  assert.equal(await rows.last().locator('td').nth(3).innerText(),'—');
  assert.ok(await first.locator('.bill-sponsors').innerText());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(name==='desktop')assert.ok(await table.evaluate(n=>n.scrollWidth<=n.parentElement.clientWidth));
  await page.screenshot({path:'/tmp/bill-hearing-layout-'+name+'.png',fullPage:true});assert.deepEqual(errors,[]);await page.close();
  console.log(name,'hearing bill columns, vote deduplication, record links and overflow passed');
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
