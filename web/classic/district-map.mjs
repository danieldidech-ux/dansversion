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
  ['federal','Interstates and U.S. highways',false],['state','State routes',false],
  ['high','High school and unit districts',false],['elementary','Elementary and unit districts',false]];
const ROAD_LAYERS=new Set(['federal','state']),SCHOOL_LAYERS=new Set(['high','elementary']);
const layerKey='ogilga:district-map-layers:v1';
export function layerChoice(saved){
  const out={};for(const [id,,on] of LAYERS)out[id]=typeof saved?.[id]==='boolean'?saved[id]:on;
  return out;
}
// One tap picks a level of detail; Customize sets each layer by hand. Each level
// adds one kind of thing to the one before it: lines, then local government, then roads.
// [id, button name, what it adds, layers]
export const PRESETS=[['basic','Basic','County lines',['counties']],
  ['local','Local','+ Townships and towns',['counties','townships','municipalities','wards']],
  ['roads','Roads','+ Highways and state routes',['counties','townships','municipalities','wards','federal','state']],
  ['schools','Schools','County lines + school districts',['counties','high']]];
// Every address is in one high school or unit (K-12) district and in one elementary or unit district.
// Each set covers the map with no overlaps, so the Schools level shows one set at a time.
export const SCHOOL_SETS=[['high','High school districts'],['elementary','Elementary districts']];
// What a level adds, as the button says it. Chicago maps add their wards with the towns.
export function presetHint(id,hasWards=false){
  const p=PRESETS.find(x=>x[0]===id);if(!p)return '';
  return id==='local'&&hasWards?'+ Townships, towns and wards':p[2];
}
export function presetLayers(id){const p=PRESETS.find(x=>x[0]===id);const out={};for(const [l] of LAYERS)out[l]=!!p&&p[3].includes(l);return out;}
// Layers saved under the old levels (Standard, Detailed) move to the levels that now match them.
export function migrateLayers(layers){
  const on=LAYERS.filter(([l])=>l!=='wards'&&layers[l]).map(([l])=>l).join();
  if(on==='counties,townships,municipalities,federal')return presetLayers('local');
  if(on==='counties,townships,municipalities,federal,state')return presetLayers('roads');
  return layers;
}
// Which preset the layers match. Chicago wards count only on maps that have them.
export function presetOf(layers,hasWards=true){
  const same=want=>LAYERS.every(([l])=>(l==='wards'&&!hasWards)||!!layers[l]===want[l]);
  for(const [id] of PRESETS)if(same(presetLayers(id)))return id;
  // Schools with the elementary set showing is still the Schools level.
  if(same({...presetLayers('schools'),high:false,elementary:true}))return 'schools';
  return 'custom';
}
// A scale bar of a round length no wider than max pixels.
export function scaleBar(metersPerPixel,max=110){
  const mile=1609.344;
  for(const mi of [100,50,25,20,10,5,2,1,0.5,0.25,0.1]){const px=mi*mile/metersPerPixel;if(px<=max)return {px,label:(mi<1?String(mi):mi.toLocaleString('en-US'))+(mi===1?' mile':' miles')};}
  return {px:0.1*mile/metersPerPixel,label:'0.1 miles'};
}
export const people=n=>Number(n).toLocaleString('en-US');
// Shares of one table, rounded so they add up to exactly 100%: the largest remainders round up.
// A part with people that rounds to nothing reads "under 1%".
export function tableShares(pops,total=pops.reduce((a,b)=>a+b,0)){
  if(!total)return pops.map(()=>'—');
  const raw=pops.map(p=>p*100/total),whole=raw.map(Math.floor);
  let left=100-whole.reduce((a,b)=>a+b,0);
  for(const i of raw.map((r,i)=>[r-whole[i],i]).sort((a,b)=>b[0]-a[0]).map(x=>x[1])){if(left<=0)break;whole[i]++;left--;}
  const others=i=>pops.some((p,j)=>j!==i&&p>0);
  return whole.map((w,i)=>!pops[i]?'—':w===0?'under 1%':w>=100&&others(i)?'over 99%':w+'%');
}
export function percent(share){const p=share*100;return p>0&&p<1?'under 1%':p>99&&p<100?'over 99%':Math.round(p)+'%';}
// Other legislative districts' lines and labels: on unless the reader turns them off. Kept apart
// from the layers, so the choice holds at every level of detail.
const neighborKey='ogilga:district-map-neighbors:v1';
export function neighborChoice(saved){return saved!=='off';}
function savedNeighbors(){try{return neighborChoice(localStorage.getItem(neighborKey));}catch{return true;}}
function saveNeighbors(on){try{localStorage.setItem(neighborKey,on?'on':'off');}catch{}}
function savedLayers(){try{return migrateLayers(layerChoice(JSON.parse(localStorage.getItem(layerKey)||'null')));}catch{return layerChoice(null);}}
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
// Labels go at their own point. A township or school label whose point is off screen falls back
// to its 'near' point (inside the district's box), so the district's own areas keep their names.
// A label marked keep (townships, school districts) may also go to its 'alt' point or one of its
// 'spots', then try all of them a size smaller. Every one of those points lies inside the label's
// own area, so a name that moves never lands in a neighbor; a keep label sits wholly inside the
// view, and with no free place it is left off. Nothing goes under the map's buttons, inset or
// scale (avoid, in map units). Each shown item gets pos, where it is drawn, and fit, its size.
export function labelPlaces(item){
  return [item.at,item.near,item.alt,...(item.spots||[])].filter(Boolean);
}
export function placeLabels(items,view,unit,avoid=[]){
  const placed=avoid.map(r=>({...r})),shown=new Set();
  const inView=([x,y])=>x>=view.x&&x<=view.x+view.w&&y>=view.y&&y<=view.y+view.h;
  for(const item of items){
    const first=item.near&&!inView(item.at)?item.near:item.at;
    const tries=[[first,1]];
    if(item.keep){
      const places=[first,...labelPlaces(item).filter(p=>p!==first)].filter(inView);
      tries.length=0;
      for(const scale of [1,0.85])for(const p of places)tries.push([p,scale]);
    }
    for(const [at,scale] of tries){
      const fs=item.size*scale*unit,w=item.text.length*fs*0.56+fs*0.6,h=fs*1.25;
      const [x,y]=at,r={x0:x-w/2,y0:y-h/2,x1:x+w/2,y1:y+h/2};
      if(r.x1<view.x||r.x0>view.x+view.w||r.y1<view.y||r.y0>view.y+view.h)continue;
      if(item.keep&&(r.x0<view.x||r.x1>view.x+view.w||r.y0<view.y||r.y1>view.y+view.h))continue;
      if(placed.some(p=>r.x0<p.x1&&r.x1>p.x0&&r.y0<p.y1&&r.y1>p.y0))continue;
      placed.push(r);item.pos=at;item.fit=scale;shown.add(item);break;
    }
  }
  return shown;
}

