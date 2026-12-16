import {apiBase} from './api-url.mjs?v=78045a51d3cf';
export function monitorHearings(root,params){
 const chamber=params.get('chamber')==='Senate'?'Senate':'House';
 let hearings=[],stopped=false,busy=false,timer,controller;
 function badge(item){
  const a=document.createElement('a');a.className='hearing-live-badge';a.textContent='HEARING LIVE';a.title='Watch hearing on ILGA (new tab)';a.setAttribute('aria-label','Hearing live — watch on ILGA in a new tab');
  a.href='https://www.ilga.gov/'+chamber+'/AudioVideo'+(item.videoId?'?video='+item.videoId:'');a.target='_blank';a.rel='noopener';return a;
 }
 function paint(){
  root.querySelectorAll('.hearing-live-badge').forEach(n=>n.remove());
  root.querySelectorAll('.hearing-live').forEach(n=>n.classList.remove('hearing-live'));
  const id=params.get('id'),tab=params.get('tab')||'MembersList';
  const current=hearings.find(h=>h.committeeId===id&&(!['HearingDetails','HearingResults'].includes(tab)||h.hearingId===params.get('hearing')));
  if(current){const title=root.querySelector('h1');title.classList.add('hearing-live');title.append(badge(current));}
  for(const row of root.querySelectorAll('.chamber-content tr')){
   const match=[...row.querySelectorAll('a[href]')].flatMap(a=>{
    const u=new URL(a.href,location.href),p=u.searchParams;
    if(u.origin!==location.origin||p.get('view')!=='committees'||p.get('chamber')!==chamber)return [];
    return hearings.filter(h=>h.committeeId===p.get('id')&&(!p.has('hearing')||h.hearingId===p.get('hearing')));
   })[0];
   if(match){row.classList.add('hearing-live');row.cells[0]?.append(badge(match));}
  }
 }
 async function update(){
  clearTimeout(timer);if(stopped||busy||document.hidden)return;
  busy=true;controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),18000);
  try{const r=await fetch(apiBase+'live-hearings?chamber='+chamber,{signal:controller.signal,cache:'no-store'});if(!r.ok)throw Error();const data=await r.json();if(stopped)return;
   if(data.chamber!==chamber||!Array.isArray(data.hearings)||data.stale)throw Error();
   hearings=data.hearings.filter(h=>/^\d+$/.test(h.committeeId)&&/^\d+$/.test(h.hearingId)&&(h.videoId===null||/^\d{1,12}$/.test(h.videoId)));if(document.hidden)hearings=[];paint();
  }catch{if(!stopped){hearings=[];paint();}}
  finally{clearTimeout(timeout);busy=false;if(!stopped&&!document.hidden)timer=setTimeout(update,20000);}
 }
 const visibility=()=>{clearTimeout(timer);if(document.hidden){hearings=[];paint();}else void update();};
 document.addEventListener('visibilitychange',visibility);
 window.addEventListener('pagehide',()=>{stopped=true;clearTimeout(timer);controller?.abort();document.removeEventListener('visibilitychange',visibility);},{once:true});
 window.addEventListener('pageshow',e=>{if(e.persisted&&stopped)location.reload();});
 void update();return {paint};
}
