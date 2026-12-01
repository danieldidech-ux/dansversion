import {rooms,sourceUrl,safeSource,playbackMethod} from './model.mjs';
const $=id=>document.getElementById(id);
let generation=0,cleanup=()=>{},run=null;
function log(event,data={}){
  if(!run)return;
  run.events.push({at:new Date().toISOString(),event,...data});
  if(run.events.length>120)run.events.shift();
  $('log').textContent=run.events.map(x=>JSON.stringify(x)).join('\n');
}
function status(message){$('status').textContent=message;}
function stop(message='Stopped. Source unloaded.'){
  generation++;cleanup();cleanup=()=>{};$('player').replaceChildren();$('stop').disabled=true;$('confirmed').disabled=true;
  if(run)log('unloaded');status(message);
}
function context(){
  $('room').replaceChildren(...rooms[$('chamber').value].map(name=>new Option(name,name)));
  $('kind').value='video';
  $('official').href='https://www.ilga.gov/'+$('chamber').value+'/AudioVideo';
  $('official').textContent='Open official '+$('chamber').value+' broadcasts';
}
function reset(){stop('Selection changed. Load a source to start a new test.');$('source').value='';$('confirmed').checked=false;}
context();$('origin').textContent=location.origin;
$('chamber').addEventListener('change',()=>{reset();context();});
$('room').addEventListener('change',()=>{reset();$('kind').value=$('room').value.includes('(audio)')?'audio':'video';});
for(const id of ['source','method','kind'])$(id).addEventListener('input',()=>{if(!$('stop').disabled)stop('Settings changed. Load source again to test these settings.');});
$('stop').addEventListener('click',()=>stop());
window.addEventListener('pagehide',()=>stop());
$('confirmed').addEventListener('change',()=>{if(run){run.observerConfirmed=$('confirmed').checked;log('observer_confirmation',{confirmed:run.observerConfirmed});}});
$('form').addEventListener('submit',async event=>{
  event.preventDefault();stop();
  let url;try{url=sourceUrl($('source').value);}catch(e){status(e.message);return;}
  const current=generation;
  run={schemaVersion:1,startedAt:new Date().toISOString(),origin:location.origin,browser:navigator.userAgent,chamber:$('chamber').value,room:$('room').value,kind:$('kind').value,source:safeSource(url),requestedMethod:$('method').value,observerConfirmed:false,events:[]};
  $('confirmed').checked=false;$('confirmed').disabled=false;$('download').disabled=false;$('stop').disabled=false;$('notes').value='';
  $('evidence').textContent='Not yet verified';
  log('test_started');
  if($('method').value==='embed'){
    run.engine='embed';$('engine').textContent='Embedded official player';
    const frame=document.createElement('iframe');frame.title='Official broadcast player test';
    frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');frame.allow='fullscreen; picture-in-picture';frame.allowFullscreen=true;
    const loaded=()=>{if(current!==generation)return;log('frame_load_unverified');status('Frame loaded; playback is unverified. Check the player and confirm what you see or hear.');};
    frame.addEventListener('load',loaded);cleanup=()=>{frame.removeEventListener('load',loaded);frame.remove();};
    status('Loading embedded player. A blank or blocked frame does not prove the broadcast is offline.');
    frame.src=url;$('player').append(frame);return;
  }
  const media=document.createElement(run.kind);media.controls=true;media.preload='none';media.setAttribute('playsinline','');
  $('player').append(media);
  const method=playbackMethod($('method').value,url,!!media.canPlayType('application/vnd.apple.mpegurl'));
  run.engine=method;$('engine').textContent=method==='hls'?'HLS.js 1.7.4':'Browser-native media';
  let hls,firstTime=null,firstWall=null,progress=false;
  const controller=new AbortController();
  const on=(name,fn)=>media.addEventListener(name,fn,{signal:controller.signal});
  const timer=setTimeout(()=>{if(current===generation&&!progress){log('no_progress_after_20_seconds');status('No playback progress yet. Press Play if available; otherwise inspect diagnostics. This does not establish that the room is offline.');}},20000);
  cleanup=()=>{clearTimeout(timer);controller.abort();hls?.destroy();media.pause();media.removeAttribute('src');media.load();media.remove();};
  for(const name of ['loadedmetadata','canplay','playing','pause','waiting','stalled','ended']) on(name,()=>{
    log(name,{mediaTime:media.currentTime});
    if(name==='loadedmetadata')status('Media metadata loaded. Press Play to verify playback.');
    if(name==='playing')status('Playback started. Checking that the media clock advances…');
    if(name==='waiting'||name==='stalled')status('Buffering or interrupted. See diagnostics; this may be a network or source problem.');
    if(name==='ended')status('Media ended.');
  });
  on('seeking',()=>{firstTime=null;firstWall=null;});
  on('timeupdate',()=>{
    if(media.paused||media.seeking)return;
    if(firstTime===null){firstTime=media.currentTime;firstWall=performance.now();}
    if(!progress&&media.currentTime-firstTime>=1&&performance.now()-firstWall>=1000){
      progress=true;clearTimeout(timer);run.clockAdvanced=true;log('media_clock_advanced');
      $('evidence').textContent='Media clock advanced; confirm sound and picture below.';
      status('Playback progress observed. Confirm sound and picture below.');
    }
  });
  on('error',()=>{clearTimeout(timer);log('media_error',{code:media.error?.code});status('Media failed to load or decode. Check the source, browser support and cross-site access.');});
  status('Loading source. Press Play when controls are ready.');
  try{
    if(method==='hls'){
      const {default:Hls}=await import('./hls.mjs');if(current!==generation)return;
      if(!Hls.isSupported())throw Error('HLS.js is not supported in this browser. Try browser-native media.');
      // Loading is already gated by the explicit Load source button. Buffer here
      // so Play does not depend on an unbuffered MediaSource dispatching play.
      hls=new Hls({maxBufferLength:15,maxMaxBufferLength:30,backBufferLength:0});
      hls.on(Hls.Events.ERROR,(_,data)=>{
        if(current!==generation)return;
        log('hls_error',{type:data.type,details:data.details,fatal:data.fatal,httpStatus:data.response?.code});
        if(data.fatal){clearTimeout(timer);hls.stopLoad();status('HLS playback failed. The report records the error; cross-origin policy, source availability or format may be responsible.');}
      });
      hls.on(Hls.Events.MANIFEST_PARSED,(_,data)=>{
        log('manifest_parsed',{levels:data.levels?.length,audioTracks:data.audioTracks?.length});
        status('HLS playlist loaded. Press Play to verify playback.');
      });
      hls.loadSource(url);hls.attachMedia(media);
    }else{media.src=url;media.preload='metadata';media.load();}
  }catch(e){if(current===generation){clearTimeout(timer);log('setup_error');status(e.message);}}
});
$('download').addEventListener('click',()=>{
  if(!run)return;
  const report={...run,exportedAt:new Date().toISOString(),notes:$('notes').value,observerConfirmed:run.observerConfirmed};
  const blob=new Blob([JSON.stringify(report,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='ogilga-av-test-'+run.startedAt.replace(/[:.]/g,'-')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
