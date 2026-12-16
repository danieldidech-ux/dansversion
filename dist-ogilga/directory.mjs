import {loadSchedule,periodHeading,scheduleIsFromEarlierDay} from './schedule-data.mjs?v=78045a51d3cf';
const directoryMounts=new WeakMap();
import {apiBase} from './api-url.mjs?v=78045a51d3cf';
import {timestamp} from './reader-panels.mjs?v=78045a51d3cf';
import {destination} from './chambers.mjs?v=78045a51d3cf';
const el=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const query=params=>'?'+new URLSearchParams(params);
const link=(name,href)=>Object.assign(el('a',name),{href});
const clean=s=>s.replace(/\s+/g,' ').trim();

function directory(body,section){
 const group=document.getElementById(section);
 const list=el('nav');list.className='directory-links';
 for(const a of group.querySelectorAll('a'))list.append(a.cloneNode(true));
 if(section==='legislation')list.append(link('Illinois Administrative Code','?view=admincode'));
 body.append(list);
}
function filter(list,label){
 const box=el('label',label+' '),input=el('input');
 input.type='search';box.append(input);list.before(box);
 const empty=el('p','No matches.');empty.hidden=true;list.after(empty);
 input.oninput=()=>{
  const words=clean(input.value).toLowerCase().split(' ');let count=0;
  for(const a of list.children){
   a.hidden=!words.every(w=>a.textContent.toLowerCase().includes(w));
   if(!a.hidden)count++;
  }
  empty.hidden=count>0;
 };
}
// Rebuild the source as text and structural elements. Never copy handlers or styles.
function copy(parent,source,base,schedule){
 for(const child of source.childNodes){
  if(child.nodeType===3){parent.append(child.textContent.replace(/[\s\u00a0]+/g,' '));continue;}
  if(child.nodeType!==1||child.matches('style,script,form,select,button,input,iframe,svg,nav,.copy-ignore,#breadcrumbs,.nav-tabs,.nav-pills,#pane-Range,[hidden]'))continue;
  const tag=child.localName;
  if(tag==='a'&&schedule){
   let u;try{u=new URL(child.getAttribute('href')||'',base);}catch{continue;}
   const text=clean(child.textContent)||child.title;
   if(!text||!['www.ilga.gov','ilga.gov','lrb.ilga.gov'].includes(u.hostname)||u.protocol!=='https:')continue;
   let target=destination(u);
   if(/\.pdf$/i.test(u.pathname))target=query({...schedule,pdf:u.href});
   else if(/\/Schedules(\/Legislation)?\/?$/i.test(u.pathname))target=query({view:'schedules',chamber:schedule.chamber,...(/Legislation/i.test(u.pathname)?{tab:'legislation'}:{})});
   else if(/AudioVideo/i.test(u.pathname))target=query({view:'media',chamber:schedule.chamber});
   else if(u.hash||target===base)continue;
   parent.append(link(text,target));continue;
  }
  const allowed='div p h2 h3 h4 b i u s em strong sup sub br hr pre ul ol li table thead tbody tr td th blockquote';
  const out=el(allowed.split(' ').includes(tag)?tag:'span');
  if(tag==='h2')out.className='bar';
  if(['th','td'].includes(tag)){out.colSpan=child.colSpan;out.rowSpan=child.rowSpan;}
  copy(out,child,base,schedule);
  if(!clean(out.textContent)&&!['br','hr','th','td'].includes(tag)&&!out.querySelector('table,hr'))continue;
  if(tag==='table'){const wrap=el('div');wrap.className='scroll-table';wrap.append(out);parent.append(wrap);}
  else parent.append(out);
 }
}
function schedules(doc,body,base,params,retrievedAt){
 const root=doc.querySelector('#copyable-content')||doc;
 root.querySelector('h2')?.remove();
 const calendar=root.querySelector('#calendarSection');
 if(calendar&&!clean(calendar.textContent)){
  for(const a of root.querySelectorAll('a[href]')){
   if(/session|calendar/i.test(a.textContent)&&/\.pdf/i.test(a.getAttribute('href'))&&!/legislative days/i.test(a.textContent)){
    const p=el('p');p.append(a.cloneNode(true));calendar.append(p);
    a.closest('.card')?.remove();
   }
  }
 }
 const tabs=el('p');
 for(const [tab,name] of [['','Committee Hearings'],['legislation','Legislation in Hearings']]){
  if(tabs.childNodes.length)tabs.append(' · ');
  tabs.append((params.tab||'')===tab?el('strong',name):link(name,query({view:'schedules',chamber:params.chamber,tab})));
 }
 root.querySelectorAll('a[href*="/Schedules"],a[href="#"]').forEach(a=>{if(/^(Committee Hearings|Legislation In Hearings)$/i.test(clean(a.textContent)))a.remove();});
 const panels=root.querySelector('#pane-Today')?.parentElement;
 if(panels){
  const holder=el('div');
  for(const period of ['Today','Week','Month']){
   const panel=root.querySelector('#pane-'+period);if(!panel)continue;
   holder.append(el('h3',periodHeading(period,retrievedAt)),panel);
  }
  panels.replaceWith(holder);
 }
 body.append(tabs);
 if(scheduleIsFromEarlierDay(retrievedAt)){const note=el('p','This is the schedule as ILGA published it at the last successful check. “Today” and “This week” in the official text refer to that day.');note.className='notes';body.append(note);}
 copy(body,root,base,params);
}
function code(doc,body,base,{title,part}){
 const root=doc.querySelector('#copyable-content')||doc;
 if(!part){
  const list=el('nav');list.className='directory-links';
  const seen=new Set();
  for(const a of root.querySelectorAll('a[href]')){
   const text=clean(a.textContent);
   const u=new URL(a.getAttribute('href'),base);
   const p=Object.fromEntries([...u.searchParams].map(([k,v])=>[k.toLowerCase(),v]));
   const n=title?(p.partid||p.titlepart||text.match(/^PART\s+(\d+)\b/i)?.[1]):(p.titleid||text.match(/^TITLE\s+(\d+)\b/i)?.[1]);
   if(!n||!/^\d{1,8}$/.test(n))continue;
   const key=title?(n.length===8?n:title+n.padStart(5,'0')):n.padStart(3,'0');
   if(seen.has(key)||!text)continue;
   seen.add(key);list.append(link(text,query(title?{view:'admincode',title,part:key}:{view:'admincode',title:key})));
  }
  if(!list.children.length)throw Error('Directory unavailable');
  body.append(list);filter(list,title?'Find a part':'Find a title');return;
 }
 root.querySelectorAll('script,style,nav,#breadcrumbs,.copy-ignore').forEach(n=>n.remove());
 const article=el('article');copy(article,root,base);
 if(!clean(article.textContent))throw Error('Part unavailable');
 const sections=new Map();
 for(const p of article.querySelectorAll('p,h2,h3,h4')){
  const label=clean(p.textContent),m=label.match(/^Section\s+(\d+\.\d+[a-z]?)\b/i);
  if(!m||label.length>240)continue;
  sections.set(m[1],p);
 }
 if(sections.size){
  for(const p of article.querySelectorAll('p')){
   const number=clean(p.textContent).match(/^Section\s+(\d+\.\d+[a-z]?)\b/i)?.[1];
   if(clean(p.textContent).length<=240&&number&&sections.has(number)&&sections.get(number)!==p)p.replaceChildren(link(clean(p.textContent),'#section-'+number));
  }
  const select=el('select');select.style.maxWidth='100%';select.setAttribute('aria-label','Jump to section');
  select.append(new Option('Jump to section',''));
  for(const [number,p] of sections){p.id='section-'+number;select.append(new Option(clean(p.textContent),p.id));}
  select.onchange=()=>{if(select.value)location.hash=select.value;};
  body.append(select);
 }
 body.append(article);
 if(location.hash)document.getElementById(location.hash.slice(1))?.scrollIntoView();
}
export async function mountDirectory(root,p){
 const mount={};directoryMounts.set(root,mount);
 const active=()=>directoryMounts.get(root)===mount;
 const body=root.querySelector('.chamber-content'),nav=root.querySelector('nav'),status=root.querySelector('[role=status]');
 body.replaceChildren();body.classList.add('native-copy');
 const heading=text=>{root.querySelector('h1').textContent=text;document.title=text+' · OGILGA';};
 nav.replaceChildren(link('Home','./'));
 const view=p.get('view'),chamber=p.get('chamber')==='Senate'?'Senate':'House';
 if(view==='directory'){
  const section=['house','senate'].includes(p.get('section'))?p.get('section'):'legislation';
  heading(document.querySelector('#'+section+' h2').textContent);
  directory(body,section);return;
 }
 const args={view},isCode=view==='admincode';
 if(isCode){
  if(/^\d{3}$/.test(p.get('title')))args.title=p.get('title');
  if(args.title&&/^\d{8}$/.test(p.get('part'))&&p.get('part').startsWith(args.title))args.part=p.get('part');
  if(args.title)nav.append(' / ',link('Administrative Code','?view=admincode'));
  if(args.part)nav.append(' / ',link('Title '+Number(args.title),query({view,title:args.title})));
  heading('Illinois Administrative Code'+(args.title?' · Title '+Number(args.title):'')+(args.part?' · Part '+Number(args.part.slice(3)):''));
  status.textContent='JCAR reference text. Check the official publication for authoritative wording.';
 }else{
  args.chamber=chamber;
  if(p.get('tab')==='legislation')args.tab='legislation';
  heading(chamber+' Schedules');
  nav.append(' / ',link(chamber,query({view:'directory',section:chamber.toLowerCase()})));
  if(p.has('pdf')){
   nav.append(' / ',link('Schedules',query(args)));
   const url=apiBase+'chamber'+query({...args,pdf:p.get('pdf')});
   const frame=el('iframe');frame.title=chamber+' schedule document';frame.src=url;
   body.append(link('Open PDF',url),frame);return;
  }
 }
 const url=apiBase+(isCode?'admincode':'chamber')+query(args);
 function draw(data){
  const template=el('template');template.innerHTML=data.markup;
  const result=el('div');
  if(isCode)code(template.content,result,data.officialUrl,args);
  else schedules(template.content,result,data.officialUrl,args,data.retrievedAt);
  body.replaceChildren(result);
  status.replaceChildren(timestamp(data),isCode?' · JCAR reference text, unofficial.':'');
  if(location.hash)document.getElementById(location.hash.slice(1))?.scrollIntoView();
 }
 if(!isCode){
  body.append(el('p','Loading schedule…'));
  const refresh=()=>loadSchedule({chamber,tab:args.tab,url,
   render:(data,{refreshing,failed})=>{
    if(!active())return;
    draw(data);
    if(refreshing||failed)status.append(refreshing?' · Showing saved schedule while checking for updates.':' · Showing saved schedule. Updates are temporarily unavailable.');
   },
   onError:saved=>{
    if(!active())return;
    if(!saved)body.replaceChildren();
    status.replaceChildren(saved?timestamp(saved):'Schedule temporarily unavailable.');
    status.append(saved?' · Showing saved schedule. ':' ');
    const retry=el('button','Check for updates');retry.onclick=()=>{retry.disabled=true;void refresh();};status.append(retry);
   }});
  await refresh();return;
 }
 const key='ogilga-native-v1:'+url;
 let saved;
 try{saved=JSON.parse(localStorage.getItem(key));if(saved&&active())draw(saved);}catch{saved=null;}
 if(saved&&Date.now()-Date.parse(saved.retrievedAt)<(isCode?3600000:60000))return;
 if(!saved)body.append(el('p',isCode?'Loading Administrative Code…':'Loading schedule…'));
 try{
  const response=await fetch(url,{signal:AbortSignal.timeout(35000)});
  if(!response.ok)throw Error();
  const data=await response.json();if(!active())return;if(data.markup!==saved?.markup)draw(data);
  try{if(data.markup.length<350000)localStorage.setItem(key,JSON.stringify(data));}catch{}
 }catch{
  if(!active())return;
  if(!saved)body.replaceChildren();
  const retry=el('button','Retry');retry.onclick=()=>location.reload();
  status.append(saved?' · Showing saved copy. ':'Unable to load this page. ',retry);
 }
}
