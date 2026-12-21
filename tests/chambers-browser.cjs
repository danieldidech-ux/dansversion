const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const tls=require('node:tls'),fs=require('node:fs'),{X509Certificate}=require('node:crypto');
const pem=fs.readFileSync(require('node:path').join(__dirname,'../sectigo-ovr40.pem'),'utf8'),issuer=new X509Certificate(pem);
assert.ok(issuer.ca&&Date.now()<Date.parse(issuer.validTo)&&tls.rootCertificates.some(root=>{const cert=new X509Certificate(root);return cert.subject===issuer.issuer&&issuer.verify(cert.publicKey);}));
tls.setDefaultCACertificates([...tls.rootCertificates,pem]);
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
(async()=>{
  const browser=await chromium.launch();
  try {
    for (const [device,config] of [['phone',devices['Pixel 7']],['desktop',{viewport:{width:1440,height:900}}]]) {
      const page=await browser.newPage(config);
      page.setDefaultTimeout(40000);
      const pageBody=page.locator('#chamberPage'), list=page.locator('#memberRows tr');
      const open=async query=>{await page.goto(base+'?'+new URLSearchParams(query));};
      for (const chamber of ['House','Senate']) {
        const homeLink=async label=>{
          await page.goto(base);
          await page.locator('#'+chamber.toLowerCase()).getByRole('link',{name:label,exact:true}).click();
          await pageBody.locator('time').waitFor();
        };
        await homeLink('Rules');
        assert.ok(await pageBody.locator('li a[href$=".pdf" i]').count()>0);
        await homeLink('Committees');
        if(chamber==='House') {
          const toggle=pageBody.getByRole('button',{name:'Show subcommittees for Gaming',exact:true});
          const child=pageBody.getByRole('link',{name:'Special Topics Subcommittee',exact:true});
          await toggle.waitFor();assert.equal(await child.isVisible(),false);
          await toggle.click();assert.ok(await child.isVisible());
          await pageBody.getByRole('button',{name:'Hide subcommittees for Gaming',exact:true}).click();
          assert.equal(await child.isVisible(),false);
        }
        const comm=pageBody.locator('table a[href*="view=committees"]').first();
        await comm.click();await pageBody.locator('time').waitFor();
        const profile=pageBody.locator('table a[href*="view=profile"]').first();
        await profile.waitFor();
        await pageBody.getByRole('link',{name:'Hearings',exact:true}).click();
        await pageBody.locator('time').waitFor();
        await pageBody.getByRole('link',{name:'Bills',exact:true}).first().click();
        await pageBody.locator('time').waitFor();
        await open({view:'members',chamber});
        await list.first().waitFor();
        const names=await list.locator('td:first-child a').allTextContents();
        // Live and saved directories can differ in honorifics (Paul Jacobs / Dr. Paul Jacobs).
        // Sorting must preserve member identities and their order, not a stale display label.
        const memberLinks=await list.locator('td:first-child a').evaluateAll(as=>as.map(a=>a.getAttribute('href')));
        if(chamber==='House')assert.match(names[0],/Ammons/);
        await page.locator('#sort').selectOption('Tenure');
        await page.locator('.tenure-value').first().waitFor({timeout:5000});
        const ranks=await list.locator('.rank-cell').allTextContents();
        assert.deepEqual(ranks,Array.from({length:names.length},(_,i)=>String(i+1)));
        if (chamber==='House') {
          const rankOf=async name=>Number(await list.filter({hasText:name}).locator('.rank-cell').textContent());
          const grasse=list.filter({hasText:'Nicolle Grasse'});
          assert.doesNotMatch(await grasse.locator('.tenure-value').innerText(),/≈/);
          const didech=await rankOf('Daniel Didech');
          assert.ok(await rankOf('Wayne A. Rosenthal')<await rankOf('Jennifer Gong-Gershowitz'));
          assert.ok(await rankOf('Jennifer Gong-Gershowitz')<didech);
          assert.ok(await rankOf('Patrick Windhorst')<await rankOf('Kam Buckner'));
          await page.locator('#filterMembers').fill('Didech');
          assert.equal(await rankOf('Daniel Didech'),didech);
          await page.locator('#filterMembers').fill('');
        }
        if (chamber==='Senate') {
          const rankOf=async name=>Number(await list.filter({hasText:name}).locator('.rank-cell').textContent());
          assert.ok(await rankOf('Sara Feigenholtz')>await rankOf('Don Harmon'));
          assert.ok(await rankOf('Sara Feigenholtz')<await rankOf('Adriane L. Johnson'));
          assert.match(await page.locator('#tenureStatus').innerText(),/Longest Senate service first/);
          const rezin=list.filter({hasText:'Sue Rezin'});
          if (await rezin.count()) assert.match(await rezin.locator('.tenure-value').innerText(),/\d+ yr/);
        }
        const values=await page.locator('.tenure-value').allTextContents();
        const months=values.map(v=>v==='Unavailable'?-1:Number(/(\d+) yr/.exec(v)?.[1]||0)*12+Number(/(\d+) mo/.exec(v)?.[1]||0));
        const missing=await list.evaluateAll(rs=>rs.filter(r=>r.querySelector('.tenure-value')?.textContent==='Unavailable').map(r=>r.querySelector('a').getAttribute('href')));
        console.log(chamber,'missing service dates',missing.length);
        assert.ok(months.filter(n=>n>=0).length>names.length*.9);
        assert.deepEqual(months,[...months].sort((a,b)=>b-a));
        await page.locator('#sort').selectOption('Alphabetical');
        assert.deepEqual(await list.locator('td:first-child a').evaluateAll(as=>as.map(a=>a.getAttribute('href'))),memberLinks);
        await list.first().locator('a').click();
        await pageBody.locator('time').waitFor();
        assert.ok(await pageBody.getByText('Sponsored legislation',{exact:true}).isVisible());
        assert.ok(await pageBody.getByText('Committee assignments',{exact:true}).isVisible());
        console.log(device,chamber,'rules, committees, profiles, surname order and tenure passed;',months.filter(v=>v>=0).length,'of',names.length,'dated');
      }
      // Leadership headers must not hide office details, biographies or paired members.
      const profileCheck=await browser.newPage(config);await profileCheck.route('**/api/**',r=>r.abort());
      for(const [chamber,id] of [['House',3273],['Senate',3268],['House',3347]]){
        await profileCheck.goto(base+'?'+new URLSearchParams({view:'profile',chamber,id}));
        const content=profileCheck.locator('#chamberPage .chamber-content');
        await content.getByRole('heading',{name:'Springfield Office',exact:true}).waitFor({timeout:5000});
        assert.ok(await content.getByRole('heading',{name:'District Office',exact:true}).isVisible());
        assert.ok(await content.getByRole('heading',{name:'Biography',exact:true}).isVisible());
        const associated=content.locator('section').filter({has:profileCheck.getByRole('heading',{name:/Associated (Senator|Representatives)/})});
        assert.ok(await associated.locator('a[href*="view=profile"]').count()>0);
        if(id===3273){assert.match(await content.innerText(),/6117 West Cermak Road/);assert.match(await content.innerText(),/former Senior Policy Advisor/);assert.equal(await associated.getByRole('link',{name:'Javier L. Cervantes',exact:true}).getAttribute('href'),'?view=profile&chamber=Senate&id=3403');await profileCheck.screenshot({path:'/tmp/bill-profile-details-'+device+'.png'});}
        assert.ok(await profileCheck.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      }
      await profileCheck.close();
      const cold=await browser.newPage(config);
      // A slow or unavailable live feed must never block the first ranking.
      await cold.route('**/api/tenure?*',route=>route.abort());
      await cold.goto(base+'?view=members&chamber=House&sort=tenure');
      await cold.locator('#memberRows .rank-cell').last().waitFor({timeout:5000});
      assert.equal(await cold.locator('#memberRows .rank-cell').last().textContent(),'118');
      assert.ok(await cold.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      console.log(device,'cold House ranks 1–118 visible in',Math.round(await cold.evaluate(()=>performance.now())),'ms');
      await cold.close();
      await page.goto(base+'?view=profile&chamber=House&id=3347#committee-assignments');
      const assignments=page.locator('#committee-assignments[open] .assignment-list');
      await assignments.waitFor();
      for (const [parent,children] of [
        ['Revenue & Finance',['Finance Subcommittee','Income Tax Subcommittee','Sales Tax Subcommittee']],
        ['Gaming',['Special Topics Subcommittee']],
        ['Judiciary - Civil',['Commercial & Property Law Sub']],
        ['Elem Sec Ed: Adm., Lic. & Charter',['Teacher Policy & Research']]
      ]) {
        const group=assignments.locator(':scope > li').filter({has:page.getByRole('link',{name:parent,exact:true})});
        for (const child of children) assert.ok(await group.locator('ul').getByRole('link',{name:child,exact:true}).isVisible());
      }
      const metadata=assignments.locator('.assignment-meta').first();
      assert.equal(await metadata.isVisible(),false);
      assert.equal(await assignments.getByText(/^Subcommittees?$/).count(),0);
      await page.getByLabel('Show chairs').check();
      assert.ok(await metadata.isVisible());
      assert.doesNotMatch(await assignments.innerText(),/HJUA|HREF|HOGC|HELO/);
      assert.ok(await assignments.locator('.assignment-meta a').first().isVisible());
      await page.getByLabel('Show chairs').uncheck();
      assert.ok(await assignments.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await open({view:'committees',chamber:'House',id:3123,tab:'Hearings'});
      const detail=pageBody.getByRole('link',{name:'Details',exact:true}).first();
      await detail.waitFor();
      assert.match(await detail.getAttribute('href'),/tab=HearingDetails/);
      await detail.click();await pageBody.locator('time').waitFor();
      assert.match(await pageBody.innerText(),/Hearing details/);
      assert.match(await pageBody.innerText(),/Room 413/);
      assert.match(await pageBody.innerText(),/Daniel Didech/);
      assert.equal(new URL(page.url()).origin,new URL(base).origin);
      await pageBody.getByRole('link',{name:'Back to hearings',exact:true}).click();
      await detail.waitFor();
      await open({view:'committees',chamber:'House',id:3123,tab:'HearingDetails',hearing:22726});
      await pageBody.getByRole('link',{name:'HB3729 (HFA1)',exact:true}).waitFor();
      const witness=pageBody.getByRole('link',{name:'View Witness Slips',exact:true}).first();
      await witness.click();await pageBody.locator('time').waitFor();
      assert.equal(new URL(page.url()).searchParams.get('tab'),'HearingResults');
      assert.match(await pageBody.innerText(),/Proponents \(1\)/);
      assert.match(await pageBody.innerText(),/Opponents \(0\)/);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.goto(base);
      const mast=page.locator('.mast');
      assert.equal(await mast.locator('img').count(),0);
      assert.equal(await mast.locator('.wordmark').innerText(),'OGILGA');
      assert.ok(await mast.getByRole('link',{name:'OGILGA home',exact:true}).isVisible());
      assert.ok(await mast.evaluate(el=>el.scrollWidth<=el.clientWidth));
      await page.screenshot({path:'/tmp/bill-header-'+device+'.png'});
      for(const chamber of ['House','Senate']) {
        await page.goto(base);
        await page.locator('#'+chamber.toLowerCase()).getByRole('link',{name:'FOIA Information',exact:true}).click();
        await pageBody.locator('h1',{hasText:chamber+' FOIA Information'}).waitFor();
        assert.equal(new URL(page.url()).searchParams.get('view'),'foia');
        for(const heading of ['Where to send a request','How to make a FOIA request','Response times','Fees','Records the '+chamber+' keeps'])
          assert.ok(await pageBody.getByRole('heading',{name:heading,exact:true}).isVisible(),chamber+' FOIA heading '+heading);
        const email=chamber==='Senate'?'FOIArequests@senatedem.ilga.gov':'illinoishousefoia@ilga.gov';
        assert.equal(await pageBody.getByRole('link',{name:email,exact:true}).getAttribute('href'),'mailto:'+email);
        const source=pageBody.locator('[role=status] a');
        assert.equal(await source.getAttribute('href'),'https://www.ilga.gov/Documents/'+chamber.toLowerCase()+'/FOIA.pdf');
        const response=await page.request.get(await source.getAttribute('href'));
        assert.equal(response.status(),200);
        assert.equal((await response.body()).subarray(0,5).toString(),'%PDF-');
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      }
      await page.goto(base);
      await page.locator('footer').getByRole('link',{name:'About',exact:true}).click();
      await pageBody.locator('h1',{hasText:'About OGILGA'}).waitFor();
      assert.equal(new URL(page.url()).searchParams.get('view'),'about');
      assert.match(await pageBody.locator('.chamber-content').innerText(),/not an official website\. It is not run by, endorsed by, or affiliated with the Illinois General Assembly/);
      assert.match(await page.locator('footer').innerText(),/Not an official site/);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      console.log(device,'native hearing details, witness results and native FOIA and About pages passed');
      await open({view:'legislation'});
      await pageBody.locator('.range-grid a').first().waitFor();
      const ranges=pageBody.locator('.range-grid a');
      assert.ok(await ranges.count()>120);
      // The list must reach the newest saved range, not an older ready-made copy.
      const seed=await page.evaluate(()=>JSON.parse(document.getElementById('legislation-seed').textContent));
      for(const type of ['HB','SB','HR','SR']){
        const [first,last]=seed.groups.find(g=>g.type===type).ranges.at(-1);
        assert.equal(await pageBody.locator('.range-grid a[href="?view=bills&type='+type+'&first='+first+'&last='+last+'"]').count(),1,type+' newest range');
      }
      await pageBody.getByRole('link',{name:/^AM 1040001/}).click();
      await page.locator('#billRows tr').first().waitFor();
      assert.match(await page.locator('#billRows tr').first().innerText(),/AM1040/);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await page.close();
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

