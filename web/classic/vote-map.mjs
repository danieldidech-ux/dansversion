// The vote map on a bill's Votes page: one floor vote at a time, every district marked with how the
// member who held that seat voted. It starts folded and asks for nothing until it is opened. The
// roll-call PDFs listed on the page stay the official record.
import {apiBase} from './api-url.mjs';
import {currentAssembly} from './assembly-lifecycle.mjs';
import {keepOpenedInView,mapsApply} from './district-map.mjs';

const SVG='http://www.w3.org/2000/svg';
const el=(tag,attrs={},text)=>{const e=document.createElementNS(SVG,tag);for(const [k,v] of Object.entries(attrs))if(v!=null)e.setAttribute(k,v);if(text!=null)e.textContent=text;return e;};
const html=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
// Every answer ILGA records, in the order the key lists them. Green is yea, red is nay, yellow is
// present and every kind of no vote is a grey. Each also has its own pattern or shade, so none
// depends on telling red from green.
export const ANSWERS=[['Y','Yea','yea'],['N','Nay','nay'],['P','Present','present'],['V','Not voting','not-voting'],['E','Excused','excused'],['A','Absent','absent'],['-','Vacant seat','vacant'],['?','Not matched','unknown']];
const answer=letter=>ANSWERS.find(a=>a[0]===letter)||ANSWERS.at(-1);
export const tally=votes=>Object.fromEntries(ANSWERS.map(([l])=>[l,[...votes].filter(v=>v===l).length]));
const longDate=d=>new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',year:'numeric',month:'long',day:'numeric'});
export function voteName(v){const t=tally(v.votes);return v.chamber+' · '+v.motion+' · '+longDate(v.date)+' · '+t.Y+' to '+t.N;}
// Floor roll calls that ILGA's page lists: chamber and day, from the PDF's own address. An earlier
// assembly's page links it through this site, with that address inside.
export function floorVotes(hrefs){
 const out=[];
 for(const href of hrefs){let at=href;try{at=decodeURIComponent(href);}catch{}const m=/\/votehistory\/\d+\/(house|senate)\/[^/]*_(\d{2})(\d{2})(\d{4})_[^/]*\.pdf/i.exec(at);if(m)out.push({chamber:m[1].toLowerCase()==='house'?'House':'Senate',date:m[4]+'-'+m[2]+'-'+m[3]});}
 return out;
}
export function memberHref(ga,chamber,id){
 if(!id)return null;
 return '?'+(ga===currentAssembly()?new URLSearchParams({view:'profile',chamber,id}):new URLSearchParams({view:'archive',ga,source:'/'+chamber+'/Members/Details/'+id}));
}
const VIEWS=[['state','Illinois'],['metro','Chicago area'],['city','Chicago']];

