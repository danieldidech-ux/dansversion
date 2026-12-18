const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const base=process.env.CLASSIC_ORIGIN || 'http://127.0.0.1:10009/classic/';
(async()=>{
  const browser=await chromium.launch();
  try {
    for (const [name,options] of [['desktop',{viewport:{width:1440,height:900}}],['phone',devices['Pixel 7']]]) {
      const page=await browser.newPage(options);
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.setDefaultTimeout(35000);
      const statutes=page.locator('#statutes');
      const click=name=>statutes.getByRole('link',{name}).first().click();
      await page.goto(base);
      await page.getByRole('link',{name:'Illinois Compiled Statutes',exact:true}).click();
      await statutes.locator('time').waitFor();
      assert.equal(await statutes.locator('.bar').count(),9);
      assert.ok(await statutes.locator('.statute-index a').count()>=65);
      await click(/CHAPTER\s+5\s+GENERAL PROVISIONS/i);
      await click(/Open Meetings Act/i);
      await statutes.locator('.statute-toc summary').click();
      const entry=statutes.locator('.statute-toc a').filter({hasText:/^5 ILCS 120\/2\.06\b/}).first();
      assert.match(await entry.locator('.statute-entry-title').textContent(),/\w.*[.)]$/);
      await click(/^5 ILCS 120\/2\.06\b/);
      assert.match(page.url(),/#s-/);
      const citation=await page.locator(':target').textContent();
      assert.match(citation,/5 ILCS 120\/2\.06/);
      assert.match(await statutes.locator('.statute-text').innerText(),/Source:\s*P\.A\./);
      await click(/^Illinois Compiled Statutes$/);
      await click(/CHAPTER\s+105\s+SCHOOLS/i);
      await click(/^105 ILCS 5\/\s*School Code\./i);
      await click(/^Article 1 - Short Title/i);
      await statutes.locator('.statute-text').waitFor();
      assert.match(await statutes.locator('.statute-text').innerText(),/105 ILCS 5\/1-1/);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.goBack();
      await statutes.getByRole('link',{name:/Article 1 - Short Title/i}).waitFor();
      assert.equal(new URL(page.url()).origin,new URL(base).origin);
      await page.route('**/api/statutes?*',route=>route.abort());
      await page.goto(base+'?view=statutes&part=Articles&ChapterID=13&ActID=770&Chapter=TOWNSHIPS&MajorTopic=GOVERNMENT');
      const entire=statutes.getByRole('link',{name:'View Entire Act',exact:true});await entire.waitFor({timeout:3000});
      assert.match(await entire.getAttribute('href'),/ChapAct=FullText/);
      await entire.click();await statutes.locator('.statute-text').waitFor({timeout:3000});
      assert.equal(new URL(page.url()).origin,new URL(base).origin);assert.match(await statutes.locator('.statute-text').innerText(),/60 ILCS 1\/1-1/);assert.match(await statutes.locator('.statute-text').innerText(),/60 ILCS 1\/.*205-/);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.route('**/api/public-act?*',route=>route.abort());
      for(const [label,id] of [['100-983','100-0983'],['101-81','101-0081'],['101-519','101-0519']]){
        const sourceLink=statutes.getByRole('link',{name:label,exact:true}).first();await sourceLink.waitFor();
        assert.match(await sourceLink.getAttribute('href'),new RegExp('view=publicact&number='+id));await sourceLink.click();
        await page.locator('#chamberPage .bill-document').waitFor({timeout:3000});assert.equal(await page.locator('#chamberPage h1').innerText(),'Public Act '+id);
        assert.match(await page.locator('#chamberPage .bill-document').innerText(),/Township Code|township/i);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.goBack();await statutes.locator('.statute-text').waitFor();
      }
      const linked=await page.evaluate(async()=>{const {linkPublicActSources}=await import('./statute-citations.mjs');const root=document.createElement('div');root.innerHTML='<code>(Source: P.A. 100-983, eff. 1-1-19; 101-81, eff. 7-12-19; 101-<span>519</span>, eff. 8-23-19.)</code>';const before=root.textContent;linkPublicActSources(root);linkPublicActSources(root);return {before,after:root.textContent,links:[...root.querySelectorAll('a')].map(a=>a.textContent),nested:root.querySelectorAll('a a').length};});
      assert.equal(linked.before,linked.after);assert.deepEqual(linked.links,['100-983','101-81','101-519']);assert.equal(linked.nested,0);
      await page.goBack();await statutes.getByRole('link',{name:'View Entire Act',exact:true}).waitFor({timeout:3000});
      assert.deepEqual(errors,[]);
      console.log(name,'chapter index, Open Meetings Act section and School Code article passed');
      await page.close();
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
