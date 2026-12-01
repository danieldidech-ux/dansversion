const assert = require('node:assert/strict');
const {chromium,devices} = require('playwright');
const base = process.env.CLASSIC_ORIGIN || 'http://127.0.0.1:10009/classic/';
async function main() {
  const browser = await chromium.launch();
  try {
    for (const [name, device] of [['phone',devices['Pixel 7']],['desktop',{viewport:{width:1440,height:900}}]]) {
      const page = await browser.newPage(device);
      const requests=[], errors=[];
      page.on('request',r=>{if(r.url().includes('/classic/api/')) requests.push(new URL(r.url()).pathname.split('/').pop());});
      page.on('pageerror',e=>errors.push(e.message));
      for (const bill of [true,false]) {
        requests.length = 0;
        await page.goto(base);
        assert.ok(await page.getByRole('link',{name:'OGILGA home',exact:true}).isVisible());
        assert.equal(await page.locator('.mast .wordmark').innerText(),'OGILGA');
        await page.locator(bill?'#legislation a':'#house a').first().click();
        if (bill) await page.getByRole('link',{name:'SB 0301–0400',exact:true}).click();
        const section=page.locator(bill?'#bills':'#members');
        const rows=section.locator('tbody tr');
        await rows.first().waitFor({timeout:65000});
        if(bill) {assert.equal(requests.filter(r=>r==='range').length,1);assert.equal(requests.filter(r=>r==='sponsors').length,0);} else assert.deepEqual(requests,['members']);
        const n=await rows.count();
        if(bill) {
          assert.equal(n,100);
          assert.equal(await rows.first().locator('a').first().innerText(),'SB0301');
          assert.equal(await rows.last().locator('a').first().innerText(),'SB0400');
          assert.equal(await rows.evaluateAll(rs=>rs.every(row=>row.querySelectorAll('td:nth-child(-n+2) a').length===2 && row.querySelectorAll('a')[0].href===row.querySelectorAll('a')[1].href)),true);
        } else {
          assert.ok(n>100);
          await section.locator('#sort').selectOption({label:'District'});
          assert.equal(await rows.first().locator('td').nth(1).innerText(),'1');
        }
        if(bill) assert.equal(await section.locator('[role=status] time').count(),0); else assert.ok(await section.locator('[role=status] time').getAttribute('datetime'));
        const chosen=bill?rows.filter({hasText:'SB0315'}):rows.filter({hasText:'Didech'});
        assert.equal(await chosen.count(),1);
        if(bill) {
          await page.waitForFunction(()=>{const row=[...document.querySelectorAll('#billRows tr')].find(r=>r.textContent.includes('SB0315'));return row?.querySelector('.bill-sponsors em')?.textContent.includes('Daniel Didech');},null,{timeout:180000});
          assert.equal(await chosen.locator('details').count(),0);
          assert.match(await chosen.locator('.bill-sponsors > div').first().innerText(),/Mary Edly-Allen/);
          assert.equal(await chosen.locator('.bill-sponsors em').innerText(),'Daniel Didech');
          const sponsor=chosen.locator('.bill-sponsors a').filter({hasText:'Daniel Didech'});
          assert.match(await sponsor.getAttribute('href'),/view=profile&chamber=House&id=\d+/);
          await sponsor.click();
          await page.locator('#chamberPage h1').filter({hasText:'Daniel Didech'}).waitFor({timeout:65000});
          await page.goBack();
          await chosen.locator('.bill-sponsors em').waitFor({timeout:65000});
          assert.doesNotMatch(await chosen.locator('.bill-sponsors').innerText(),/Senate:|House:/);
          assert.equal(await chosen.getAttribute('class'),'bill-signed');
          assert.equal(await chosen.evaluate(row=>getComputedStyle(row).backgroundColor),'rgb(247, 237, 187)');
          await page.waitForFunction(()=>![...document.querySelectorAll('#bills [role=status]')].some(c=>c.textContent==='Loading sponsors…'),null,{timeout:240000});
        } else {
          const detail=chosen.locator('details');
          await detail.locator('summary').click();
          await detail.locator('p').waitFor({timeout:65000});
          assert.equal(await detail.locator('time').count(),0);
          assert.ok(await detail.locator('p').innerText());
          assert.deepEqual(requests,['members','service']);
        }
        const target=rows.nth(74).locator('a').nth(bill?1:0);
        await target.scrollIntoViewIfNeeded();
        const href=await target.getAttribute('href'), label=await target.innerText();
        assert.match(href,bill?/view=bill&type=SB&number=/i:/view=profile&chamber=House/i);
        const top=await page.evaluate(()=>scrollY);
        assert.ok(top>0);

        await target.click();
        await page.waitForURL(new URL(href,page.url()).href);
        if (!bill) await page.locator('#chamberPage time').waitFor();
        else await page.locator('#bill .bill-content #bill-actions').waitFor({timeout:65000});
        await page.goBack();
        await page.waitForFunction(label=>document.activeElement?.textContent===label,label);
        assert.ok(Math.abs(await page.evaluate(()=>scrollY)-top)<10);
        if (!bill) assert.equal(await page.locator('#sort').inputValue(),'District');
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        assert.deepEqual(errors,[]);
        console.log(name,bill?'SB 301–400':'House directory',n,'rows; live data, disclosure, timestamp and Back passed');
      }
      await page.goto(base);
      await page.locator('#home').getByRole('link',{name:'Public Acts',exact:true}).click();
      const acts=page.locator('#acts');
      await acts.getByRole('link',{name:'104-0001–104-0100'}).click({timeout:65000});
      const firstAct=acts.locator('tbody tr').first();
      await firstAct.getByRole('link',{name:'104-0001'}).waitFor({timeout:65000});
      assert.equal(await acts.locator('tbody tr').count(),100);
      const billLink=firstAct.getByRole('link',{name:'SB0126'});
      assert.match(await billLink.getAttribute('href'),/view=bill&type=SB&number=126/);
      await firstAct.locator('.bill-sponsors a em').waitFor({timeout:90000});
      assert.match(await firstAct.locator('.bill-sponsors a').first().getAttribute('href'),/view=profile&chamber=Senate/);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await billLink.click();
      await page.locator('#bill #bill-actions').waitFor({timeout:65000});
      await page.goBack();
      await acts.getByRole('link',{name:'Next 100'}).click();
      await acts.getByRole('link',{name:'104-0101',exact:true}).waitFor({timeout:65000});
      console.log(name,'Public Acts range, native bill link, linked sponsors and next batch passed');
      await page.goto(base+'?view=bills&type=HB&first=5601');
      await page.waitForFunction(()=>!document.getElementById('type').disabled);
      assert.equal(await page.getByLabel('Number range',{exact:true}).inputValue(),'5601');
      assert.equal(await page.locator('#first option:checked').textContent(),'5601–5700');
      assert.equal(await page.locator('#rangeform input[type=number]').count(),0);
      await page.locator('#first').selectOption('5501');
      await page.locator('#rangeform button').click();
      await page.waitForURL(/first=5501&last=5600/);
      await page.locator('#rangeBar').filter({hasText:'HB 5501 through HB 5600'}).waitFor({timeout:3000});
      assert.equal(await page.locator('#rangeBar').textContent(),'HB 5501 through HB 5600');
      await page.waitForFunction(()=>!document.getElementById('type').disabled);
      await page.locator('#type').selectOption('SB');
      await page.locator('#first').selectOption('301');
      await page.locator('#rangeform button').click();
      await page.waitForURL(/type=SB&first=301&last=400/);
      await page.locator('#rangeBar').filter({hasText:'SB 0301 through SB 0400'}).waitFor({timeout:3000});
      assert.equal(await page.locator('#rangeBar').textContent(),'SB 0301 through SB 0400');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      console.log(name,'fixed range selection and changing bill type passed');
      await page.close();
    }
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});


