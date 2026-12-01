import {apiBase} from './api-url.mjs';
import {mediaRooms} from './media-rooms.mjs';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
export function mountMedia(root,params){
 const chamber=params.get('chamber')==='Senate'?'Senate':'House';
 root.querySelector('h1').textContent=chamber+' Live Audio/Video';document.title=chamber+' Live Audio/Video · OGILGA';
 const body=root.querySelector('.chamber-content');body.className='chamber-content media-content';body.replaceChildren();
 const tabs=el('nav');tabs.setAttribute('aria-label','Choose chamber');
 for(const name of ['House','Senate']){const a=el('a',name);a.href='?view=media&chamber='+name;if(name===chamber)a.setAttribute('aria-current','page');tabs.append(a);}
 const note=el('p','Choose a room to watch or listen. Broadcasts play here on OGILGA.');
 const player=el('section',null,'media-player');player.hidden=true;
 const title=el('h2'),screen=el('div',null,'media-screen'),playingNote=el('p',null,'media-playing-note');playingNote.setAttribute('role','status');
 const stop=el('button','Close player');stop.type='button';
 player.append(title,screen,playingNote,stop);
 const status=el('p','Checking live availability…','media-status');status.setAttribute('role','status');
 const refresh=el('button','Refresh availability');refresh.type='button';
 const toolbar=el('div',null,'toolbar');toolbar.append(refresh);
 const list=el('div',null,'media-rooms');
 const source=el('a','Open official ILGA Audio/Video');source.href='https://www.ilga.gov/'+chamber+'/AudioVideo';source.target='_blank';source.rel='noopener';
 const footer=el('p',null,'media-source');footer.append('Broadcast source: Illinois General Assembly. ',source);
 body.append(tabs,note,player,toolbar,status,list,footer);
 let rooms=mediaRooms[chamber].map(r=>({...r,status:'unknown'})),selected=null,busy=false,disposed=false,timer=null,controller=null,signature='';
 const items=new Map();
 function select(room,push=true){
  if(!room.vimeoId)return;
  if(selected!==room.id){
   selected=room.id;title.textContent=room.name+(room.audioOnly?' · Audio':'');
   const frame=el('iframe');frame.title=room.name+' live '+(room.audioOnly?'audio':'video');
   frame.src='https://vimeo.com/event/'+room.vimeoId+'/embed/interaction?autoplay=1';
   frame.allow='autoplay; fullscreen; picture-in-picture';frame.allowFullscreen=true;
   screen.replaceChildren(frame);player.hidden=false;
  }
  if(push){const u=new URL(location.href);u.searchParams.set('room',room.id);history.replaceState(history.state,'',u);}
  updateSelection();
 }
 function updateSelection(){
  for(const [id,item] of items)item.button?.setAttribute('aria-pressed',String(id===selected));
  const room=rooms.find(r=>r.id===selected);
  playingNote.textContent=room?.status==='offline'?'ILGA reports this room is offline. The player may show the broadcast ending or a waiting screen.':room?.status==='unknown'?'Live availability is temporarily unconfirmed. If playback fails, try the official ILGA link below.':'If playback does not start, press Play. You can also use the official ILGA link below.';
 }
 function render(){
  const next=JSON.stringify(rooms);if(next===signature){updateSelection();return;}signature=next;
  const focus=document.activeElement;
  const ordered=[...rooms].sort((a,b)=>(a.status==='online'?0:1)-(b.status==='online'?0:1)||Number(a.audioOnly)-Number(b.audioOnly)||Number(a.virtual)-Number(b.virtual));
  for(const room of ordered){
   let item=items.get(room.id);
   if(!item){
    const row=el('article',null,'media-room'),heading=el('h3'),label=el('span',null,'media-badge'),detail=el('p',null,'media-location');
    let button;
    if(room.vimeoId){button=el('button');button.type='button';button.onclick=()=>select(rooms.find(r=>r.id===room.id));heading.append(button);}
    else {const a=el('a',room.name+' — open on ILGA');a.href=source.href;a.target='_blank';a.rel='noopener';heading.append(a);}
    row.append(heading,label,detail);item={row,button,label,detail};items.set(room.id,item);
   }
   if(item.button)item.button.textContent=room.name;
   item.label.textContent=room.status==='online'?'Live':room.status==='offline'?'Offline':'Status unavailable';
   item.label.className='media-badge '+room.status;
   item.detail.textContent=[room.audioOnly?'Audio only':room.virtual?'Virtual room':'Video',room.location].filter(Boolean).join(' · ');
   list.append(item.row);
  }
  for(const [id,item] of items)if(!rooms.some(r=>r.id===id)){item.row.remove();items.delete(id);}
  if(focus&&body.contains(focus))focus.focus({preventScroll:true});
  updateSelection();
 }
 stop.onclick=()=>{selected=null;screen.replaceChildren();player.hidden=true;const u=new URL(location.href);u.searchParams.delete('room');history.replaceState(history.state,'',u);updateSelection();};
 async function update(){
  clearTimeout(timer);if(disposed||busy||document.hidden)return;
  busy=true;refresh.disabled=true;controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),10000);
  try{
   const response=await fetch(apiBase+'media?chamber='+chamber,{signal:controller.signal,cache:'no-store'});if(!response.ok)throw Error('Unavailable');
   const data=await response.json();if(disposed)return;
   if(data.chamber!==chamber||!Array.isArray(data.rooms)||!data.rooms.length)throw Error('Invalid directory');
   rooms=data.rooms;render();const online=rooms.filter(r=>r.status==='online').length;
   status.textContent=data.stale?'Live availability is temporarily unavailable. You can still try a room.':online?online+' '+(online===1?'feed is':'feeds are')+' live.':'No feeds are currently live. Select a room to open its player.';
  }catch{if(!disposed){rooms=rooms.map(r=>({...r,status:'unknown'}));render();status.textContent='Live availability is temporarily unavailable. You can still try a room or open ILGA.';}}
  finally{clearTimeout(timeout);busy=false;refresh.disabled=false;if(!disposed&&!document.hidden)timer=setTimeout(update,15000);}
 }
 refresh.onclick=update;
 const visibility=()=>{clearTimeout(timer);if(!document.hidden)void update();};
 const dispose=()=>{disposed=true;clearTimeout(timer);controller?.abort();screen.replaceChildren();document.removeEventListener('visibilitychange',visibility);};
 document.addEventListener('visibilitychange',visibility);window.addEventListener('pagehide',dispose,{once:true});
 // Reload after browser Back restores a page frozen with its polling stopped.
 window.addEventListener('pageshow',event=>{if(event.persisted&&disposed)location.reload();});
 render();const requested=rooms.find(r=>String(r.id)===params.get('room'));if(requested)select(requested,false);void update();
 return dispose;
}
