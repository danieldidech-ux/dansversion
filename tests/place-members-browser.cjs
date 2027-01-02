// Who shares a town: the lists that open under counties, towns, townships and school districts in the
// District map section. ILGA's roster is replaced by samples; every outside source is blocked.
const assert=require('node:assert/strict'),{readFileSync}=require('node:fs');
const {chromium,devices}=require('playwright');
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
const baseline=JSON.parse(readFileSync('web/classic/member-roster.mjs','utf8').match(/^const baseline=(\{.*\});$/m)[1]);
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const [name,opts] of [['phone',devices['Pixel 7']],['desktop',{viewport:{width:1440,height:900}}]]){
   const errors=[],asked=[];let roster=null,failPlaces=true;
   const context=await browser.newContext(opts),p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
   await p.route('**/*',route=>{
    const u=new URL(route.request().url());if(u.origin!==new URL(base).origin)return route.abort();
    if(u.pathname.endsWith('/api/members')){const c=u.searchParams.get('chamber');asked.push(c);return roster?route.fulfill({json:roster(c)}):route.fulfill({status:503,body:''});}
    if(u.pathname.endsWith('/places.json')&&failPlaces){failPlaces=false;return route.fulfill({status:502,body:''});}
    return u.pathname.includes('/api/')?route.abort():route.continue();
   });
   const press=l=>name==='phone'?l.tap():l.click();
   const fits=()=>p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
   const text=async l=>(await l.innerText()).replace(/\s+/g,' ').trim();
   await p.goto(base+'?view=profile&chamber=House&id=3347#district-map');
   const row=(t,list='Municipalities')=>p.locator('.dmap-list:visible',{has:p.locator('.dmap-list-head',{hasText:new RegExp('^'+list)})}).locator('.dmap-opens',{hasText:new RegExp('^'+t+'$')}),box=p.locator('.dmap-who:visible .dmap-who-box');
   await row('Buffalo Grove').waitFor();
   // Closed until asked for, and nothing is fetched before that.
   assert.equal(await box.count(),0);assert.deepEqual(asked,[]);
   await press(row('Buffalo Grove'));await press(p.getByRole('button',{name:'Try again'}));await box.waitFor();
   const top=await row('Buffalo Grove').evaluate(e=>e.getBoundingClientRect().top);assert.ok(top>=0&&top<opts.viewport.height,'the name stays on screen');
   const cols=box.locator('.dmap-who-cols section');
   assert.equal(await text(cols.nth(0)),'Representatives Share of residents Daniel Didech (D) District 59 · 29,093 residents 67% Mary Beth Canty (D) District 54 · 9,449 residents 22% Tracy Katz Muhl (D) District 57 · 4,381 residents 10% Nabeela Syed (D) District 51 · 203 residents under 1%');
   assert.match(await text(cols.nth(1)),/^Senators .*District 30 · 29,093 residents 67% .*District 27 .*22% .*District 29 .*10% .*District 26 .*under 1%$/);
   assert.match(await text(box),/part of Buffalo Grove's 43,126 residents who live in each member's district/);
   assert.match(await box.locator('a',{hasText:'Mary Beth Canty'}).getAttribute('href'),/view=profile&chamber=House&id=\d+$/);
   assert.equal(await box.locator('a',{hasText:'Daniel Didech'}).count(),0,'the page’s own member is not a link');
   assert.ok(await fits(),name+' fits');await box.screenshot({path:'/tmp/bill-place-members-'+name+'.png'});
   assert.deepEqual([...new Set(asked)].sort(),['House','Senate']);
   // Showing the town on the map still works, and the list closes again.
   await press(box.getByRole('button',{name:'Show on map'}));assert.match(await text(p.locator('.dmap-chip')),/^Buffalo Grove/);
   await press(row('Buffalo Grove'));assert.equal(await box.count(),0);assert.equal(await row('Buffalo Grove').getAttribute('aria-expanded'),'false');
   // Counties open too. Cook's long list still ends with this page's member.
   await press(row('Lake County','Counties'));await box.waitFor();assert.match(await text(box),/^Everyone who represents Lake County .*Daniel Didech \(D\) District 59 · 100,098 residents 14% .*Residents are 2020 Census counts by block\.$/);
   assert.equal(await cols.nth(0).locator('li').count(),9);assert.ok(await fits());await press(row('Lake County','Counties'));
   await press(row('Cook County','Counties'));await box.waitFor();assert.equal(await cols.nth(0).locator('li').count(),11);assert.equal(await cols.nth(1).locator('li').count(),10);
   assert.match(await text(cols.nth(0).locator('li').last()),/^Daniel Didech \(D\) District 59 · 8,451 residents under 1%$/);
   await press(box.getByRole('button',{name:'Show all 59 representatives'}));await press(box.getByRole('button',{name:'Show all 32 senators'}));
   assert.equal(await box.locator('li').count(),91);assert.ok(await fits());await press(box.getByRole('button',{name:'Show on map'}));assert.match(await text(p.locator('.dmap-chip')),/^Cook County/);
   await press(row('Cook County','Counties'));
   await press(row('Vernon','Townships'));await box.waitFor();assert.match(await text(box),/^Everyone who represents Vernon Township .*today's township lines/);await press(row('Vernon','Townships'));
   await press(p.locator('.dmap-level',{hasText:'Schools'}));
   await press(row('Adlai E. Stevenson High School District 125','High school'));await box.waitFor();assert.match(await text(box),/not only students/);assert.ok(await fits());
   // A seat that changed hands and one that is empty, as ILGA's roster now has them.
   roster=c=>({...baseline[c],former:[],retrievedAt:new Date(Date.now()+60000).toISOString(),
    members:baseline[c].members.filter(m=>!(c==='House'&&m.district===57)).map(m=>c==='House'&&m.district===54?{...m,name:'New Member',url:'https://www.ilga.gov/House/Members/Details/9001'}:m)});
   await p.reload();await row('Buffalo Grove').waitFor();await press(row('Buffalo Grove'));
   await box.locator('a',{hasText:'New Member (D)'}).waitFor();assert.match(await text(box),/Vacant seat District 57 · 4,381 residents 10%/);
   assert.ok(!/Canty|Muhl/.test(await text(box)));
   // Chicago's long list opens in full on request.
   const from=baseline.House.members.find(m=>m.district===26).url.split('/').at(-1);
   await p.goto(base+'?view=profile&chamber=House&id='+from+'#district-map');await row('Chicago').waitFor();await press(row('Chicago'));await box.waitFor();
   assert.equal(await box.locator('li').count(),20);await press(box.getByRole('button',{name:'Show all 38 representatives'}));
   assert.equal(await box.locator('li').count(),48);assert.match(await text(box),/District 77 · land only, no residents/);assert.ok(await fits());
   assert.deepEqual(errors,[]);await context.close();
   // After January 13 the 104th's names never stand in for the 105th's.
   const later=await browser.newContext(opts),q=await later.newPage();let names=false;
   await q.addInitScript(t=>{const real=Date.now,start=real();Date.now=()=>t+real()-start;},Date.parse('2027-01-14T15:00:00Z'));
   const snapshot=JSON.parse(require('node:zlib').gunzipSync(readFileSync('web/classic/snapshots/profile-House-3347.json.gz')));
   await q.route('**/*',route=>{
    const u=new URL(route.request().url());if(u.origin!==new URL(base).origin)return route.abort();
    if(u.pathname.endsWith('/api/chamber'))return route.fulfill({json:{...snapshot,retrievedAt:'2027-01-14T15:00:00Z'}});
    if(u.pathname.endsWith('/api/members')){const c=u.searchParams.get('chamber');return names?route.fulfill({json:{members:[{name:'Sworn In',district:c==='House'?54:27,party:'D',url:'https://www.ilga.gov/'+c+'/Members/Details/9002'}],former:[],retrievedAt:'2027-01-14T15:00:00Z'}}):route.fulfill({status:503,body:''});}
    return u.pathname.includes('/api/')?route.abort():route.continue();
   });
   const bg=q.locator('.dmap-opens:visible',{hasText:/^Buffalo Grove$/}),who=q.locator('.dmap-who:visible .dmap-who-box');
   await q.goto(base+'?view=profile&chamber=House&id=3347#district-map');await bg.waitFor();await press(bg);await who.waitFor();
   assert.match(await text(who),/House District 54 9,449 residents 22%/);assert.ok(!/Canty|Walker/.test(await text(who)));
   names=true;await q.reload();await bg.waitFor();await press(bg);await who.locator('a',{hasText:'Sworn In (D)'}).first().waitFor();
   assert.ok(!/Canty|Walker/.test(await text(who)));await later.close();
   console.log(name,'who shares a place passed');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
