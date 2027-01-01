import {savedRoster,rememberRoster} from './member-roster.mjs';
import {readSavedPage,installSnapshotPrefetch} from './saved-pages.mjs';
import {installBillNavigation} from './bill-navigation.mjs';
import {readIndex,refreshIndex} from './legislation-index.mjs';
import {nativeBillUrl} from './bill-url.mjs';
import {memberTenure,oathOrder} from './service-time.mjs';
import {paintBill,enrichBills,cachedSponsors,sponsorsReady} from './bill-rows.mjs';
import {apiBase} from './api-url.mjs';
import {currentAssembly} from './assembly-lifecycle.mjs';
import { disclosure, timestamp } from './reader-panels.mjs';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
void readSavedPage(params);installSnapshotPrefetch();
const types = ['SB','HB','SR','HR','SJR','HJR','SJRCA','HJRCA','EO','JSR','AM'];
const type = types.includes(params.get('type')) ? params.get('type') : 'SB';
const firstOf = n => Math.floor((n-1)/100)*100+1;
const input = Number(params.get('first'));
const first = Number.isInteger(input) && input>0 && input<=9999999 ? input : 301;
const limit = Number(params.get('last'));
const last = Number.isInteger(limit) && limit>=first && limit-first<100 ? limit : first+99;
const chamber = params.get('chamber') === 'Senate' ? 'Senate' : 'House';
const chamberViews=['directory','admincode','schedules','media','foia','reports','about','journals','transcripts','publicact','assemblies','archive','legislation','committees','rules','profile'];
const view = ['bill','bills','members','statutes','acts','constitution',...chamberViews].includes(params.get('view')) ? params.get('view') : 'home';
const billView = view === 'bills';
const rangeCacheTask=billView?import('./bill-range-cache.mjs').catch(()=>null):null;
if(view==='legislation')void import('./bill-range-cache.mjs').catch(()=>{});
const filter = $(billView ? 'filterBills' : 'filterMembers');
const rows = $(billView ? 'billRows' : 'memberRows');
const message = $(billView ? 'billTime' : 'memberTime');
const place = history.state?.classicPlace;
const rangeLink = (kind,num) => '?' + new URLSearchParams({view:'bills',type:kind,first:String(firstOf(num))});
const mk = (tag,text) => Object.assign(document.createElement(tag),{textContent:text});
const digits = n=>String(n).padStart(4,'0');
async function rangeChoices() {
  const kind=$('type'), choices=$('first'), status=$('rangeStatus');
  const option=(start,end)=> {
    const out=new Option(digits(start)+'–'+digits(end),String(start));
    out.dataset.last=String(end);
    return out;
  };
  choices.replaceChildren(option(first,last));
  function apply(data) {
    function update() {
      const selected=choices.value, options=[];
      for(const [start,end] of data.groups.find(g=>g.type===kind.value)?.ranges||[])options.push(option(start,end));
      if(kind.value===type&&!options.some(o=>o.value===String(first)))options.push(option(first,last));
      options.sort((a,b)=>Number(a.value)-Number(b.value));choices.replaceChildren(...options);
      if(options.some(o=>o.value===selected))choices.value=selected;
      choices.disabled=!options.length;$('rangeform').querySelector('button').disabled=!options.length;
    }
    kind.onchange=update;kind.disabled=false;update();status.replaceChildren();
  }
  apply(readIndex());
  try{apply(await refreshIndex());}catch{/* Keep the usable saved directory. */}
}

