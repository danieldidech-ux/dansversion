import {savedRoster} from './member-roster.mjs';
import {currentAssembly} from './assembly-lifecycle.mjs';

// Saved district maps (scripts/district-maps.py) for the 2021 plans, in effect
// for the 103rd through 107th General Assemblies. Each file holds ready-made SVG
// paths, so a member page draws its map with no outside map service.
const PLAN_ASSEMBLIES=[103,107];
const SVG='http://www.w3.org/2000/svg';
const files=new Map(),views=new Map();
// Boundary overlays the reader can turn on and off; the choice is remembered.
export const LAYERS=[['counties','Counties',true],['townships','Townships',false],['municipalities','Municipalities',false],['wards','Chicago wards',false],
  ['federal','Interstates and U.S. highways',false],['state','State routes',false]];
const ROAD_LAYERS=new Set(['federal','state']);
const layerKey='ogilga:district-map-layers:v1';
export function layerChoice(saved){
  const out={};for(const [id,,on] of LAYERS)out[id]=typeof saved?.[id]==='boolean'?saved[id]:on;
  return out;
}
function savedLayers(){try{return layerChoice(JSON.parse(localStorage.getItem(layerKey)||'null'));}catch{return layerChoice(null);}}
function saveLayers(v){try{localStorage.setItem(layerKey,JSON.stringify(v));}catch{}}
const ordinal=n=>n+(n%100>=11&&n%100<=13?'th':({1:'st',2:'nd',3:'rd'})[n%10]||'th');
const el=(tag,attrs={},text)=>{const e=document.createElementNS(SVG,tag);for(const [k,v] of Object.entries(attrs))if(v!=null)e.setAttribute(k,v);if(text!=null)e.textContent=text;return e;};
const html=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};

export function districtFromCard(lines){
  for(const line of lines){const m=/^(\d{1,3})(?:st|nd|rd|th) District$/i.exec(line.trim());if(m)return Number(m[1]);}
  return null;
}
export function mapsApply(assembly=currentAssembly()){return assembly>=PLAN_ASSEMBLIES[0]&&assembly<=PLAN_ASSEMBLIES[1];}

// The member who represents a district, from the saved or live roster.
export function memberFor(chamber,district,roster=savedRoster(chamber)){
  const m=roster.members?.find(x=>x.district===district);
  const id=m&&/\/Members\/Details\/(\d+)$/.exec(m.url)?.[1];
  return m?{name:m.name,party:m.party,href:'?'+new URLSearchParams({view:'profile',chamber,id})}:null;
}

// Keep the view inside the saved area and between the zoom limits.
export function clampView(v,extent,home){
  // At most the whole saved area, which a wide frame shows with room at the sides.
  const minW=home[2]/8,maxW=Math.max(extent[2],extent[3]*v.w/v.h);
  const w=Math.min(maxW,Math.max(minW,v.w)),h=w*v.h/v.w;
  const x=Math.min(extent[0]+extent[2]-w,Math.max(extent[0],v.x));
  const y=Math.min(extent[1]+extent[3]-Math.min(h,extent[3]),Math.max(extent[1],v.y));
  return {x:w>=extent[2]?extent[0]+(extent[2]-w)/2:x,y:h>=extent[3]?extent[1]+(extent[3]-h)/2:y,w,h};
}

// Greedy placement: labels earlier in the list win; a label that would overlap
// one already placed, or fall outside the view, is hidden.
export function placeLabels(items,view,unit){
  const placed=[],shown=new Set();
  for(const item of items){
    const [x,y]=item.at,fs=item.size*unit,w=item.text.length*fs*0.56+fs*0.6,h=fs*1.25;
    const r={x0:x-w/2,y0:y-h/2,x1:x+w/2,y1:y+h/2};
    if(r.x1<view.x||r.x0>view.x+view.w||r.y1<view.y||r.y0>view.y+view.h)continue;
    if(placed.some(p=>r.x0<p.x1&&r.x1>p.x0&&r.y0<p.y1&&r.y1>p.y0))continue;
    placed.push(r);shown.add(item);
  }
  return shown;
}

function fitHome(box,aspect){
  // Fit the district's box to the frame's shape, centered.
  let [x,y,w,h]=box;
  if(w/h<aspect){const nw=h*aspect;x-=(nw-w)/2;w=nw;}else{const nh=w/aspect;y-=(nh-h)/2;h=nh;}
  return {x,y,w,h};
}