const shapes=new Map(),records=new Map();
const once=(cache,key,work)=>{if(!cache.has(key))cache.set(key,work().catch(e=>{cache.delete(key);throw e;}));return cache.get(key);};
const loadShapes=chamber=>once(shapes,chamber,async()=>{const r=await fetch(new URL('./district-maps/state-'+chamber+'.json'+new URL(import.meta.url).search,import.meta.url));if(!r.ok)throw Error('No map');return r.json();});
const loadVotes=query=>once(records,query,async()=>{const r=await fetch(apiBase+'bill-votes?'+query,{signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('Votes unavailable');const data=await r.json();if(!data.votes?.length)records.delete(query);return data;});

let ids=0;
// The fills that need a pattern, sized in screen pixels whatever the zoom.
function patterns(prefix){
 const defs=el('defs'),add=(name,size,base,...marks)=>{const p=el('pattern',{id:prefix+name,patternUnits:'userSpaceOnUse',width:size,height:size});p.append(el('rect',{width:size,height:size,class:'vmap-'+base}),...marks);defs.append(p);};
 const line=(d,cls)=>el('path',{d,class:cls});
 add('nay',7,'nay-base',line('M-1 1l2 -2M0 7l7 -7M6 8l2 -2','vmap-nay-mark'));
 add('present',7,'present-base',el('circle',{cx:3.5,cy:3.5,r:1.5,class:'vmap-present-mark'}));
 add('excused',6,'away-base',el('circle',{cx:3,cy:3,r:1,class:'vmap-away-mark'}));
 add('absent',6,'away-base',line('M0 3h6','vmap-away-line'));
 add('unknown',8,'blank',line('M0 0l8 8M8 0l-8 8','vmap-away-line'));
 return defs;
}
function swatch(cls,defs){const s=el('svg',{class:'vmap-swatch',viewBox:'0 0 26 16','aria-hidden':'true'});s.append(el('rect',{x:.75,y:.75,width:24.5,height:14.5,rx:2,class:'vmap-d vmap-'+cls,style:fill(cls,defs)}));return s;}
const patterned=new Set(['nay','present','excused','absent','unknown']);
const fill=(cls,prefix)=>patterned.has(cls)?'fill:url(#'+prefix+cls+')':null;

function draw(host,data,vote,map,ga){
 const seats=data.seatings[vote.seating],prefix='vmap'+(++ids)+'-',total=tally(vote.votes);
 const about=n=>{const [name,party,id]=seats[n-1]||[];return {n,name,party,href:memberHref(ga,vote.chamber,id),answer:answer(vote.votes[n-1])};};
 const key=html('div',null,'vmap-key');
 const shared=el('svg',{width:0,height:0,class:'vmap-defs','aria-hidden':'true'});shared.append(patterns(prefix));key.append(shared);
 for(const [letter,label,cls] of ANSWERS)if(total[letter]||letter==='Y'||letter==='N'){const item=html('span');item.append(swatch(cls,prefix),label+' ',html('strong',String(total[letter])));key.append(item);}
 const frame=html('div',null,'vmap-frame');
 const switcher=html('div',null,'vmap-views');switcher.setAttribute('role','group');switcher.setAttribute('aria-label','Part of the state');
 const panels=[],buttons=[];
 const tip=html('div',null,'vmap-tip');tip.hidden=true;tip.setAttribute('role','status');
 let picked=null;
 // The chosen district is outlined in every view, drawn last so its whole border shows.
 const mark=n=>{for(const p of panels){p.on.replaceChildren();const s=n&&p.paths[n-1];if(s)p.on.append(el('path',{d:s.getAttribute('d')}));}};
 function hide(){tip.hidden=true;picked=null;mark(null);}
 function show(n,cx,cy){
  const d=about(n),r=frame.getBoundingClientRect();mark(n);
  const who=d.name?d.href?Object.assign(html('a',d.name),{href:d.href}):html('span',d.name):null;
  tip.replaceChildren(html('strong',vote.chamber+' District '+n));
  if(who){const line=html('div');line.append(who,d.party?' ('+d.party+')':'');tip.append(line);}
  tip.append(html('div',d.answer[1]));tip.hidden=false;
  const w=tip.offsetWidth,h=tip.offsetHeight,x=cx-r.left,y=cy-r.top;
  tip.style.left=Math.max(4,Math.min(r.width-w-4,x-w/2))+'px';
  tip.style.top=(y-h-14<0?y+18:y-h-14)+'px';
 }
 for(const [id,label] of VIEWS){
  const [x,y,w,h]=map.views[id],figure=html('figure',null,'vmap-panel');figure.dataset.view=id;
  const svg=el('svg',{class:'vmap-svg',viewBox:[x,y,w,h].join(' '),role:'img','aria-label':label+': '+vote.chamber+' districts by vote, '+total.Y+' yea, '+total.N+' nay. The list below gives every vote.',preserveAspectRatio:'xMidYMid meet'});
  const defs=patterns(prefix+id+'-'),g=el('g'),labels=el('g',{class:'vmap-labels','aria-hidden':'true'});svg.append(defs,g);
  const paths=map.districts.map(d=>{const [, ,cls]=answer(vote.votes[d.n-1]);const p=el('path',{d:d.d,class:'vmap-d vmap-'+cls,style:fill(cls,prefix+id+'-')});p.district=d.n;g.append(p);return p;});
  // Where the next closer view sits.
  const inner=id==='state'?map.views.metro:id==='metro'?map.views.city:null;
  if(inner)svg.append(el('rect',{class:'vmap-inner',x:inner[0],y:inner[1],width:inner[2],height:inner[3]}));
  const on=el('g',{class:'vmap-on'});svg.append(on,labels);
  const caption=html('figcaption',label);figure.append(caption,svg);frame.append(figure);
  panels.push({svg,paths,on,labels,defs,box:[x,y,w,h]});
  const b=html('button',label);b.type='button';b.setAttribute('aria-pressed',String(id==='state'));b.onclick=()=>view(id);switcher.append(b);buttons.push([id,b]);
 }
 function view(id){hide();frame.dataset.view=id;for(const [i,b] of buttons)b.setAttribute('aria-pressed',String(i===id));paint();}
 frame.dataset.view='state';frame.append(tip);
 function paint(){
  for(const p of panels){
   const r=p.svg.getBoundingClientRect();if(!r.width||!r.height)continue;
   const [x,y,w,h]=p.box,unit=Math.max(w/r.width,h/r.height);
   p.svg.style.setProperty('--u',unit);
   for(const pattern of p.defs.children)pattern.setAttribute('patternTransform','scale('+unit.toFixed(3)+')');
   // A number is printed where it fits inside its own district and wholly inside the picture.
   const halfW=r.width*unit/2,halfH=r.height*unit/2,midX=x+w/2,midY=y+h/2;
   p.labels.replaceChildren(...map.districts.flatMap(d=>{
    const size=Math.min(14,Math.max(10.5,d.r/unit*.62)),room=size*.32*String(d.n).length+3;
    if(d.r/unit<4+3*String(d.n).length||Math.abs(d.at[0]-midX)>halfW-room*unit||Math.abs(d.at[1]-midY)>halfH-(size/2+2)*unit)return [];
    return [el('text',{x:d.at[0],y:d.at[1],style:'font-size:'+(size*unit).toFixed(1)+'px'},String(d.n))];}));
  }
 }
 frame.addEventListener('pointermove',e=>{if(e.pointerType!=='mouse'||picked)return;const n=e.target.district;if(n)show(n,e.clientX,e.clientY);else if(!tip.contains(e.target))hide();});
 frame.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&!picked)hide();});
 frame.addEventListener('click',e=>{const n=e.target.district;if(n&&n!==picked){picked=n;show(n,e.clientX,e.clientY);}else if(!tip.contains(e.target))hide();});
 const watch=new ResizeObserver(()=>{if(frame.isConnected){hide();paint();}});watch.observe(frame);

 // Everything on the map again as words, for reading, searching and printing.
 const all=html('details',null,'vmap-list');all.append(html('summary','Every member’s vote'));
 const table=html('table'),head=html('tr');for(const t of ['District','Member','Vote']){const th=html('th',t);th.scope='col';head.append(th);}
 const thead=html('thead'),body=html('tbody');thead.append(head);table.append(thead,body);
 for(let n=1;n<=vote.votes.length;n++){
  const d=about(n),row=html('tr'),name=html('td');
  if(d.name)name.append(d.href?Object.assign(html('a',d.name),{href:d.href}):d.name,d.party?' ('+d.party+')':'');else name.append('—');
  row.append(html('td',String(n)),name,html('td',d.answer[1]));body.append(row);
 }
 all.append(table);
 const open=host.querySelector('.vmap-list')?.open;if(open)all.open=true;
 host.replaceChildren(key,switcher,frame,all);paint();
}

