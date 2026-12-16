import {apiBase} from './api-url.mjs?v=78045a51d3cf';
import {mediaRooms} from './media-rooms.mjs?v=78045a51d3cf';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
export function mountMedia(root,params){
 const chamber=params.get('chamber')==='Senate'?'Senate':'House';
 root.querySelector('h1').textContent=chamber+' Live Audio/Video';document.title=chamber+' Live Audio/Video · OGILGA';
 const body=root.querySelector('.chamber-content');body.className='chamber-content media-content';body.replaceChildren();
 const tabs=el('nav');tabs.setAttribute('aria-label','Choose chamber');
 for(const name of ['House','Senate']){const a=el('a',name);a.href='?view=media&chamber='+name;if(name===chamber)a.setAttribute('aria-current','page');tabs.append(a);}
 const note=el('p','Choose a room to watch or listen on ILGA. Each feed opens in a new tab.');
 const status=el('p','Checking live availability…','media-status');status.setAttribute('role','status');
 const refresh=el('button','Refresh availability');refresh.type='button';
 const toolbar=el('div',null,'toolbar');toolbar.append(refresh);
 const list=el('div',null,'media-rooms');
 const source=el('a','Open official ILGA Audio/Video');source.href='https://www.ilga.gov/'+chamber+'/AudioVideo';source.target='_blank';source.rel='noopener';
 const footer=el('p',null,'media-source');footer.append('Broadcast source: Illinois General Assembly. ',source);
 body.append(tabs,note,toolbar,status,list,footer);
 let rooms=mediaRooms[chamber].map(r=>({...r,status:'unknown'})),busy=false,disposed=false,timer=null,controller=null,signature='';
 const items=new Map();
 function render(){
  const next=JSON.stringify(rooms);if(next===signature)return;signature=next;
  const focus=document.activeElement;
  const group=r=>r.virtual?4:/chamber/i.test(r.name)?0:/capitol/i.test(r.location)?1:/stratton/i.test(r.location)?2:3;
  const ordered=[...rooms].sort((a,b)=>(a.status==='online'?0:1)-(b.status==='online'?0:1)||group(a)-group(b));
  for(const room of ordered){
   let item=items.get(room.id);
   if(!item){
    const row=el('article',null,'media-room'),heading=el('h3'),label=el('span',null,'media-badge'),detail=el('p',null,'media-location');
    const link=el('a');link.target='_blank';link.rel='noopener';heading.append(link);
    row.append(heading,label,detail);item={row,link,label,detail};items.set(room.id,item);
   }
   item.link.textContent=room.name;
   item.link.setAttribute('aria-label',room.name+' — opens on ILGA in a new tab');
   const destination=new URL(source.href);
   if(/^\d{1,12}$/.test(room.vimeoId||''))destination.searchParams.set('video',room.vimeoId);
   else destination.hash=room.id+'-virtual-link';
   item.link.href=destination.href;
   item.label.textContent=room.status==='online'?'Live':room.status==='offline'?'Offline':'Status unavailable';
   item.label.className='media-badge '+room.status;
   item.row.classList.toggle('media-live',room.status==='online');
   item.detail.textContent=[room.audioOnly?'Audio only':room.virtual?'Virtual room':'Video',room.location].filter(Boolean).join(' · ');
   list.append(item.row);
  }
  for(const [id,item] of items)if(!rooms.some(r=>r.id===id)){item.row.remove();items.delete(id);}
  if(focus&&body.contains(focus))focus.focus({preventScroll:true});
 }
 async function update(){
  clearTimeout(timer);if(disposed||busy||document.hidden)return;
  busy=true;refresh.disabled=true;controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),10000);
  try{
   const response=await fetch(apiBase+'media?chamber='+chamber,{signal:controller.signal,cache:'no-store'});if(!response.ok)throw Error('Unavailable');
   const data=await response.json();if(disposed)return;
   if(data.chamber!==chamber||!Array.isArray(data.rooms)||!data.rooms.length)throw Error('Invalid directory');
   rooms=data.rooms;render();const online=rooms.filter(r=>r.status==='online').length;
   status.textContent=data.stale?'Live availability is temporarily unavailable. You can still try a room.':online?online+' '+(online===1?'feed is':'feeds are')+' live.':'No feeds are currently live. Choose a room to check on ILGA.';
  }catch{if(!disposed){rooms=rooms.map(r=>({...r,status:'unknown'}));render();status.textContent='Live availability is temporarily unavailable. You can still try a room or open ILGA.';}}
  finally{clearTimeout(timeout);busy=false;refresh.disabled=false;if(!disposed&&!document.hidden)timer=setTimeout(update,15000);}
 }
 refresh.onclick=update;
 const visibility=()=>{clearTimeout(timer);if(!document.hidden)void update();};
 const dispose=()=>{disposed=true;clearTimeout(timer);controller?.abort();document.removeEventListener('visibilitychange',visibility);};
 document.addEventListener('visibilitychange',visibility);window.addEventListener('pagehide',dispose,{once:true});
 // Reload after browser Back restores a page frozen with its polling stopped.
 window.addEventListener('pageshow',event=>{if(event.persisted&&disposed)location.reload();});
 render();void update();
 return dispose;
}
