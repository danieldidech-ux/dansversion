// Test only (never on main): opens the members pages and every former member's page, and saves pictures.
const {chromium,devices}=require('playwright');const {readFileSync}=require('node:fs');
const base='http://127.0.0.1:10009/classic/',dir='former-check/out/';
(async()=>{
 const browser=await chromium.launch(),step=async(name,f)=>{try{await f();console.log('ok',name);}catch(e){console.log('FAILED',name,e.message.split('\n').slice(0,4).join(' '));}};
 const sizes={desktop:{viewport:{width:1366,height:900}},phone:{...devices['iPhone 13'],defaultBrowserType:undefined}};
 const open=async(opts,init)=>{const p=await browser.newPage(opts);p.on('pageerror',e=>console.log('PAGE ERROR',e.message));if(init)await init(p);return p;};
 const live=p=>p.waitForFunction(()=>/2027/.test(document.querySelector('#memberTime')?.textContent));
 const bottom=async(p,sel,name)=>{await p.evaluate(s=>{const r=document.querySelector(s).getBoundingClientRect();scrollTo(0,r.bottom+scrollY-innerHeight*.8);},sel);await p.waitForTimeout(300);await p.screenshot({path:dir+name+'.png'});};
 const wide=p=>p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
 const after=Date.parse('2027-01-14T15:00:00Z');
 const handover=p=>p.addInitScript(t=>{const real=Date.now,start=real();Date.now=()=>t+real()-start;},after);
 const main=c=>readFileSync(dir+'raw-'+c+'.html','utf8').match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)[1].replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'');
 await Promise.all(Object.entries(sizes).flatMap(([size,opts])=>['House','Senate'].map(chamber=>step(size+' '+chamber,async()=>{
  const p=await open(opts);await p.goto(base+'?view=members&chamber='+chamber);await p.locator('#formerRows tr').first().waitFor();await live(p);
  console.log(size,chamber,'former',JSON.stringify(await p.locator('#formerRows tr').evaluateAll(rs=>rs.map(r=>[...r.cells].slice(0,3).map(c=>c.textContent).join('|')))),'rows',await p.locator('#memberRows tr').count(),'too wide by',await wide(p));
  await bottom(p,'#formerMembers',size+'-'+chamber);
  const n=await p.locator('#formerRows tr').count();
  for(let i=0;i<n;i++){const row=p.locator('#formerRows tr').nth(i);await row.locator('summary').click();await row.locator('details p').waitFor({timeout:40000});await p.waitForFunction(i=>/\d{4}/.test(document.querySelectorAll('#formerRows tr')[i].querySelector('details').textContent),i,{timeout:40000});}
  console.log(size,chamber,'service',JSON.stringify(await p.locator('#formerRows details').allInnerTexts()));
  await bottom(p,'#formerMembers',size+'-'+chamber+'-service');
  for(const sort of ['District','Tenure']){await p.locator('#sort').selectOption(sort);await p.waitForTimeout(sort==='Tenure'?2500:300);console.log(size,chamber,sort,JSON.stringify(await p.locator('#formerRows tr').evaluateAll(rs=>rs.map(r=>r.cells[1].textContent))));await bottom(p,'#formerMembers',size+'-'+chamber+'-'+sort);}
  await p.locator('#sort').selectOption('Alphabetical');
  for(let i=0;i<n;i++){const a=p.locator('#formerRows a').nth(i),name=await a.innerText();await a.click();await p.locator('#chamberPage .mp-name h1').filter({hasText:name}).waitFor({timeout:40000});const h=await p.locator('#chamberPage h1').innerText();if(size==='desktop'&&chamber==='House'&&i===3)await p.screenshot({path:dir+'profile-moylan.png'});await p.goBack();await p.locator('#formerRows tr').nth(n-1).waitFor();await p.waitForTimeout(400);console.log(size,chamber,'opened',h.replace(/\s+/g,' '),'| back at',await p.evaluate(()=>Math.round(scrollY)),'focus',await p.evaluate(()=>document.activeElement?.textContent.slice(0,30)));}
  await p.close();
 }))));
 await Promise.all(Object.entries(sizes).flatMap(([size,opts])=>[
  step(size+' 105th, none left yet, then one',async()=>{const p=await open(opts,handover);let former=[];
   await p.route('**/api/assembly-context',r=>r.fulfill({json:{number:105,id:42,label:'105th General Assembly (2027-2028)',years:'2027-2028',regularSession:900,ready:true}}));
   await p.route('**/api/members?*',r=>r.fulfill({json:{members:[{name:'Sample Member',district:1,party:'D',url:'https://www.ilga.gov/House/Members/Details/9001'}],former,officialUrl:'https://www.ilga.gov/House/Members/List',retrievedAt:new Date(after+former.length*1000).toISOString(),stale:false}}));
   await p.goto(base+'?view=members&chamber=House');await p.getByText('Sample Member',{exact:true}).waitFor();console.log(size,'105th with none: section visible',await p.locator('#formerMembers').isVisible(),await p.locator('.mast-edition').innerText());
   former=[{name:'Left Early',district:2,party:'R',url:'https://www.ilga.gov/House/Members/Details/9002'}];await p.reload();await p.getByText('Left Early',{exact:true}).waitFor();console.log(size,'105th with one: section visible',await p.locator('#formerMembers').isVisible());await p.close();}),
  ...['House','Senate'].map(chamber=>step(size+' 104th archive after the switch, '+chamber,async()=>{const p=await open(opts,handover);await p.route('**/api/archive?*',r=>r.fulfill({json:{ga:104,markup:main(chamber),officialUrl:'https://www.ilga.gov/'+chamber+'/Members/List',retrievedAt:new Date(after).toISOString(),witnesses:{}}}));
   await p.goto(base+'?'+new URLSearchParams({view:'archive',ga:104,source:'/'+chamber+'/Members/List'}));await p.waitForFunction(()=>/Representative|Senator/.test(document.querySelector('.archive-content #myTable th')?.textContent));
   console.log(size,'104th archive',chamber,JSON.stringify(await p.locator('.archive-content #myTable').evaluateAll(ts=>ts.map(t=>t.tBodies[0].rows.length))),JSON.stringify(await p.locator('.archive-content #myTable').nth(1).locator('tbody tr').allInnerTexts()),'too wide by',await wide(p));
   await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:dir+size+'-104-archive-'+chamber+'-top.png'});await bottom(p,'.archive-content .archive-tools',size+'-104-archive-'+chamber);await p.close();})),
  step(size+' 103rd archive',async()=>{const p=await open(opts);await p.goto(base+'?'+new URLSearchParams({view:'archive',ga:103,source:'/House/Members/List'}));await p.locator('#myTable').nth(1).locator('tbody tr').first().waitFor();await bottom(p,'.archive-content .archive-tools',size+'-103-archive-House');await p.close();}),
 ]));
 await browser.close();
})();