function fitHome(box,aspect){
  // Fit the district's box to the frame's shape, centered.
  let [x,y,w,h]=box;
  if(w/h<aspect){const nw=h*aspect;x-=(nw-w)/2;w=nw;}else{const nh=w/aspect;y-=(nh-h)/2;h=nh;}
  return {x,y,w,h};
}

// Map files carry the same build version as this module, so a new build never shows last build's maps.
const dataUrl=name=>new URL('./district-maps/'+name+'.json'+new URL(import.meta.url).search,import.meta.url);
async function load(chamber,district){
  const key=district==null?chamber:chamber+'-'+district;
  if(!files.has(key))files.set(key,fetch(dataUrl(key)).then(r=>{if(!r.ok)throw Error('No map');return r.json();}).catch(e=>{files.delete(key);throw e;}));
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
  const ownTowns=new Set((data.municipalities||data.towns?.filter(t=>t.in)||[]).map(t=>t.name));
  for(const m of Array.isArray(data.municipal)?data.municipal:[])munis.append(Object.assign(el('path',{d:m.d,class:ownTowns.has(m.name)?'dmap-own':null}),{townName:m.name}));
  svg.append(munis);
  svg.append(el('path',{class:'dmap-township dmap-layer-townships',d:data.township_lines||''}));
  if(data.ward_lines)svg.append(el('path',{class:'dmap-ward dmap-layer-wards',d:data.ward_lines}));
  svg.append(el('path',{class:'dmap-county dmap-layer-counties',d:data.county_lines}));
  // School district lines go over the county lines: districts often follow them.
  if(data.schools?.elementary)svg.append(el('path',{class:'dmap-school-elem dmap-layer-elementary',d:data.schools.elementary.lines}));
  if(data.schools?.high)svg.append(el('path',{class:'dmap-school-high dmap-layer-high',d:data.schools.high.lines}));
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
  // A county, township, town or ward picked from the list under the map.
  const hl=el('g',{class:'dmap-highlight'});
  svg.append(hl);
  const labels=el('g',{class:'dmap-labels','aria-hidden':'true'});
  svg.append(labels);

  // Label priority: House districts (Senate maps), the district's own townships, neighbors, then other boundaries.
  // Town names are not printed on the map; they appear when the reader points at a town.
  const items=[];
  const add=(text,at,cls,size,layer)=>items.push({text,at,cls,size,layer});
  const twp=t=>items.push({text:t.name.replace(/ Township$/,' Twp.'),at:t.at,near:t.near,spots:t.spots,cls:'dmap-l-township',size:11.5,layer:'townships',keep:true});
  for(const h of data.house_labels||[])add('House '+h.n,h.at,'dmap-l-house',13);
  // The district's own townships outrank everything but House districts, so they always show.
  for(const t of data.township_labels||[])if(t.in)twp(t);
  const school=(set,t)=>items.push({text:t.name,at:t.at,near:t.near,alt:t.alt,spots:t.spots,cls:'dmap-l-school-'+set,size:11.5,layer:set,keep:true});
  // The district's own school districts, most residents first, so a small town district with many
  // people is named before a big rural one with few.
  for(const set of ['high','elementary']){
    const pop=new Map((data.schools?.[set]?.districts||[]).map(r=>[r.name,r.pop]));
    for(const t of (data.schools?.[set]?.labels||[]).filter(t=>t.in).sort((a,b)=>(pop.get(b.full)||0)-(pop.get(a.full)||0)))school(set,t);
  }
  for(const w of data.ward_labels||[])if(w.in)add(w.name,w.at,'dmap-l-ward',11.5,'wards');
  for(const n of data.neighbors)if(n.adjacent)add(short+n.n,n.at,'dmap-l-neighbor',11.5,'neighbors');
  for(const c of data.county_labels)add(c.name.replace(/ Co\.$/,' County').toUpperCase(),c.at,'dmap-l-county',11.5,'counties');
  for(const t of data.township_labels||[])if(!t.in)twp(t);
  for(const set of ['high','elementary'])for(const t of data.schools?.[set]?.labels||[])if(!t.in)school(set,t);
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
  const button=(text,label,fn)=>{const b=html('button',typeof text==='string'?text:null);if(typeof text!=='string')b.append(text);b.type='button';b.setAttribute('aria-label',label);b.title=label;b.onclick=fn;tools.append(b);return b;};
  frame.append(tools);
  const tip=html('div',null,'dmap-tip');tip.hidden=true;tip.setAttribute('role','status');
  frame.append(tip);
  const scale=html('div',null,'dmap-scale');scale.setAttribute('aria-hidden','true');
  const scaleLine=html('span'),scaleText=html('span');scale.append(scaleLine,scaleText);
  if(data.unit_m)frame.append(scale);
  const chip=html('div',null,'dmap-chip');chip.hidden=true;chip.setAttribute('role','status');
  frame.append(chip);
  let hot=null,pointerType='mouse';

  let view,home;
  const aspect=()=>Math.max(.6,frame.clientWidth/Math.max(1,frame.clientHeight));
  function paint(){
    svg.setAttribute('viewBox',[view.x,view.y,view.w,view.h].map(v=>v.toFixed(1)).join(' '));
    const unit=view.w/Math.max(1,frame.clientWidth);
    svg.style.setProperty('--u',unit);
    // The zoom buttons, the state inset and the scale bar, in map units, so no name hides under them.
    const fr=frame.getBoundingClientRect(),avoid=[];
    for(const c of frame.querySelectorAll(':scope>.dmap-tools,:scope>.dmap-inset,:scope>.dmap-scale')){
      const b=c.getBoundingClientRect();if(!b.width||!b.height||c.hidden)continue;
      const ox=(fr.width-view.w/unit)/2,oy=(fr.height-view.h/unit)/2,pad=4*unit;
      avoid.push({x0:view.x+(b.left-fr.left-ox)*unit-pad,y0:view.y+(b.top-fr.top-oy)*unit-pad,x1:view.x+(b.right-fr.left-ox)*unit+pad,y1:view.y+(b.bottom-fr.top-oy)*unit+pad});
    }
    const shown=placeLabels(items.filter(i=>!i.layer||layers[i.layer]),view,unit,avoid);
    labels.replaceChildren(...[...shown].map(i=>el('text',{x:(i.pos||i.at)[0],y:(i.pos||i.at)[1],class:i.cls,style:'font-size:'+(i.size*(i.fit||1)*unit).toFixed(2)+'px'},i.text)));
    if(data.unit_m){const bar=scaleBar(unit*data.unit_m);scaleLine.style.width=bar.px.toFixed(1)+'px';scaleText.textContent=bar.label;}
    zoomOut.disabled=view.w>=Math.max(data.extent[2],data.extent[3]*view.w/view.h)-1;zoomIn.disabled=view.w<=home.w/8+1;
    frame.classList.toggle('dmap-zoomed',view.w<home.w*0.98);
    views.set(key,{...view,aspect:aspect()});
  }
  const set=v=>{view=clampView(v,data.extent,data.box);paint();hideTip();};
  const zoom=(f,cx=view.x+view.w/2,cy=view.y+view.h/2)=>set({x:cx-(cx-view.x)*f,y:cy-(cy-view.y)*f,w:view.w*f,h:view.h*f});
  const zoomIn=button('+','Zoom in',()=>zoom(1/1.6));
  const zoomOut=button('−','Zoom out',()=>zoom(1.6));
  button('⤢','Show the whole district',()=>{clearHighlight();set(home);});
  // Full screen: the map fills the window, which matters most on a phone or iPad.
  const icon=d=>{const s=el('svg',{viewBox:'0 0 20 20',width:18,height:18,'aria-hidden':'true'});s.append(el('path',{d,fill:'none',stroke:'currentColor','stroke-width':2.2,'stroke-linecap':'round','stroke-linejoin':'round'}));return s;};
  const full=button(icon('M3 8V3h5M12 3h5v5M17 12v5h-5M8 17H3v-5'),'Full screen map',()=>frame.toggleFull?.());
  full.className='dmap-full-button';
  function clearHighlight(){hl.replaceChildren();chip.hidden=true;}
  // Outline one area from the list under the map and zoom to it.
  frame.highlight=(kind,item,text)=>{
    const list=kind==='municipality'?(data.municipal||[]):SCHOOL_LAYERS.has(kind)?(data.schools?.[kind]?.shapes||[]):(data.shapes?.[kind]||[]);
    const name=item.name;
    const shapes=list.filter(x=>String(x.name)===String(name)&&(!item.county||!x.county||x.county===item.county));
    if(!shapes.length)return false;
    hl.replaceChildren(...shapes.map(x=>el('path',{class:'dmap-hl',d:x.d})));
    const b=hl.getBBox(),pad=Math.max(b.width,b.height)*0.18+home.w*0.02;
    const a=aspect();let w=b.width+pad*2,h=b.height+pad*2;
    if(w/h<a)w=h*a;else h=w/a;
    set({x:b.x+b.width/2-w/2,y:b.y+b.height/2-h/2,w,h});
    chip.replaceChildren(html('span',text||String(name)));
    const x=html('button','×');x.type='button';x.setAttribute('aria-label','Clear the outline and show the whole district');
    x.onclick=()=>{clearHighlight();set(home);};chip.append(x);chip.hidden=false;
    return true;
  };
  function layout(){
    home=fitHome(data.box,aspect());
    const kept=views.get(key);
    // A redraw of the same page (fresh data from ILGA) keeps the reader's place.
    set(kept&&Math.abs(kept.aspect-aspect())<.01?kept:home);
  }
  layout();
  frame.repaint=paint;
  // A folded map has no size; it is laid out again when the section opens.
  new ResizeObserver(()=>{if(frame.isConnected&&frame.clientWidth)layout();}).observe(frame);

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

// Towns, townships and school districts open to everyone who represents them (place-members.mjs).
// The list and its data load the first time a reader opens one.
const PLACE_KINDS=new Set(['municipality','township','high','elementary']);
let places;
function loadPlaces(){return places||=Promise.all([import('./place-members.mjs'),load('places')]).catch(e=>{places=null;throw e;});}
let placeCount=0;
function opensMembers(button,tr,place){
  const row=html('tr',null,'dmap-who'),cell=html('td');cell.colSpan=3;row.append(cell);row.hidden=true;row.id='dmap-who-'+ ++placeCount;
  button.classList.add('dmap-opens');button.title='See who represents '+place.name;
  button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls',row.id);
  let filled=false;
  const fill=async()=>{
    cell.replaceChildren(html('p','Loading…','dmap-who-note'));
    try{const [{placeMembers},data]=await loadPlaces();cell.replaceChildren(placeMembers({...place,places:data}));filled=true;}
    catch{const again=html('button','Try again','dmap-who-map');again.type='button';again.onclick=fill;const p=html('p','The list could not load. ','dmap-who-note');p.append(again);cell.replaceChildren(p);}
  };
  button.onclick=()=>{
    if(!row.isConnected)tr.after(row);
    row.hidden=!row.hidden;button.setAttribute('aria-expanded',String(!row.hidden));
    if(!row.hidden&&!filled)void fill();
  };
}

function facts(data,frame,section){
  const box=html('div',null,'dmap-facts');
  const link=(chamber,n)=>{const m=memberFor(chamber,n);const a=html('a',n+(m?' · '+m.name:''));a.href=m?.href||'?'+new URLSearchParams({view:'members',chamber});return a;};
  const join=parts=>parts.flatMap((p,i)=>i?[', ',p]:[p]);
  const counted=typeof data.population==='number';
  // At a glance: the numbers a reader wants first.
  const stats=html('dl',null,'dmap-stats');
  const stat=(label,...value)=>{const d=html('div');const dd=html('dd');dd.append(...value);d.append(html('dt',label),dd);stats.append(d);};
  if(counted)stat('Population',people(data.population));
  stat(counted?'Land area':'Area',(counted?data.land_sq_mi:data.area_sq_mi).toLocaleString('en-US')+' sq mi');
  stat(data.counties.length===1?'County':'Counties',String(data.counties.length));
  const munis=data.municipalities||data.towns.filter(t=>t.in);
  if(data.wards?.length&&munis.length===1&&munis[0].name==='Chicago')stat(data.wards.length===1?'Chicago ward':'Chicago wards',String(data.wards.length));
  else stat(munis.length===1?'Municipality':'Municipalities',String(munis.length));
  if(data.chamber==='Senate')stat('House districts',...join(data.house_districts.map(n=>link('House',n))));
  else if(data.senate_district)stat('Senate district',link('Senate',data.senate_district));
  box.append(stats);
  // Each list is a table: tap a county or ward to outline it on the map, or a town, township or
  // school district to see everyone who represents it.
  const pick=(kind,item,text)=>{
    if(frame.highlight?.(kind,item,text)){const r=frame.getBoundingClientRect();if(r.top<0||r.bottom>innerHeight)frame.scrollIntoView({block:'center',behavior:'smooth'});}
  };
  const table=(title,one,kind,rows,{label=r=>String(r.name),note,extras=[],total=false,into=box}={})=>{
    if(!rows.length&&!extras.length)return;
    // In a table that covers the whole district, shares add up to 100% with its extra rows.
    const shown=total?tableShares([...rows,...extras].map(r=>r.pop||0),data.population):null;
    const d=html('div',null,'dmap-list');
    const sum=html('h3',null,'dmap-list-head');sum.append(html('span',title),html('span',' '+rows.length,'dmap-count'));d.append(sum);
    const t=html('table');
    const head=html('tr');for(const [i,h] of (counted?[one,'People','Share of district']:[one]).entries())head.append(html('th',h,i?'dmap-num':null));
    const thead=html('thead');thead.append(head);t.append(thead);
    const body=html('tbody');
    const limit=10;
    for(const [i,r] of rows.entries()){
      const tr=html('tr'),name=html('td');
      if(rows.length>limit+2&&i>=limit){tr.hidden=true;tr.className='dmap-extra';}
      const text=label(r);
      if(kind){const b=html('button',text,'dmap-pick');b.type='button';
        const showOnMap=()=>pick(kind,r,text+(counted&&r.pop!=null?' · '+people(r.pop)+' people in district':''));
        if(counted&&PLACE_KINDS.has(kind))opensMembers(b,tr,{kind,row:r,name:kind==='township'?r.name:text,chamber:data.chamber,district:data.district,showOnMap});
        else{b.title='Show '+text+' on the map';b.onclick=showOnMap;}
        name.append(b);}
      else name.append(text);
      // A quieter note after the name, such as a township's county.
      const sub=note?.(r);if(sub)name.append(' ',html('span','('+sub+')','dmap-sub'));
      if(r.whole&&counted){const w=html('span','all','dmap-whole');w.title='The whole '+one.toLowerCase()+' is in this district';name.append(' ',w);}
      tr.append(name);
      if(counted&&r.pop===0&&r.acres!=null)name.append(html('span',' no residents · '+people(r.acres)+' acres','dmap-empty'));
      if(counted){tr.append(html('td',r.pop!=null?people(r.pop):'—','dmap-num'),html('td',shown?shown[i]:r.pop?percent(r.pop_share):'—','dmap-num'));}
      body.append(tr);
    }
    // Rows outside any listed area (unincorporated land, Chicago, commission counties), then the total.
    for(const [j,x] of extras.entries()){
      const tr=html('tr','','dmap-uninc');
      tr.append(html('td',x.label),html('td',people(x.pop),'dmap-num'),html('td',shown?shown[rows.length+j]:percent(x.pop_share),'dmap-num'));
      body.append(tr);
    }
    if(total&&counted){
      const sum=[...rows,...extras].reduce((a,r)=>a+(r.pop||0),0);
      const tr=html('tr','','dmap-total');
      tr.append(html('td','Total'),html('td',people(sum),'dmap-num'),html('td',sum===data.population?'100%':percent(sum/data.population),'dmap-num'));
      tfoot=tr;
    }
    if(rows.length>limit+2){
      const tr=html('tr','','dmap-show'),td=html('td');td.colSpan=3;
      const b=html('button','Show all '+rows.length,'dmap-pick');b.type='button';
      b.onclick=()=>{for(const x of body.querySelectorAll('.dmap-extra'))x.hidden=false;tr.remove();};
      td.append(b);tr.append(td);body.append(tr);
    }
    t.append(body);
    if(tfoot){const f=html('tfoot');f.append(tfoot);t.append(f);tfoot=null;}
    d.append(t);into.append(d);
  };
  let tfoot=null;
  // School districts, shown while the map shows them: one table for each set, each adding up.
  if(data.schools?.high||data.schools?.elementary){
    const wrap=html('div',null,'dmap-school-tables');box.append(wrap);
    const unit=r=>r.unit?'unit, K–12':'';
    for(const [set,title,one,missing] of [['high','High school districts','High school or unit district','high'],['elementary','Elementary districts','Elementary or unit district','elementary']]){
      const s=data.schools[set];if(!s)continue;
      const other=data.schools.other?.[missing];
      const d=html('div',null,'dmap-school-set dmap-school-'+set);wrap.append(d);
      table(title,one,set,s.districts,{note:unit,extras:other&&counted?[{label:'No school district listed',...other}]:[],total:counted,into:d});
    }
  }
  table('Counties','County','county',data.counties,{label:r=>r.name+' County',total:counted});
  // Two townships with one name (Spring Bay in Peoria and Woodford) are told apart by county.
  const twps=data.townships||[],dup=n=>twps.filter(t=>t.name===n).length>1;
  const other=data.township_other||{};
  const twpExtras=counted?[other.chicago&&{label:'City of Chicago (by ward'+(data.wards?.length?', below)':')'),...other.chicago},
    other.none&&{label:'No township (commission county)',...other.none}].filter(Boolean):[];
  // In a district of more than one county, each township shows its county's name in grey.
  const manyCounties=data.counties.length>1;
  table('Townships','Township','township',twps,{label:r=>r.name.replace(/ Township$/,''),note:r=>r.county&&(manyCounties||dup(r.name))?r.county:'',extras:twpExtras,total:counted});
  if(data.wards?.length)table('Chicago wards','Ward','ward',data.wards.map(w=>({...w,name:w.ward})),{label:r=>'Ward '+r.name});
  const muniExtras=counted&&data.unincorporated?.pop?[{label:'Unincorporated areas',...data.unincorporated}]:[];
  table('Municipalities','Municipality','municipality',munis,{extras:muniExtras,total:counted});
  const p=html('p');p.append(html('strong','Bordering districts: '),...join(data.adjacent.map(n=>link(data.chamber,n))));box.append(p);
  const note=counted?' People are 2020 Census counts by block; "all" means the whole area is in the district.':'';
  box.append(html('p','District lines: '+data.source.plan+'. Map from '+data.source.data+(data.source.counts?'; people and memberships from '+data.source.counts:'')+(data.wards?.length?'. Chicago ward lines from the City of Chicago\'s 2023 ward map':'')+(data.source.schools?'. School districts from the '+data.source.schools:'')+'.'+note,'dmap-source'));
  return box;
}

// When the reader opens the section, the page shows its top: the heading, the detail buttons and
// the map. Browsers otherwise keep whatever sat below the closed section in place (scroll
// anchoring), so opening it near the end of the page left the reader at its bottom, among the
// bordering districts. When the reader closes it, the heading stays on screen.
// Where the heading should end up, given where it was when the reader tapped it: where it was, if
// that was near the top of the screen; otherwise at the top. Returns how far to scroll.
export function scrollToShow(top,viewHeight,startTop=top,margin=8){
  const target=startTop>=0&&startTop<=viewHeight*0.3?startTop:margin;
  return Math.abs(top-target)<1?0:top-target;
}
export function keepOpenedInView(fold,summary){
  let startTop=null;
  summary.addEventListener('click',()=>{startTop=summary.getBoundingClientRect().top;});
  const settle=from=>{
    const top=summary.getBoundingClientRect().top;
    if(fold.open){const dy=scrollToShow(top,innerHeight,from);if(dy)scrollBy({top:dy,behavior:'instant'});}
    else{const target=from>=0&&from<=innerHeight-summary.offsetHeight?from:innerHeight*0.3;if(Math.abs(top-target)>=1)scrollBy({top:top-target,behavior:'instant'});}
  };
  fold.addEventListener('toggle',()=>{
    if(startTop==null)return;const from=startTop;startTop=null;
    settle(from);requestAnimationFrame(()=>settle(from));
  });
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
  // The section starts folded, like Committee assignments and Sponsored legislation.
  const fold=document.createElement('details');fold.className='mp-more dmap-fold';fold.id='district-map';
  fold.open=location.hash==='#district-map';
  const summary=html('summary','District map');
  fold.append(summary);
  keepOpenedInView(fold,summary);
  const section=html('section',null,'dmap');
  section.setAttribute('aria-label',ordinal(district)+' '+(chamber==='House'?'Representative':'Legislative')+' District map');
  const frame=html('div',null,'dmap-frame');
  frame.setAttribute('aria-label','District map. Use the buttons or arrow keys to move and zoom.');
  const layers=savedLayers();
  layers.neighbors=savedNeighbors();
  let hasWards=false,hasTownships=true;
  // Detail: one tap for a level, or Customize for each layer.
  const bar=html('div',null,'dmap-bar');
  const levels=html('div',null,'dmap-levels');levels.setAttribute('role','group');levels.setAttribute('aria-label','Map detail');
  levels.append(html('span','Map detail','dmap-bar-label'));
  // Each button names its level and says what it adds to the one before.
  const levelButtons=new Map(),levelHints=new Map();
  for(const [id,label] of PRESETS){
    const b=html('button',null,'dmap-level');b.type='button';
    const hint=html('span',presetHint(id),'dmap-level-hint');
    b.append(html('span',label,'dmap-level-name'),hint);
    b.onclick=()=>{Object.assign(layers,presetLayers(id));saveLayers(layers);sync();show();};
    levelButtons.set(id,b);levelHints.set(id,hint);levels.append(b);
  }
  const customize=html('button','Customize','dmap-customize');customize.type='button';customize.setAttribute('aria-expanded','false');
  levels.append(customize);
  bar.append(levels);
  const panel=html('div',null,'dmap-custom');panel.hidden=true;panel.id='dmap-custom-'+key;customize.setAttribute('aria-controls',panel.id);
  customize.onclick=()=>{panel.hidden=!panel.hidden;customize.setAttribute('aria-expanded',String(!panel.hidden));};
  // Each toggle carries a sample of its line, so the key and the switch are one thing.
  const swatch=kind=>{const s=el('svg',{class:'dmap-swatch dmap-swatch-'+kind,viewBox:'0 0 30 14','aria-hidden':'true'});
    s.append(kind==='district'||kind==='neighbor'||kind==='municipalities'?el('rect',{x:2,y:2,width:26,height:10,rx:1}):el('line',{x1:1,y1:7,x2:29,y2:7}));return s;};
  const groups={boundaries:html('div',null,'dmap-layers'),roads:html('div',null,'dmap-layers'),schools:html('div',null,'dmap-layers')};
  for(const [g,text] of [['boundaries','Boundaries'],['roads','Roads'],['schools','School districts']]){const c=html('strong',text);c.id='dmap-'+g+'-label-'+key;groups[g].setAttribute('role','group');groups[g].setAttribute('aria-labelledby',c.id);groups[g].append(c);panel.append(groups[g]);}
  const boxes=new Map(),labelsById=new Map();
  for(const [id,label] of LAYERS){
    const input=document.createElement('input');input.type='checkbox';input.id='dmap-layer-'+id;input.checked=layers[id];
    input.onchange=()=>{layers[id]=input.checked;saveLayers(layers);sync();show();};
    const l=html('label');l.htmlFor=input.id;l.append(input,swatch(id),label);
    if(id==='wards')l.hidden=true;
    boxes.set(id,input);labelsById.set(id,l);
    (ROAD_LAYERS.has(id)?groups.roads:SCHOOL_LAYERS.has(id)?groups.schools:groups.boundaries).append(l);
  }
  // Under the Schools level: which set of school districts to show.
  const pickSet=html('div',null,'dmap-school-pick');pickSet.setAttribute('role','group');pickSet.setAttribute('aria-label','School districts to show');pickSet.hidden=true;
  const setButtons=new Map();
  for(const [id,label] of SCHOOL_SETS){
    const b=html('button',label,'dmap-set');b.type='button';
    b.onclick=()=>{layers.high=id==='high';layers.elementary=id==='elementary';saveLayers(layers);sync();show();};
    setButtons.set(id,b);pickSet.append(b);
  }
  pickSet.append(html('span','Unit (K–12) districts show in both.','dmap-set-note'));
  // At every level: show or hide the other legislative districts.
  const others=html('label',null,'dmap-others');
  const othersBox=document.createElement('input');othersBox.type='checkbox';othersBox.checked=layers.neighbors;othersBox.id='dmap-others-'+key;
  others.htmlFor=othersBox.id;
  others.append(othersBox,swatch('neighbor'),'Show other '+(chamber==='House'?'House':'Senate')+' districts');
  othersBox.onchange=()=>{layers.neighbors=othersBox.checked;saveNeighbors(layers.neighbors);saveLayers(layers);sync();show();};
  bar.append(pickSet,others,panel);
  // The key lists what the map is showing right now.
  const legend=html('div',null,'dmap-key');
  const keyNames={counties:'County lines',townships:'Township lines',municipalities:'Municipalities',wards:'Ward lines',federal:'Interstates and U.S. highways',state:'State routes',
    high:'High school and unit district lines',elementary:'Elementary and unit district lines'};
  function sync(){
    const now=presetOf(layers,hasWards);
    for(const [id,b] of levelButtons)b.setAttribute('aria-pressed',String(id===now));
    for(const [id,h] of levelHints)h.textContent=presetHint(id,hasWards);
    customize.classList.toggle('dmap-active',now==='custom');
    pickSet.hidden=now!=='schools';
    for(const [id,b] of setButtons)b.setAttribute('aria-pressed',String(!!layers[id]));
    for(const set of section.querySelectorAll('.dmap-school-set'))set.hidden=!layers[set.classList.contains('dmap-school-high')?'high':'elementary'];
    for(const [id,input] of boxes)input.checked=layers[id];
    legend.replaceChildren();
    const item=(kind,text)=>{const k=html('span');k.append(swatch(kind),text);legend.append(k);};
    item('district','This district');if(layers.neighbors)item('neighbor','Bordering districts');
    othersBox.checked=layers.neighbors;
    for(const [id] of LAYERS)if(layers[id]&&(id!=='wards'||hasWards)&&(id!=='townships'||hasTownships))item(id,keyNames[id]);
  }
  const show=()=>{
    for(const [id] of LAYERS)frame.classList.toggle('dmap-show-'+id,layers[id]);
    frame.classList.toggle('dmap-hide-neighbors',!layers.neighbors);
    if(frame.addRoads&&[...ROAD_LAYERS].some(id=>layers[id]))loadRoads(chamber,district).then(r=>frame.addRoads(r.roads)).catch(()=>{});
    if(!layers.municipalities)frame.hideTip?.();
    frame.repaint?.();
  };
  // Full screen: the section covers the window; Escape or the button brings it back.
  frame.toggleFull=()=>{
    const on=!section.classList.contains('dmap-full');
    section.classList.toggle('dmap-full',on);document.documentElement.classList.toggle('dmap-lock',on);
    frame.querySelector('.dmap-full-button')?.setAttribute('aria-label',on?'Leave full screen':'Full screen map');
    if(on)frame.focus();
  };
  section.addEventListener('keydown',e=>{if(e.key==='Escape'&&section.classList.contains('dmap-full'))frame.toggleFull();});
  sync();show();
  const hint=html('p','In the lists below, tap a town, township or school district to see everyone who represents it, or a county to see it on the map. With Municipalities on, point at or tap a town to see its name; tap a bordering district to open its member page.','dmap-hint');
  section.append(bar,frame,legend,hint);
  fold.append(section);
  body.append(fold);
  Promise.all([load(chamber,district),overview()]).then(([data,state])=>{
    if(!fold.isConnected&&!body.contains(fold))return;
    hasWards=!!data.wards?.length;hasTownships=!!data.township_lines;
    labelsById.get('wards').hidden=!hasWards;
    draw(frame,{...data,overviewState:state.illinois,overviewBox:state.box},layers);
    sync();show();
    section.append(facts(data,frame,section));
    sync();
    sections.clear();sections.set(key,fold);
  }).catch(()=>{frame.replaceChildren(html('p','The district map could not load.','dmap-error'));});
  return fold;
}
function loadRoads(chamber,district){return load(chamber,district+'-roads');}
let state;
function overview(){return state||=fetch(dataUrl('overview')).then(r=>{if(!r.ok)throw Error('No overview');return r.json();}).catch(e=>{state=null;throw e;});}
