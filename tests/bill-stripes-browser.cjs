const assert=require('node:assert/strict');const {chromium,devices}=require('playwright');
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
(async()=>{const browser=await chromium.launch();try{
 for(const [name,opts] of [['phone',devices['Pixel 7']],['desktop',{viewport:{width:1440,height:900}}]]){
  const page=await browser.newPage(opts);await page.goto(base);
  const result=await page.evaluate(async()=>{
   const {paintBill,legend}=await import('./bill-rows.mjs');
   const area=document.createElement('section');area.append(legend());const table=document.createElement('table');area.append(table);document.body.replaceChildren(area);
   const cases=[['committee',true],['committee',false],['both',true],['signed',true],['passed',true],['vetoed',true]];
   const rows=cases.map(([billStatus,bothChambers],i)=>{const row=table.insertRow();row.insertCell().textContent='HB'+(99991+i);row.insertCell().className='bill-sponsors';paintBill(row,{number:'HB'+(99991+i),summary:{billStatus,bothChambers,houseSponsor:'Example House sponsor',senateSponsor:bothChambers?'Example Senate sponsor':null}});return row;});
   const before=rows.map(row=>({className:row.className,title:row.title,image:getComputedStyle(row).backgroundImage}));
   const swatch=getComputedStyle(area.querySelector('.committee-both'),'::before').backgroundImage;
   paintBill(rows[0],{number:'HB99991',summary:{billStatus:'both',bothChambers:true}});
   return {before,swatch,after:getComputedStyle(rows[0]).backgroundImage,afterClass:rows[0].className};
  });
  assert.equal(result.before[0].className,'bill-committee-both');assert.match(result.before[0].image,/repeating-linear-gradient/);assert.match(result.before[0].title,/both chambers.*substantive committee/);
  assert.equal(result.swatch,result.before[0].image);
  for(const [i,status] of ['committee','both','signed','passed','vetoed'].entries()){assert.equal(result.before[i+1].className,'bill-'+status);assert.equal(result.before[i+1].image,'none');}
  assert.equal(result.after,'none');assert.equal(result.afterClass,'bill-both');
  await page.screenshot({path:'/tmp/bill-stripes-'+name+'.png'});await page.close();console.log(name,'combined status, priority colors and refresh clearing passed');
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
