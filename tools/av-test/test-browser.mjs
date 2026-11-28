import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {chromium,devices} from 'playwright';
const root=new URL('../../dist-av-test/',import.meta.url);
const results=new URL('../../av-test-results/',import.meta.url);
await mkdir(results,{recursive:true});
const fixture=new URL('fixture/',results);await mkdir(fixture,{recursive:true});
function ffmpeg(args){const p=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y',...args],{encoding:'utf8'});assert.equal(p.status,0,p.stderr||String(p.error));}
ffmpeg(['-f','lavfi','-i','testsrc2=size=320x180:rate=24','-f','lavfi','-i','sine=frequency=440:sample_rate=44100','-t','8','-c:v','libx264','-pix_fmt','yuv420p','-g','24','-c:a','aac','-movflags','+faststart',new URL('sample.mp4',fixture).pathname]);
ffmpeg(['-i',new URL('sample.mp4',fixture).pathname,'-c','copy','-hls_time','1','-hls_list_size','0','-hls_segment_filename',new URL('part%03d.ts',fixture).pathname,new URL('index.m3u8',fixture).pathname]);
const mime=p=>p.endsWith('.html')?'text/html':p.endsWith('.mjs')?'text/javascript':p.endsWith('.m3u8')?'application/vnd.apple.mpegurl':p.endsWith('.ts')?'video/mp2t':'video/mp4';
const server=createServer(async(req,res)=>{try{const name=req.url==='/'?'index.html':req.url.slice(1);if(!['index.html','player.mjs','model.mjs','hls.mjs'].includes(name)){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',mime(name));res.end(await readFile(new URL(name,root)));}catch{res.writeHead(500);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
// Branded Chrome includes the H.264/AAC codecs used in ordinary live feeds.
// Playwright's minimal Chromium shell does not provide those codecs here.
const browser=await chromium.launch({channel:'chrome'});
try{
 for(const [label,device] of [['desktop',{viewport:{width:1365,height:900}}],['phone',devices['Pixel 7']]]){
  const page=await browser.newPage(device);page.setDefaultTimeout(15000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  let mediaRequests=0;
  await page.route('https://ogilga-test.invalid/**',async route=>{
   mediaRequests++;const name=new URL(route.request().url()).pathname.slice(1);
   if(name==='embed')return route.fulfill({contentType:'text/html',body:'<!doctype html><p>Test player frame. No real broadcast.</p>'});
   if(name==='missing.m3u8')return route.fulfill({status:404,headers:{'access-control-allow-origin':'*'},body:'Missing'});
   // Interception bypasses ordinary response CORS checks. Simulate a blocked
   // response here; real ILGA cross-origin compatibility remains a live test.
   if(name==='denied.m3u8')return route.abort('blockedbyresponse');
   assert.ok(/^(sample\.mp4|index\.m3u8|part\d+\.ts)$/.test(name));
   await route.fulfill({headers:{'content-type':mime(name),'access-control-allow-origin':'*'},body:await readFile(new URL(name,fixture))});
  });
  console.log(label+': starting harness tests');
  await page.goto(base);assert.equal(mediaRequests,0);assert.equal(await page.locator('video,iframe,audio').count(),0);
  await page.locator('summary').click();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.locator('#source').fill('https://ogilga-test.invalid/index.m3u8?token=secret');
  await page.locator('#method').selectOption('hls');await page.getByRole('button',{name:'Load source',exact:true}).click();
  await page.locator('#log').filter({hasText:'manifest_parsed'}).waitFor();
  // Exercise actual decoder and HLS.js, with a generated test clip, not mocked events.
  await page.locator('video').evaluate(video=>{video.play().catch(()=>{});});
  await page.locator('#evidence').filter({hasText:'Media clock advanced'}).waitFor({timeout:20000});
  console.log(label+': HLS clock advanced');
  await page.locator('#confirmed').check();
  const downloadPromise=page.waitForEvent('download');await page.locator('#download').click();
  const download=await downloadPromise;const report=JSON.parse(await readFile(await download.path(),'utf8'));
  assert.equal(report.clockAdvanced,true);assert.equal(report.observerConfirmed,true);assert.equal(report.engine,'hls');
  assert.equal(report.origin,base);assert.equal(report.source.includes('secret'),false);
  assert.ok(report.events.some(e=>e.event==='manifest_parsed'));
  await page.screenshot({path:new URL(label+'.png',results).pathname,fullPage:true});
  await page.locator('#stop').click();assert.equal(await page.locator('video,audio,iframe').count(),0);
  const before=mediaRequests;await page.waitForTimeout(500);assert.equal(mediaRequests,before);
  // Native audio and video both work with the actual synthetic fixture.
  for(const kind of ['audio','video']){
   await page.locator('#kind').selectOption(kind);await page.locator('#method').selectOption('native');
   await page.locator('#source').fill('https://ogilga-test.invalid/sample.mp4');await page.getByRole('button',{name:'Load source',exact:true}).click();
   await page.locator(kind).evaluate(media=>{media.play().catch(()=>{});});await page.locator('#evidence').filter({hasText:'Media clock advanced'}).waitFor();
   await page.locator('#stop').click();
  }
  await page.locator('#method').selectOption('embed');await page.locator('#source').fill('https://ogilga-test.invalid/embed');
  await page.getByRole('button',{name:'Load source',exact:true}).click();
  await page.getByRole('status').filter({hasText:'playback is unverified'}).waitFor();
  assert.equal(await page.locator('#evidence').textContent(),'Not yet verified');
  assert.equal(await page.locator('iframe').getAttribute('sandbox'),'allow-scripts allow-same-origin allow-presentation');
  await page.locator('#chamber').selectOption('Senate');assert.equal(await page.locator('iframe').count(),0);assert.equal(await page.locator('#source').inputValue(),'');
  assert.match(await page.locator('#official').getAttribute('href'),/Senate\/AudioVideo$/);
  await page.locator('#room').selectOption('Capitol 212 (audio)');assert.equal(await page.locator('#kind').inputValue(),'audio');
  await page.locator('#method').selectOption('hls');await page.locator('#source').fill('https://ogilga-test.invalid/missing.m3u8');
  await page.getByRole('button',{name:'Load source',exact:true}).click();
  await page.locator('#log').filter({hasText:'hls_error'}).waitFor({timeout:20000});
  assert.equal(await page.locator('#evidence').textContent(),'Not yet verified');
  await page.locator('#stop').click();
  await page.locator('#source').fill('https://ogilga-test.invalid/denied.m3u8');await page.getByRole('button',{name:'Load source',exact:true}).click();
  await page.locator('#log').filter({hasText:'hls_error'}).waitFor({timeout:20000});
  assert.equal(await page.locator('#evidence').textContent(),'Not yet verified');
  await page.locator('#stop').click();
  await page.locator('#source').fill('http://ilga.gov/video');await page.getByRole('button',{name:'Load source',exact:true}).click();
  await page.getByRole('status').filter({hasText:'Use an HTTPS source'}).waitFor();assert.equal(await page.locator('video,audio,iframe').count(),0);
  assert.deepEqual(errors,[]);console.log(label+': real synthetic HLS/native video/audio, embed unverified, report, cleanup and failures passed');
  await page.close();
 }
}catch(error){
 for(const context of browser.contexts())for(const page of context.pages()){
  console.error(await page.locator('body').innerText().catch(()=>''));
  await page.screenshot({path:new URL('failure.png',results).pathname,fullPage:true}).catch(()=>{});
 }
 throw error;
}finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
