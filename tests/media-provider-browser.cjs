// Read-only provider check using the production origin with local app assets.
// Network/provider availability is reported separately from deterministic UI tests.
const {chromium}=require('playwright');
const fs=require('node:fs/promises');
const base=process.env.CLASSIC_ORIGIN||'http://127.0.0.1:10009/classic/';
(async()=>{const browser=await chromium.launch();try{
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 if(!process.env.CLASSIC_ORIGIN)await page.route('https://ogilga.onrender.com/**',async route=>{
  const url=new URL(route.request().url()),local=new URL('.'+url.pathname,base);local.search=url.search;
  const response=await page.request.get(local.href);await route.fulfill({response});
 });
 await page.goto('https://ogilga.onrender.com/?view=media&chamber=House&room=5');
 await page.locator('.media-screen iframe').waitFor();
 await page.waitForTimeout(20000);
 const observations=[];
 for(const frame of page.frames())if(/vimeo/.test(frame.url())){
  const data=await frame.evaluate(()=>({text:document.body?.innerText?.slice(0,1500),videos:[...document.querySelectorAll('video')].map(v=>({readyState:v.readyState,currentTime:v.currentTime,paused:v.paused,error:v.error?.code}))})).catch(e=>({error:e.message}));
  observations.push({origin:new URL(frame.url()).origin,...data});
 }
 console.log('PROVIDER_CHECK',JSON.stringify(observations));
 await page.screenshot({path:'/tmp/bill-media-provider.png'});
 const playing=observations.some(f=>f.videos?.some(v=>v.readyState>=2&&v.currentTime>0&&!v.error));
 console.log(playing?'PROVIDER_PLAYBACK_CONFIRMED':'PROVIDER_PLAYBACK_NOT_CONFIRMED');
}finally{await browser.close();}})().catch(e=>{console.log('PROVIDER_CHECK_UNAVAILABLE',e.message);});
