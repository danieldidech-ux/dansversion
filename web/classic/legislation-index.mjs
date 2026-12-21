import {apiBase} from './api-url.mjs';
import {currentAssembly} from './assembly-lifecycle.mjs';
const GA=String(currentAssembly());
const key='ogilga:legislation:'+GA+':v1',types=['SB','HB','SR','HR','SJR','HJR','SJRCA','HJRCA','EO','JSR','AM'];
let task,lastAttempt=0;
export function validIndex(data){
  return data?.version===1&&data.ga===GA&&(GA==='104'?data.sessionId==='114':/^\d{1,6}$/.test(data.sessionId||''))&&Number.isFinite(Date.parse(data.retrievedAt))&&Date.parse(data.retrievedAt)<Date.now()+300000&&
    Array.isArray(data.groups)&&data.groups.length===types.length&&new Set(data.groups.map(g=>g.type)).size===types.length&&data.groups.every(g=>types.includes(g.type)&&typeof g.label==='string'&&g.label.length<160&&Array.isArray(g.ranges)&&g.ranges.length<1000&&g.ranges.every(r=>Array.isArray(r)&&r.length===2&&r.every(Number.isSafeInteger)&&r[0]>0&&r[1]>=r[0]&&r[1]-r[0]<100&&r[1]<=9999999));
}
// The page carries the ranges of the assembly whose bills were last saved (104th, then the
// 105th once scripts/refresh-current-bills.mjs saves its first bills). Another assembly's
// seed is never shown under the current heading: a new assembly starts from its own copy, or empty.
const emptyIndex=()=>({version:1,ga:GA,sessionId:'',officialUrl:'https://www.ilga.gov/Legislation',retrievedAt:new Date(0).toISOString(),groups:types.map(type=>({type,label:type,ranges:[]}))});
function seedIndex(){try{const seed=JSON.parse(document.getElementById('legislation-seed').textContent);if(seed.ga===GA&&(GA==='104'||validIndex(seed)))return seed;}catch{}return emptyIndex();}
export function readIndex(){
  const seed=seedIndex();
  try{const saved=JSON.parse(localStorage.getItem(key));if(validIndex(saved)&&Date.parse(saved.retrievedAt)>Date.parse(seed.retrievedAt))return saved;}catch{}
  return seed;
}
export function legislationGroups(doc,base){
  const groups=new Map();
  for(const a of doc.querySelectorAll('a[href]')){
    let u;try{u=new URL(a.getAttribute('href'),base);}catch{continue;}
    if(u.protocol!=='https:'||!['ilga.gov','www.ilga.gov'].includes(u.hostname))continue;
    const type=u.pathname.match(/^\/Legislation\/RegularSession\/([A-Z]+)$/i)?.[1].toUpperCase();
    if(!types.includes(type))continue;
    if(!groups.has(type))groups.set(type,{label:type,ranges:new Map()});
    const g=groups.get(type),first=Number(u.searchParams.get('num1')),last=Number(u.searchParams.get('num2'));
    if(!first){g.label=a.textContent.replace(/\s+/g,' ').trim();continue;}
    if(Number.isSafeInteger(first)&&Number.isSafeInteger(last)&&last>=first&&last-first<100000&&last<=9999999)g.ranges.set(first,last);
  }
  // A new assembly may have no ranges yet for some types. Require at least the bills.
  if(!groups.has('HB')||!groups.has('SB'))throw Error('Incomplete legislation index');
  for(const type of types)if(!groups.has(type))groups.set(type,{label:type,ranges:new Map()});
  return new Map(types.map(type=>[type,groups.get(type)]));
}
export function refreshIndex(force=false){
  if(task)return task;
  const saved=readIndex();
  if(!force&&(Date.now()-Date.parse(saved.retrievedAt)<300000||Date.now()-lastAttempt<60000))return Promise.resolve(saved);
  lastAttempt=Date.now();
  task=(async()=>{
    const response=await fetch(apiBase+'chamber?view=legislation',{signal:AbortSignal.timeout(20000)});
    if(!response.ok)throw Error('Index unavailable');
    const data=await response.json(),template=document.createElement('template');template.innerHTML=data.markup;
    if(!new RegExp(GA+'th\\s+General Assembly','i').test(template.content.textContent))throw Error('Unexpected assembly');
    const sessionId=GA==='104'?'114':(data.markup.match(/\/Legislation\/RegularSession\/[A-Z]+\?[^"']*SessionId=(\d+)/i)?.[1]||'');
    const groups=[...legislationGroups(template.content,data.officialUrl)].map(([type,g])=>({type,label:g.label,ranges:[...g.ranges].flatMap(([first,last])=>Array.from({length:Math.ceil((last-first+1)/100)},(_,i)=>[first+i*100,Math.min(last,first+i*100+99)]))}));
    const next={version:1,ga:GA,sessionId,officialUrl:data.officialUrl,retrievedAt:data.retrievedAt,groups};
    if(!validIndex(next)||Date.parse(next.retrievedAt)<Date.parse(saved.retrievedAt))throw Error('Invalid index');
    try{localStorage.setItem(key,JSON.stringify(next));}catch{}
    return next;
  })().finally(()=>{task=null;});
  return task;
}
const escapeText=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const rangeText=(first,last)=>String(first).padStart(4,'0')+'–'+String(last).padStart(4,'0');
const rangeHref=(type,first,last)=>'?'+new URLSearchParams({view:'bills',type,first,last});
// The page's built-in range list, as HTML. scripts/refresh-current-bills.mjs writes it into
// index.html from the same ranges as the legislation-seed, so the two never disagree.
export function rangeGridMarkup(groups){
  return groups.filter(g=>g.ranges.length).map(g=>'<h2 class="bar">'+escapeText(g.label)+'</h2><div class="range-grid">'+
    g.ranges.map(([first,last])=>'<a href="'+escapeText(rangeHref(g.type,first,last))+'" aria-label="'+g.type+' '+rangeText(first,last)+'">'+rangeText(first,last)+'</a>').join('')+'</div>').join('');
}
// The ranges a painted list links to, in order, so a list painted from an older copy is replaced.
const paintedRanges=body=>[...body.querySelectorAll('.range-grid a')].map(a=>a.getAttribute('href'));
const dataRanges=data=>data.groups.flatMap(g=>g.ranges.map(([first,last])=>rangeHref(g.type,first,last)));
export function paintIndex(body,data){
  const fragment=document.createDocumentFragment();
  for(const g of data.groups){
    if(!g.ranges.length)continue;
    const h=document.createElement('h2');h.className='bar';h.textContent=g.label;fragment.append(h);
    const grid=document.createElement('div');grid.className='range-grid';
    for(const [first,last] of g.ranges){const a=document.createElement('a'),text=rangeText(first,last);a.textContent=text;a.href=rangeHref(g.type,first,last);a.setAttribute('aria-label',g.type+' '+text);grid.append(a);}
    fragment.append(grid);
  }
  const active=body.contains(document.activeElement)?document.activeElement.getAttribute('href'):null,top=scrollY;
  body.replaceChildren(fragment);
  if(active)[...body.querySelectorAll('a')].find(a=>a.getAttribute('href')===active)?.focus({preventScroll:true});
  window.scrollTo(0,top);
}
export function mountLegislation(root){
  const body=root.querySelector('.chamber-content'),status=root.querySelector('[role=status]');let data=readIndex();
  if(JSON.stringify(paintedRanges(body))!==JSON.stringify(dataRanges(data))||!body.querySelector('.range-grid'))paintIndex(body,data);
  status.replaceChildren(data.groups.some(g=>g.ranges.length)?'':'Loading bill ranges from ILGA…');document.title='Bills & Resolutions · OGILGA';
  body.addEventListener('click',e=>{const a=e.target.closest('a');if(a)history.replaceState({...history.state,chamberPlace:{top:scrollY,url:a.href}},'');});
  if(history.state?.chamberPlace)requestAnimationFrame(()=>{scrollTo(0,history.state.chamberPlace.top);[...body.querySelectorAll('a')].find(a=>a.href===history.state.chamberPlace.url)?.focus({preventScroll:true});});
  async function refresh(force=false){try{const next=await refreshIndex(force);if(JSON.stringify(dataRanges(next))!==JSON.stringify(paintedRanges(body))||JSON.stringify(next.groups)!==JSON.stringify(data.groups)){paintIndex(body,next);data=next;}status.replaceChildren();}catch{const retry=document.createElement('button');retry.textContent='Update ranges';retry.onclick=()=>void refresh(true);status.replaceChildren('Showing saved ranges. ',retry);}}
  void refresh();
}
