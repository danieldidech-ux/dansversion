// The lists of bills on statute pages, with every outside source blocked and the feed's answers
// replaced by samples.
const assert=require('node:assert/strict');
const {chromium,devices}=require('playwright');
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
const number=n=>'HB'+String(n).padStart(4,'0');
const entries=[['SB0025','','104-0458'],['SB0009','new',''],['HB0100','rep',''],...Array.from({length:10},(_,i)=>[number(i+1),'',''])];
const bill=([number,kind,act])=>({number,kind,act,title:'OPEN MTGS-STATEWIDE ASSOC',date:'2026-12-18',action:act?'Public Act '+act:'Rule 19(a) / Re-referred to Rules Committee',retrievedAt:'2026-12-20T00:00:00.000Z',
 summary:{senateSponsor:'Steve Stadelman',houseSponsor:'Daniel Didech',senateSponsorId:'3296',houseSponsorId:'3347',billStatus:act?'signed':'',bothChambers:!!act}});
const act='?view=statutes&part=Articles&ChapterID=2&ActID=84&Chapter=GENERAL+PROVISIONS&MajorTopic=GOVERNMENT';
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const [name,opts] of [['phone',devices['Pixel 7']],['desktop',{viewport:{width:1440,height:900}}]]){
   const errors=[],asked=[];let fail=true,slow=0,empty=false;
   const context=await browser.newContext(opts),p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
   await p.route('**/*',async route=>{
    const u=new URL(route.request().url());if(u.origin!==new URL(base).origin)return route.abort();
    if(u.pathname.endsWith('/api/statute-bills')){
     const q=u.searchParams,section=q.get('section');asked.push(u.search);if(slow)await new Promise(r=>setTimeout(r,slow));
     if(section&&fail){fail=false;return route.fulfill({status:502,body:''});}
     return route.fulfill({json:section?{ga:104,bills:entries.map(bill)}:{ga:104,sections:empty||q.get('act')!=='5-120'?{}:{'2':entries,'2.06':[['HB0001','','']],'99':[['HB0002','','']],Act:[['HB0003','rep','']]}}});
    }
    return u.pathname.includes('/api/')?route.abort():route.continue();
   });
   const folds=p.locator('.statute-text .statute-bills'),fits=()=>p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
   await p.goto(base+act);await folds.first().waitFor();
   // One under each section that a bill names, folded, and asked for once for the whole act.
   assert.equal(await folds.count(),2);assert.equal(asked.length,1);assert.match(asked[0],/ga=104&act=5-120$/);
   assert.equal(await p.locator('.statute-bills').first().locator('summary').innerText(),'Bills this session that would repeal this whole act (1)');
   const two=folds.first();assert.equal(await two.evaluate(e=>e.open),false);
   // A bill that would add another section under the same number is left out.
   assert.equal(await two.locator('summary').innerText(),'Bills this session that list this section (12)');
   assert.ok(await two.evaluate(e=>{const order=[...e.parentNode.childNodes].map(n=>n.textContent.trim()).filter(Boolean),i=order.findIndex(t=>t.startsWith('Bills this session'));return order[i-1].includes('5 ILCS 120/2')&&order[i+1]==='Sec. 2.';}));
   await two.locator('summary').click();await two.getByRole('button',{name:'Try again'}).click();
   await two.locator('tbody tr').first().waitFor();assert.equal(await two.locator('tbody tr').count(),5);
   const law=two.locator('tbody tr').first();assert.equal(await law.getAttribute('class'),'bill-signed');assert.match((await law.innerText()).replace(/\s+/g,' '),/SB0025 — Signed by governor OPEN MTGS-STATEWIDE ASSOC Steve Stadelman Daniel Didech 12\/18\/2026 ?Public Act 104-0458/);
   assert.match(await two.locator('tbody tr').nth(1).innerText(),/Would repeal this section/);
   assert.equal(await law.locator('a').first().getAttribute('href'),'?view=bill&type=SB&number=25');assert.match(await law.locator('.bill-sponsors a').last().getAttribute('href'),/view=profile&chamber=House&id=3347/);
   await two.getByRole('button',{name:'Show all 12'}).click();assert.equal(await two.locator('tbody tr').count(),12);assert.equal(await two.getByRole('button').count(),0);assert.ok(await fits());
   await two.screenshot({path:'/tmp/bill-statute-list-'+name+'.png'});
   // The list of sections at the top is unchanged, and print leaves the lists out.
   assert.match(await p.locator('.statute-toc summary').innerText(),/^Sections in this text \(\d+\)$/);
   await p.emulateMedia({media:'print'});assert.equal(await p.locator('.statute-bills:visible').count(),0);await p.emulateMedia({media:'screen'});
   // A reader sent straight to a section stays there when the lists arrive above it.
   slow=1500;await p.goto('about:blank');await p.goto(base+act+'#s-5-ILCS-120-2.06');const target=p.locator('[id="s-5-ILCS-120-2.06"]');await target.waitFor();await p.waitForTimeout(700);
   const before=await target.evaluate(e=>e.getBoundingClientRect().top);assert.equal(await folds.count(),0);await folds.first().waitFor();const after=await target.evaluate(e=>e.getBoundingClientRect().top);
   assert.ok(Math.abs(after-before)<3,name+' moved from '+before+' to '+after);
   // No bills yet, as on the first days of a new assembly: the statute page is as it always was.
   slow=0;empty=true;await p.goto('about:blank');await p.goto(base+act);await p.locator('.statute-text').waitFor();await p.waitForTimeout(500);assert.equal(await p.locator('.statute-bills').count(),0);
   assert.deepEqual(errors,[]);await context.close();console.log(name,'statute bill lists passed');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