async function api(route, query) {
  const url=apiBase+route+'?'+new URLSearchParams(query);
  // Bound every attempt. A sleeping feed must never leave a request open indefinitely.
  let response=await fetch(url,{signal:AbortSignal.timeout(25000)});
  if ([502,503,504].includes(response.status)) {
    await new Promise(resolve=>setTimeout(resolve,600));
    response=await fetch(url,{signal:AbortSignal.timeout(25000)});
  }
  if (!response.ok) throw new Error('Official data unavailable');
  return response.json();
}
for (const name of ['home','bill','bills','members','statutes','acts','constitution']) $(name).hidden = name !== view;
$('chamberPage').hidden=!chamberViews.includes(view);
$('numberform').onsubmit = async event => {
  event.preventDefault();
  const match = $('number').value.trim().toUpperCase().match(/^([A-Z]+)\s*0*(\d{1,7})$/);
  if (!match || !types.includes(match[1]) || !Number(match[2])) {
    $('hint').textContent = 'Enter a bill or resolution number, such as SB 1999.';
    return;
  }
  const [,kind,num] = match;
  $('hint').textContent = 'Checking the official index…';
  try {
    const index = await api('range',{type:kind,number:num});
    const bill = index.bills.find(b=>Number(b.number.slice(kind.length))===Number(num));
    if (bill) location.assign(nativeBillUrl(bill.url));
    else $('hint').textContent = 'This number is not listed in the official index.';
  } catch { $('hint').textContent = 'ILGA is unavailable. Try again.'; }
};
let entries = [], former = view==='members' ? savedRoster(chamber).former||[] : [];
let monthsByUrl={}, houseMonthsByUrl={}, approximate={}, tenureReady=false, sortVersion=0;
const byTenure=()=>!billView && $('sort').value==='Tenure';
function duration(months) {
  if (!Number.isInteger(months)) return 'Unavailable';
  const years=Math.floor(months/12), rest=months%12;
  return [years && years+' yr',rest && rest+' mo'].filter(Boolean).join(' ') || '<1 mo';
}
let snapshotTask, liveTenure, liveRoster=false;
const tenureNote=chamber==='Senate'?'Longest Senate service first. House service breaks ties, then last name. ≈ marks service reported only by year.':'Longest service first. Ties use known swearing-in order, then last name. ≈ marks service reported only by year.';
function showTenure(data) {
  const members=liveRoster && data.snapshot ? entries : data.members;
  const changed=!tenureReady || JSON.stringify([entries,former,monthsByUrl,houseMonthsByUrl,approximate])!==JSON.stringify([members,data.former||former,data.months,data.houseMonths||{},data.approximate]);
  entries=members;
  if (data.former) former=data.former;
  monthsByUrl=data.months;
  houseMonthsByUrl=data.houseMonths||{};
  approximate=data.approximate;
  tenureReady=true;
  message.replaceChildren(timestamp(data));
  $('tenureStatus').textContent=tenureNote;
  if (changed) {fill();restorePlace();}
}
async function bundledTenure() {
  const response=await fetch('./service-'+chamber+'.json');
  if (!response.ok) throw Error('Snapshot unavailable');
  const {members,retrievedAt}=await response.json();
  const months={},houseMonths={},approximate={};
  for (const {url,periods} of members) {
    const value=memberTenure(periods,chamber);
    months[url]=value.months;
    houseMonths[url]=value.houseMonths;
    approximate[url]=value.approximate;
  }
  return {members:members.map(({periods,...member})=>member),months,houseMonths,approximate,retrievedAt,snapshot:true,stale:true};
}
async function applySort() {
  const version=++sortVersion;
  if (!byTenure()) {
    $('tenureStatus').textContent='';
    if (entries.length) fill(); else await load();
    return;
  }
  if (tenureReady) fill(); else $('tenureStatus').textContent='Loading service dates…';
  if (!tenureReady) {
    // The bundled service snapshot lists the 104th's members only.
    snapshotTask ||= currentAssembly()===104?bundledTenure().catch(()=>null):Promise.resolve(null);
    const snapshot=await snapshotTask;
    if (version!==sortVersion) return;
    if (snapshot) showTenure(snapshot);
  }
  try {
    do {
      liveTenure ||= api('tenure',{chamber}).catch(error=>{liveTenure=null;throw error;});
      const data=await liveTenure;
      if (version!==sortVersion) return;
      liveRoster=true;
      showTenure(data);
      if (data.done) return;
      liveTenure=null;
      await new Promise(resolve=>setTimeout(resolve,1000));
    } while (version===sortVersion);
  } catch {
    if (version!==sortVersion) return;
    const retry=mk('button','Retry');retry.onclick=applySort;
    $('tenureStatus').replaceChildren(tenureReady?'Showing saved service dates. ':'Could not load service dates. ',retry);
  }
}
function rowLink(text,url,key) {
  const a = mk('a',text);
  a.href = url;
  a.dataset.place = key;
  return a;
}
function fill() {
  const query = filter.value.toLowerCase().replace(/\s+/g,'');
  const ranked=byTenure() && tenureReady;
  const ordered=[...entries];
  if (!billView && $('sort').value==='District') ordered.sort((a,b)=>a.district-b.district);
  if (ranked) ordered.sort((a,b)=>(monthsByUrl[b.url]??-1)-(monthsByUrl[a.url]??-1) || (chamber==='Senate'?(houseMonthsByUrl[b.url]??0)-(houseMonthsByUrl[a.url]??0):oathOrder(a)-oathOrder(b)));
  if (!billView) {
    const header=$('memberColumn').parentElement;
    const rankHeader=header.querySelector('.rank-cell');
    if (ranked && !rankHeader) {
      const th=mk('th','Rank');th.className='rank-cell';th.scope='col';header.prepend(th);
    } else if (!ranked) rankHeader?.remove();
    rows.closest('table').classList.toggle('ranked',ranked);
  }
  const fragment = document.createDocumentFragment();
  const matches=text=>text.toLowerCase().replace(/\s+/g,'').includes(query);
  for (const [index,item] of ordered.entries()) {
    if (!matches(billView ? item.number+item.title : memberText(item))) continue;
    const row = document.createElement('tr');
    if (ranked) {
      const cell=row.insertCell();
      cell.className='rank-cell';
      cell.textContent=monthsByUrl[item.url]!=null ? String(index+1) : '—';
    }
    if (billView) {
      row.insertCell().append(rowLink(item.number,nativeBillUrl(item.url),item.number));
      row.insertCell().append(rowLink(item.title||'Official bill record',nativeBillUrl(item.url),item.number+'-title'));
      row.dataset.bill=item.number;
      row.insertCell().className='bill-sponsors';
      paintBill(row,item);

    } else {
      const service=memberCells(row,item);
      if (byTenure() && tenureReady) { const label=mk('span',(approximate[item.url]?'≈ ':'')+duration(monthsByUrl[item.url])); label.className='tenure-value'; service.prepend(label); }
    }
    fragment.append(row);
  }
  rows.replaceChildren(fragment);
  const formerShown=billView ? 0 : fillFormer(matches);
  $(billView?'billEmpty':'memberEmpty').hidden = rows.rows.length+formerShown>0;
}
const memberText=item=>item.name+' '+item.district+' '+item.party;
function memberCells(row,item) {
  const id = new URL(item.url).pathname.split('/').filter(Boolean).at(-1);
  row.insertCell().append(rowLink(item.name,'?'+new URLSearchParams({view:'profile',chamber,id}),'member-'+id));
  row.insertCell().textContent = item.district;
  row.insertCell().textContent = item.party;
  const service=row.insertCell();
  service.append(disclosure('Service history',()=>api('service',{chamber,id}),data=>data.periods.join(' · '),{showTimestamp:false}));
  return service;
}
// Members who left during this assembly, listed below the roster as ILGA does. They are
// not ranked by tenure, and the section is absent while an assembly has none.
function fillFormer(matches) {
  const list=former.filter(item=>matches(memberText(item)));
  if ($('sort').value==='District') list.sort((a,b)=>a.district-b.district);
  $('formerRows').replaceChildren(...list.map(item=>{const row=mk('tr');memberCells(row,item);return row;}));
  $('formerMembers').hidden=!list.length;
  return list.length;
}
let restored=false;
function restorePlace() {
  if (!place || restored || !rows.rows.length) return;
  restored=true;
  requestAnimationFrame(()=>{
    window.scrollTo(0,place.top);
    rows.closest('section').querySelector('[data-place="'+CSS.escape(place.key)+'"]')?.focus({preventScroll:true});
  });
}
async function loadBillRange() {
  message.replaceChildren();
  const [cache]=await Promise.all([rangeCacheTask,sponsorsReady()]);
  const saved=cache?.savedRange(type,first,last);
  if(saved){entries=cachedSponsors(saved.bills);fill();restorePlace();void enrichBills(entries,rows,message);}
  // The final, unfinished range is the one that grows. Say that newer bills may exist
  // until ILGA answers, instead of presenting the saved list as complete.
  const open=saved&&saved.bills.length<last-first+1;
  if(open){const when=new Date(saved.retrievedAt).toLocaleDateString('en-US',{timeZone:'America/Chicago',month:'short',day:'numeric'});
    message.replaceChildren('Saved list from '+when+'. Checking ILGA for bills filed since then…');}
  try{
    const fresh=await api('range',{type,number:first,first,last});
    cache?.rememberRange(type,first,last,fresh);
    const shape=list=>JSON.stringify(list.map(({number,title,url})=>[number,title,url]));
    if(!saved||shape(entries)!==shape(fresh.bills)){
      const previous=new Map(entries.map(b=>[b.number,b]));
      const top=scrollY,focused=rows.contains(document.activeElement)?document.activeElement?.dataset.place:null;
      entries=cachedSponsors(fresh.bills.map(b=>b.summary?b:{...b,summary:previous.get(b.number)?.summary,sponsorRetrievedAt:previous.get(b.number)?.sponsorRetrievedAt,stale:true}));
      fill();restorePlace();
      if(saved&&!rows.closest('section').hidden){scrollTo(0,top);if(focused)rows.querySelector('[data-place="'+CSS.escape(focused)+'"]')?.focus({preventScroll:true});}
      void enrichBills(entries,rows,message);
    }
    message.replaceChildren();
  }catch{
    const retry=mk('button','Retry');retry.onclick=loadBillRange;
    message.replaceChildren(saved?'Showing saved bills. ':'Could not load the official list. ',retry);
  }
}
async function load() {
  if(billView)return loadBillRange();
  if(byTenure())return applySort();
  const saved=savedRoster(chamber);
  entries=saved.members;former=saved.former||[];
  message.replaceChildren(saved.retrievedAt?timestamp(saved):'Loading members from ILGA…');
  fill();restorePlace();
  try {
    const fresh=rememberRoster(chamber,await api('members',{chamber}));
    liveRoster=true;
    const shape=(...lists)=>JSON.stringify(lists.map(list=>list.map(({url,name,district,party})=>[url,name,district,party])));
    if(shape(entries,former)!==shape(fresh.members,fresh.former||[])){
      const section=$('members'),allRows=()=>[...rows.rows,...$('formerRows').rows];
      const top=scrollY,focused=section.contains(document.activeElement)?document.activeElement?.dataset.place:null;
      const details=new Map(allRows().map(row=>[row.querySelector('a[data-place]')?.dataset.place,row.querySelector('details')]));
      entries=fresh.members;former=fresh.former||[];fill();
      for(const row of allRows()){const old=details.get(row.querySelector('a[data-place]')?.dataset.place);if(old?.open)row.querySelector('details')?.replaceWith(old);}
      scrollTo(0,top);if(focused)section.querySelector('[data-place="'+CSS.escape(focused)+'"]')?.focus({preventScroll:true});
    }
    message.replaceChildren(timestamp(fresh));
  } catch {
    // Keep the complete saved roster visible and usable during an outage.
  }
}