// The section grows when the map arrives. The page stays where it was, with the heading in place.
async function inPlace(fold,work){
 const summary=fold.querySelector('summary'),before=summary.getBoundingClientRect().top;await work();
 const settle=()=>{const d=summary.getBoundingClientRect().top-before;if(fold.isConnected&&Math.abs(d)>=1)scrollBy({top:d,behavior:'instant'});};
 settle();requestAnimationFrame(settle);
}
async function fillSection(fold,section,query,ga,listed){
 const data=await loadVotes(query);
 if(!data.votes?.length){section.replaceChildren(html('p','ILGA has not published the members’ votes on this bill yet. Its roll calls are listed on this page.','vmap-note'));return false;}
 const host=html('div'),parts=[];
 const choose=async i=>{const v=data.votes[i],map=await loadShapes(v.chamber);draw(host,data,v,map,ga);};
 if(data.votes.length>1){
  const label=html('label','Floor vote ','vmap-pick'),select=html('select');
  data.votes.forEach((v,i)=>{const o=html('option',voteName(v));o.value=i;select.append(o);});
  // A phone cuts the chosen line short, so it is written out under the list there.
  const full=html('p',voteName(data.votes[0]),'vmap-full');
  select.onchange=()=>{const i=Number(select.value);full.textContent=voteName(data.votes[i]);void choose(i).catch(()=>{});};label.append(select);parts.push(label,full);
 }else parts.push(html('p',voteName(data.votes[0]),'vmap-one'));
 // Say so when the page lists a roll call that ILGA's report does not have yet.
 const missing=listed.filter(l=>!data.votes.some(v=>v.chamber===l.chamber&&Math.abs(Date.parse(v.date)-Date.parse(l.date))<=86400000));
 const note=html('p',null,'vmap-note');
 note.append('Each district shows the vote of the member who held the seat that day. Districts have about the same number of people, whatever their size on the map. Votes are from ILGA’s ',Object.assign(html('a','Member Vote Detail'),{href:'?'+new URLSearchParams({view:'reports',ga,report:'member-votes'})}),' report'+(data.issued?', issued '+data.issued.split(' ')[0]:'')+'. The roll calls listed on this page are the official record.');
 if(missing.length)note.append(' ILGA has not yet added the '+missing[0].chamber+' vote of '+longDate(missing[0].date)+' to that report.');
 await choose(0);await inPlace(fold,async()=>section.replaceChildren(...parts,host,note));
 return true;
}

