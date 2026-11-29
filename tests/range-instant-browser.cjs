const assert=require('node:assert/strict');
const {chromium,devices}=require('playwright');
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
(async()=>{
 const browser=await chromium.launch();
 try{for(const [name,device] of [['phone',devices['Pixel 7']],['desktop',{viewport:{width:1440,height:900}}]]){
  const page=await browser.newPage(device),errors=[];page.on('pageerror',e=>errors.push(e.message));
  let release,requests=0;
  const held=new Promise(resolve=>release=resolve);
  await page.route('**/api/**',async route=>{
   if(new URL(route.request().url()).pathname.endsWith('/range')){requests++;await held;}
   await route.abort().catch(()=>{});
  });
  await page.goto(base+'?view=bills&type=HB&first=101&last=200');
  await page.locator('#billRows tr').nth(99).waitFor({timeout:3000});
  assert.equal(await page.locator('#billRows tr').count(),100);
  assert.equal(await page.locator('#billRows tr').first().locator('td').first().innerText(),'HB0101');
  assert.equal(await page.locator('#billRows tr').last().locator('td').first().innerText(),'HB0200');
  assert.doesNotMatch(await page.locator('#bills').innerText(),/Checking ILGA/);
  assert.equal(await page.locator('#billRows td:nth-child(2) a').count(),100);
  await page.locator('#filterBills').fill('HB0150');
  release();
  await page.getByText('Showing saved bills.',{exact:false}).waitFor();
  assert.equal(await page.locator('#billRows tr').count(),1,'failed refresh retains filtered list');
  assert.match(await page.locator('#billRows').innerText(),/HB0150/);
  assert.equal(requests,1);
  assert.deepEqual(errors,[]);
  console.log(name,'HB 101–200 rendered all 100 official rows before ILGA responded; filter survived offline refresh');
  await page.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