if(['directory','schedules','admincode'].includes(view)){
  const {mountDirectory}=await import('./directory.mjs');
  await mountDirectory($('chamberPage'),params);
} else if(view==='media'){
  const {mountMedia}=await import('./media.mjs');mountMedia($('chamberPage'),params);
} else if(view==='foia'){
  const {mountFoia}=await import('./foia.mjs');mountFoia($('chamberPage'),params);
} else if(view==='reports'){
  const {mountReports}=await import('./reports.mjs');await mountReports($('chamberPage'),params);
} else if(view==='about'){
  const {mountAbout}=await import('./about.mjs');mountAbout($('chamberPage'));
} else if(view==='assemblies'||view==='archive'){
  const {mountArchives}=await import('./archives.mjs');await mountArchives($('chamberPage'),params);
} else if (view==='bill') {
  const {mountBill}=await import('./bill.mjs');
  await mountBill($('bill'),params);
} else if (view==='publicact') {
  const {mountPublicAct}=await import('./public-act.mjs');await mountPublicAct($('chamberPage'),params);
} else if (['journals','transcripts'].includes(view)) {
  const {mountRecords}=await import('./records.mjs');await mountRecords($('chamberPage'),params);
} else if (chamberViews.includes(view)) {
  const {mountChamber}=await import('./chambers.mjs');
  await mountChamber($('chamberPage'),params);
} else if (view === 'acts') {
  const {mountActs}=await import('./public-acts.mjs');
  await mountActs($('acts'),params);
} else if (view === 'constitution') {
  const {mountConstitution}=await import('./constitution.mjs');
  await mountConstitution($('constitution'),params);
} else if (view === 'statutes') {
  const {mountStatutes}=await import('./statutes.mjs');
  await mountStatutes($('statutes'),params);
} else if (view !== 'home') {
  if (billView) {
    $('billHeading').textContent=({SB:'Senate Bills',HB:'House Bills'})[type] || type+' Legislation';
    for (const kind of types) $('type').add(new Option(kind,kind));
    $('type').value=type;
    void rangeChoices();
    $('rangeBar').textContent=type+' '+digits(first)+' through '+type+' '+digits(last);
    $('prev').hidden=first===1;
    $('prev').href=rangeLink(type,Math.max(1,first-100));
    $('next').hidden=first+100>9999999;
    $('next').href=rangeLink(type,first+100);
    $('rangeform').onsubmit=e=>{
      e.preventDefault();
      const selected=$('first').selectedOptions[0];
      if (!selected) return;
      location.assign('?'+new URLSearchParams({view:'bills',type:$('type').value,first:selected.value,last:selected.dataset.last}));
    };
  } else {
    $('memberColumn').textContent=$('formerColumn').textContent=chamber==='House'?'Representative':'Senator';
    if (params.get('sort')==='tenure') $('sort').value='Tenure';
    $('memberHeading').textContent=chamber+' Members';
    $('memberBar').textContent=chamber==='House'?'Illinois Representatives':'Illinois Senators';
  }
  if (place) { filter.value=place.filter; $('sort').value=place.sort; }
  document.title=(billView?$('rangeBar').textContent:chamber+' Members')+' · OGILGA';
  filter.oninput=fill;
  $('sort').onchange=()=>{
    const url=new URL(location.href);
    if (byTenure()) url.searchParams.set('sort','tenure'); else url.searchParams.delete('sort');
    history.replaceState(history.state,'',url);
    void applySort();
  };
  rows.closest('section').addEventListener('click',event=>{
    const link=event.target.closest('a[data-place]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    history.replaceState({...history.state,classicPlace:{key:link.dataset.place,top:scrollY,filter:filter.value,sort:$('sort').value}},'');
  });
  void load();
}



installBillNavigation();