const folds=new Map();
// Adds the folded map under the page's list of floor votes. A bill with no floor vote gets none.
export function voteMap(content,{ga,type,number,session=''}){
 ga=Number(ga);if(!mapsApply(ga)||!type||!number)return null;
 const links=[...content.querySelectorAll('a[href]')],listed=floorVotes(links.map(a=>a.href));if(!listed.length)return null;
 const table=links.find(a=>floorVotes([a.href]).length).closest('table'),after=table?.closest('.table-scroll')||table;if(!after)return null;
 const query=new URLSearchParams({ga,type,number:String(Number(number)),...(session?{session}:{})}).toString();
 // When the page is redrawn with fresh data, the same map moves into it, open or folded as it was.
 let fold=folds.get(query);
 if(!fold){
  fold=html('details',null,'vmap');const summary=html('summary','Vote map'),section=html('div',null,'vmap-body');fold.append(summary,section);
  let state='';
  const load=()=>{
   state='loading';section.replaceChildren(html('p','Loading…','vmap-note vmap-wait'));
   fillSection(fold,section,query,ga,listed).then(done=>{state=done?'done':'';}).catch(()=>{
    state='';const again=html('button','Try again');again.type='button';again.onclick=load;
    const p=html('p','The vote map could not load. ','vmap-note vmap-wait');p.append(again);section.replaceChildren(p);
   });
  };
  fold.addEventListener('toggle',()=>{if(fold.open&&!state)load();});
  keepOpenedInView(fold,summary);folds.clear();folds.set(query,fold);
 }
 after.after(fold);return fold;
}