async function load(chamber,district){
  const key=chamber+'-'+district;
  if(!files.has(key))files.set(key,fetch(new URL('./district-maps/'+key+'.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('No map');return r.json();}).catch(e=>{files.delete(key);throw e;}));
  return files.get(key);
}

function draw(frame,data,layers){
  const key=data.chamber+'-'+data.district;
  const [ex,ey,ew,eh]=data.extent;
  const svg=el('svg',{class:'dmap-svg',role:'img','aria-label':'Map of the '+data.title+' and its surroundings',preserveAspectRatio:'xMidYMid meet'});
  svg.append(el('rect',{class:'dmap-water',x:ex,y:ey,width:ew,height:eh}));
  for(const s of data.land)svg.append(el('path',{class:s.il?'dmap-land dmap-il':'dmap-land',d:s.d}));
  // Municipal shapes stay in the map even when hidden: they name the town under the pointer.
  const munis=el('g',{class:'dmap-munis'});
  for(const m of Array.isArray(data.municipal)?data.municipal:[])munis.append(Object.assign(el('path',{d:m.d}),{townName:m.name}));
  svg.append(munis);
  svg.append(el('path',{class:'dmap-township dmap-layer-townships',d:data.township_lines||''}));
  if(data.ward_lines)svg.append(el('path',{class:'dmap-ward dmap-layer-wards',d:data.ward_lines}));
  svg.append(el('path',{class:'dmap-county dmap-layer-counties',d:data.county_lines}));
  const short=data.chamber==='House'?'HD ':'SD ';
  const neighbors=el('g',{class:'dmap-neighbors'});
  for(const n of data.neighbors){
    const member=data.chamber==='House'||data.chamber==='Senate'?memberFor(data.chamber,n.n):null;
    const label=(data.chamber==='House'?'House':'Senate')+' District '+n.n+(member?' · '+member.name+' ('+member.party+')':'');
    const a=el('a',{href:member?.href||'?'+new URLSearchParams({view:'members',chamber:data.chamber}),'aria-label':label});
    const shape=el('path',{class:'dmap-neighbor',d:n.d});shape.district={label:short+n.n,member,href:a.getAttribute('href')};
    a.append(shape);
    neighbors.append(a);
  }
  svg.append(neighbors);
  const roadGroup=el('g',{class:'dmap-roads'});
  svg.append(roadGroup);
  const own=el('path',{class:'dmap-district',d:data.district_path});
  svg.append(own);
  if(data.house_line)svg.append(el('path',{class:'dmap-house-line',d:data.house_line}));
  const labels=el('g',{class:'dmap-labels','aria-hidden':'true'});
  svg.append(labels);

  // Label priority: House districts (Senate maps), the district's own townships, neighbors, then other boundaries.
  // Town names are not printed on the map; they appear when the reader points at a town.
  const items=[];
  const add=(text,at,cls,size,layer)=>items.push({text,at,cls,size,layer});
  const twp=t=>add(t.name.replace(/ Township$/,' Twp.'),t.at,'dmap-l-township',11.5,'townships');
  for(const h of data.house_labels||[])add('House '+h.n,h.at,'dmap-l-house',13);
  // The district's own townships outrank everything but House districts, so they always show.
  for(const t of data.township_labels||[])if(t.in)twp(t);
  for(const w of data.ward_labels||[])if(w.in)add(w.name,w.at,'dmap-l-ward',11.5,'wards');
  for(const n of data.neighbors)if(n.adjacent)add(short+n.n,n.at,'dmap-l-neighbor',11.5);
  for(const c of data.county_labels)add(c.name.replace(/ Co\.$/,' County').toUpperCase(),c.at,'dmap-l-county',11.5,'counties');
  for(const t of data.township_labels||[])if(!t.in)twp(t);
  for(const w of data.ward_labels||[])if(!w.in)add(w.name,w.at,'dmap-l-ward',11,'wards');
  // Roads arrive in their own file the first time a road toggle is turned on.
  let roadsAdded=false;
  frame.addRoads=list=>{
    if(roadsAdded)return;roadsAdded=true;
    for(const r of list)roadGroup.append(el('path',{class:'dmap-road dmap-road-'+r.kind+(r.interstate?' dmap-interstate':'')+' dmap-layer-'+r.kind,d:r.d}));
    // Highway labels outrank neighbors and boundaries.
    const major=list.map(r=>({text:r.name,at:r.at,cls:'dmap-l-road dmap-l-road-'+r.kind,size:11,layer:r.kind}));
    const at=items.findIndex(i=>i.cls==='dmap-l-neighbor');
    items.splice(at>=0?at:items.length,0,...major);
    if(!layers.municipalities)frame.hideTip?.();
    frame.repaint?.();
  };

  frame.replaceChildren(svg);
  const inset=el('svg',{class:'dmap-inset',viewBox:'-4 -4 '+(data.overviewBox[2]+8)+' '+(data.overviewBox[3]+8),'aria-hidden':'true'});
  inset.append(el('path',{class:'dmap-inset-il',d:data.overviewState}),el('path',{class:'dmap-inset-district',d:data.overview}));
  frame.append(inset);

  const tools=html('div',null,'dmap-tools');
  const button=(text,label,fn)=>{const b=html('button',text);b.type='button';b.setAttribute('aria-label',label);b.title=label;b.onclick=fn;tools.append(b);return b;};
  frame.append(tools);
  const tip=html('div',null,'dmap-tip');tip.hidden=true;tip.setAttribute('role','status');
  frame.append(tip);
  let hot=null,pointerType='mouse';

  let view,home;
  const aspect=()=>Math.max(.6,frame.clientWidth/Math.max(1,frame.clientHeight));
  function paint(){
    svg.setAttribute('viewBox',[view.x,view.y,view.w,view.h].map(v=>v.toFixed(1)).join(' '));
    const unit=view.w/Math.max(1,frame.clientWidth);
    svg.style.setProperty('--u',unit);
    const shown=placeLabels(items.filter(i=>!i.layer||layers[i.layer]),view,unit);
    labels.replaceChildren(...[...shown].map(i=>el('text',{x:i.at[0],y:i.at[1],class:i.cls,style:'font-size:'+(i.size*unit).toFixed(2)+'px'},i.text)));
    zoomOut.disabled=view.w>=Math.max(data.extent[2],data.extent[3]*view.w/view.h)-1;zoomIn.disabled=view.w<=home.w/8+1;
    frame.classList.toggle('dmap-zoomed',view.w<home.w*0.98);
    views.set(key,{...view,aspect:aspect()});
  }
  const set=v=>{view=clampView(v,data.extent,data.box);paint();hideTip();};
  const zoom=(f,cx=view.x+view.w/2,cy=view.y+view.h/2)=>set({x:cx-(cx-view.x)*f,y:cy-(cy-view.y)*f,w:view.w*f,h:view.h*f});
  const zoomIn=button('+','Zoom in',()=>zoom(1/1.6));
  const zoomOut=button('−','Zoom out',()=>zoom(1.6));
  button('⤢','Show the whole district',()=>set(home));
  function layout(){
    home=fitHome(data.box,aspect());
    const kept=views.get(key);
    // A redraw of the same page (fresh data from ILGA) keeps the reader's place.
    set(kept&&Math.abs(kept.aspect-aspect())<.01?kept:home);
  }
  layout();
  frame.repaint=paint;
  new ResizeObserver(()=>{if(frame.isConnected)layout();}).observe(frame);

  // Pointer: drag to pan, two fingers or ctrl/⌘ + wheel (a trackpad pinch) to zoom,
  // double-click to zoom in. A plain wheel or one-finger swipe scrolls the page
  // until the reader zooms in, so the map never traps the page.
  const toMap=(cx,cy)=>{const r=svg.getBoundingClientRect(),s=Math.max(view.w/r.width,view.h/r.height);return [view.x+(cx-r.left-(r.width-view.w/s)/2)*s,view.y+(cy-r.top-(r.height-view.h/s)/2)*s];};
  const pts=new Map();let last=null,moved=0;
  svg.addEventListener('pointerdown',e=>{
    if(e.pointerType==='touch'&&pts.size===0&&!frame.classList.contains('dmap-zoomed'))return;
    pts.set(e.pointerId,[e.clientX,e.clientY]);svg.setPointerCapture(e.pointerId);last=null;moved=0;
  });
  svg.addEventListener('pointermove',e=>{
    if(!pts.has(e.pointerId))return;
    pts.set(e.pointerId,[e.clientX,e.clientY]);
    const list=[...pts.values()];
    const cx=list.reduce((a,p)=>a+p[0],0)/list.length,cy=list.reduce((a,p)=>a+p[1],0)/list.length;
    const spread=list.length>1?Math.hypot(list[0][0]-list[1][0],list[0][1]-list[1][1]):0;
    if(last&&last.n===list.length){
      const r=svg.getBoundingClientRect(),s=Math.max(view.w/r.width,view.h/r.height);
      moved+=Math.abs(cx-last.cx)+Math.abs(cy-last.cy);
      let v={...view,x:view.x-(cx-last.cx)*s,y:view.y-(cy-last.cy)*s};
      if(spread&&last.spread){const f=last.spread/spread,[mx,my]=toMap(cx,cy);v={x:mx-(mx-v.x)*f,y:my-(my-v.y)*f,w:v.w*f,h:v.h*f};}
      set(v);
    }
    last={cx,cy,spread,n:list.length};
  });
  const end=e=>{pts.delete(e.pointerId);last=null;};
  svg.addEventListener('pointerup',end);svg.addEventListener('pointercancel',end);
  // A drag is not a click on a neighboring district.
  svg.addEventListener('click',e=>{if(moved>6){e.preventDefault();moved=0;}},true);
  svg.addEventListener('wheel',e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();zoom(Math.exp(e.deltaY*0.01),...toMap(e.clientX,e.clientY));},{passive:false});
  svg.addEventListener('dblclick',e=>{e.preventDefault();zoom(1/1.8,...toMap(e.clientX,e.clientY));});
  // Town names show only while the Municipalities layer is on, and name the town alone.
  const townsOn=()=>frame.classList.contains('dmap-show-municipalities');
  function hideTip(){tip.hidden=true;hot?.classList.remove('dmap-hot');hot=null;}
  function townAt(cx,cy){
    if(!townsOn())return null;
    const [x,y]=toMap(cx,cy),p=new DOMPoint(x,y);
    return [...munis.children].find(m=>m.isPointInFill(p))||null;
  }
  function showTip(cx,cy){
    const town=townAt(cx,cy);
    if(!town)return hideTip();
    hot?.classList.remove('dmap-hot');hot=town;hot.classList.add('dmap-hot');
    tip.replaceChildren(html('strong',town.townName));tip.hidden=false;
    const r=frame.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
    tip.style.left=Math.min(r.width-w-6,Math.max(6,cx-r.left-w/2))+'px';
    tip.style.top=(cy-r.top-h-14<6?cy-r.top+18:cy-r.top-h-14)+'px';
  }
  frame.hideTip=hideTip;
  svg.addEventListener('pointerdown',e=>{pointerType=e.pointerType;moved=0;},true);
  svg.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'&&!e.buttons)showTip(e.clientX,e.clientY);});
  svg.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')hideTip();});
  // On a touch screen a tap on a town names it; anywhere else a tap works as a click.
  svg.addEventListener('click',e=>{if(pointerType!=='mouse'&&moved<=6&&townAt(e.clientX,e.clientY)){e.preventDefault();showTip(e.clientX,e.clientY);}});
  frame.tabIndex=0;
  frame.addEventListener('keydown',e=>{
    if(e.target!==frame)return;
    const step=.15,moves={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]};
    if(moves[e.key]){e.preventDefault();set({...view,x:view.x+moves[e.key][0]*view.w,y:view.y+moves[e.key][1]*view.h});}
    else if(e.key==='+'||e.key==='='){e.preventDefault();zoom(1/1.6);}
    else if(e.key==='-'){e.preventDefault();zoom(1.6);}
    else if(e.key==='0'){e.preventDefault();set(home);}
  });
}

function facts(data){
  const box=html('div',null,'dmap-facts');
  const row=(label,...content)=>{const p=html('p');p.append(html('strong',label+': '),...content);box.append(p);};
  const join=(parts)=>parts.flatMap((p,i)=>i?[', ',p]:[p]);
  const counties=data.counties;
  row(counties.length===1?'County':'Counties',...join(counties.map(c=>counties.length===1?c.name+' County'+(c.whole?' (entire county)':''):c.name+(c.whole?' (entire county)':' ('+Math.max(1,Math.round(c.share*100))+'% of district)'))));
  // Long lists show their first dozen, largest share first, with the rest one tap away.
  const list=(one,many,names)=>{
    if(!names.length)return;
    const content=[...join(names.slice(0,12))];
    if(names.length>12){
      const more=html('details',null,'dmap-more');more.append(html('summary','and '+(names.length-12)+' more'),html('span',', '+names.slice(12).join(', ')));
      content.push(' ',more);
    }
    row(names.length===1?one:many,...content);
  };
  list('Township','Townships',(data.townships||[]).map(t=>t.name.replace(/ Township$/,'')+(t.whole?'':' (part)')));
  if(data.wards?.length)list('Chicago ward','Chicago wards',data.wards.map(w=>String(w.ward)+(w.whole?'':' (part)')));
  list('Municipality','Municipalities',data.towns.filter(t=>t.in).map(t=>t.name+(t.part?' (part)':'')));
  const link=(chamber,n)=>{const m=memberFor(chamber,n);const a=html('a',n+(m?' · '+m.name:''));a.href=m?.href||'?'+new URLSearchParams({view:'members',chamber});return a;};
  if(data.chamber==='Senate')row('House districts',...join(data.house_districts.map(n=>link('House',n))));
  row('Bordering districts',...join(data.adjacent.map(n=>link(data.chamber,n))));
  row('Area',data.area_sq_mi.toLocaleString('en-US')+' square miles');
  box.append(html('p','District lines: '+data.source.plan+'. Map from '+data.source.data+'; county, township and municipal lines and highways from the same source'+(data.wards?.length?'. Chicago ward lines from the City of Chicago\'s 2023 ward map':'')+'.','dmap-source'));
  return box;
}

// Adds the map section to a member page. The section reserves its space at
// once, so nothing on the page moves when the map arrives.
const sections=new Map();
export function districtMap(body,chamber,district){
  if(!district||!mapsApply())return null;
  // When fresh data from ILGA redraws the page, the finished map moves into
  // the new page as it is: no blank frame, and the reader keeps their place.
  const key=chamber+'-'+district,ready=sections.get(key);
  if(ready){body.append(ready);return ready;}
  const section=html('section',null,'dmap');
  section.setAttribute('aria-labelledby','district-map-title');
  const title=html('h2',ordinal(district)+' '+(chamber==='House'?'Representative':'Legislative')+' District','bar');
  title.id='district-map-title';
  const frame=html('div',null,'dmap-frame');
  frame.setAttribute('aria-label','District map. Use the buttons or arrow keys to move and zoom.');
  const layers=savedLayers();
  const controls=html('div',null,'dmap-layers');
  controls.setAttribute('role','group');controls.setAttribute('aria-labelledby','dmap-layers-label');
  const caption=html('strong','Show boundaries:');caption.id='dmap-layers-label';controls.append(caption);
  // Each toggle carries a sample of its line, so the key and the switch are one thing.
  const swatch=kind=>{const s=el('svg',{class:'dmap-swatch dmap-swatch-'+kind,viewBox:'0 0 30 14','aria-hidden':'true'});
    s.append(kind==='district'||kind==='neighbor'||kind==='municipalities'?el('rect',{x:2,y:2,width:26,height:10,rx:1}):el('line',{x1:1,y1:7,x2:29,y2:7}));return s;};
  const show=()=>{
    for(const [id] of LAYERS)frame.classList.toggle('dmap-show-'+id,layers[id]);
    if(frame.addRoads&&[...ROAD_LAYERS].some(id=>layers[id]))loadRoads(chamber,district).then(r=>frame.addRoads(r.roads)).catch(()=>{});
    if(!layers.municipalities)frame.hideTip?.();
    frame.repaint?.();
  };
  let roadRow=null,wardToggle=null;
  for(const [id,label] of LAYERS){
    const box=document.createElement('input');box.type='checkbox';box.id='dmap-layer-'+id;box.checked=layers[id];
    box.onchange=()=>{layers[id]=box.checked;saveLayers(layers);show();};
    const l=html('label');l.htmlFor=box.id;l.append(box,swatch(id),label);
    if(id==='wards'){l.hidden=true;wardToggle=l;}
    if(ROAD_LAYERS.has(id)){
      if(!roadRow){roadRow=html('div',null,'dmap-layers');roadRow.setAttribute('role','group');roadRow.setAttribute('aria-labelledby','dmap-roads-label');
        const c=html('strong','Show roads:');c.id='dmap-roads-label';roadRow.append(c);}
      roadRow.append(l);
    }else controls.append(l);
  }
  const legend=html('div',null,'dmap-key');
  const item=(kind,text)=>{const k=html('span');k.append(swatch(kind),text);legend.append(k);};
  item('district','This district');
  item('neighbor','Bordering districts');
  show();
  const hint=html('p','With Municipalities on, point at or tap a town to see its name. Click a bordering district to open its member page.','dmap-hint');
  section.append(title,controls,roadRow,frame,legend,hint);
  body.append(section);
  Promise.all([load(chamber,district),overview()]).then(([data,state])=>{
    if(!section.isConnected&&!body.contains(section))return;
    draw(frame,{...data,overviewState:state.illinois,overviewBox:state.box},layers);
    if(wardToggle)wardToggle.hidden=!data.wards?.length;
    show();
    section.append(facts(data));
    sections.clear();sections.set(key,section);
  }).catch(()=>{frame.replaceChildren(html('p','The district map could not load.','dmap-error'));});
  return section;
}
function loadRoads(chamber,district){return load(chamber,district+'-roads');}
let state;
function overview(){return state||=fetch(new URL('./district-maps/overview.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('No overview');return r.json();}).catch(e=>{state=null;throw e;});}
