import {hasBlueBook,blueBookLibraryRoute,showPreservedBook} from './bluebook-library.mjs';
import {currentAssembly,historicalAssembly} from './assembly-lifecycle.mjs';
import {archiveStatuses,colorArchiveBills} from './archive-colors.mjs';
import {blueBookRoute,showBlueBook} from './bluebooks.mjs';
import {assemblies,assemblyFor} from './assemblies.mjs';
import {debateSection} from './floor-debate.mjs';
import {showArchive,savedArchive,refreshArchive,prefetchArchives} from './archive-cache.mjs';
const node=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const link=(text,href)=>Object.assign(node('a',text),{href});
const clean=s=>(s||'').replace(/\s+/g,' ').trim();
const reportsHref=ga=>'?'+new URLSearchParams({view:'reports',ga});
export function archiveHref(ga,source=''){return '?'+new URLSearchParams({view:'archive',ga,...(source?{source}:{})});}
const supported=/^\/(?:Legislation(?:\/|$)|(?:House|Senate)\/(?:Members|Committees|Hearings|Rules|Schedules|Journals|Transcripts|AudioVideo)(?:\/|$)|Reports(?:\/|$)|Search(?:\/|$)|Documents\/|Uploads\/)/i;
function destination(raw,base,ga){
 let u;try{u=new URL(raw,base);}catch{return null;}
 if(u.protocol==='mailto:'||u.protocol==='tel:')return u.href;
 if(u.protocol!=='https:'||!['ilga.gov','www.ilga.gov','lrb.ilga.gov','cdn.ilga.gov'].includes(u.hostname)||u.username||u.password)return null;
 if(u.pathname==='/')return archiveHref(ga);
 if(/^\/Reports\/?$/i.test(u.pathname))return reportsHref(ga);
 if(/^\/ga\/?$/i.test(u.pathname))return '?view=assemblies';
 const statute=u.pathname.match(/^\/Legislation\/ILCS\/(Chapters|Acts|Articles|details)$/i);
 if(statute){const p=new URLSearchParams(u.search);p.set('view','statutes');p.set('part',statute[1]);return '?'+p;}
 const constitution=u.pathname.match(/^\/Commission\/lrb\/(con[a-z0-9]+\.html?)$/i);
 if(constitution)return '?'+new URLSearchParams({view:'constitution',page:constitution[1]});
 if(/^\/Legislation\/ILCS\//i.test(u.pathname))return u.href;
 if(supported.test(u.pathname)) {
   const id=[...u.searchParams].find(([k])=>k.toLowerCase()==='gaid')?.[1];
   const target=id===undefined?assemblyFor(ga):assemblies.find(a=>a.id===Number(id));
   if(!target||target.number===currentAssembly()&&currentAssembly()===104){const member=u.pathname.match(/^\/(House|Senate)\/Members\/Details\/(\d+)$/i);return member?'?'+new URLSearchParams({view:'profile',chamber:member[1],id:member[2]}):u.href;}
   return archiveHref(target.number,u.pathname+u.search+u.hash);
 }
 return u.href;
}
function copy(out,source,base,ga){
 for(const child of source.childNodes){
  if(child.nodeType===Node.TEXT_NODE){out.append(child.textContent);continue;}
  if(child.nodeType!==Node.ELEMENT_NODE||child.matches('script,style,iframe,object,embed,input,svg,.d-sm-none,.d-md-none,.d-lg-none,.read-more,.sr-only,.sort-indicator,[hidden]'))continue;
  if(child.tagName==='BUTTON'){
   const raw=child.getAttribute('onclick')?.match(/location\.href\s*=\s*['"]([^'"]+)['"]/i)?.[1],target=raw&&destination(raw,base,ga);
   // ILGA's committee list shows an icon-only button for each committee's bills.
   const label=clean(child.textContent)||child.title||(/(^|\/)Committees\/Bills\//i.test(raw||'')?'Bills':child.getAttribute('aria-label'));
   if(target&&label)out.append(link(label,target));continue;
  }
  if(child.tagName==='SELECT'){
   const list=node('ul');for(const option of child.options){const raw=option.value;if(!raw||!/[/?]/.test(raw))continue;const target=destination(raw,base,ga);if(target){const li=node('li');li.append(link(clean(option.textContent),target));list.append(li);}}if(list.children.length)out.append(list);continue;
  }
  if(child.tagName==='A'){
   const raw=child.getAttribute('href'),text=clean(child.textContent)||child.title||child.getAttribute('aria-label');
   if(/Printer Friendly/i.test(text))continue;
   if(!raw||!text)continue;
   if(raw.startsWith('#')){out.append(link(text,raw));continue;}
   const target=destination(raw,base,ga);out.append(target?link(text+(/\.pdf(?:[?#]|$)/i.test(raw)&&! /PDF/i.test(text)?' (PDF)':''),target):node('span',text));continue;
  }
  if(child.tagName==='IMG'){
   const u=new URL(child.getAttribute('src')||'',base);if(u.protocol==='https:'&&/(^|\.)ilga\.gov$/.test(u.hostname)&&child.classList.contains('member-photo')){const img=node('img');img.src=u.href;img.alt=child.alt||'';img.className='archive-member-photo';out.append(img);}continue;
  }
  const tag=child.tagName.toLowerCase(),allowed=['section','div','span','p','br','b','strong','em','i','u','s','strike','del','ins','sup','sub','pre','code','table','thead','tbody','tfoot','tr','td','th','ul','ol','li','h2','h3','h4','h5','hr'];
  const el=node(allowed.includes(tag)?tag:'span');
  if(child.id)el.id=child.id;
  if(['td','th'].includes(tag))for(const name of ['colspan','rowspan'])if(/^\d{1,3}$/.test(child.getAttribute(name)||''))el.setAttribute(name,child.getAttribute(name));
  if(['h2','h3'].includes(tag))el.className='bar';
  if(child.classList.contains('d-block'))el.classList.add('archive-block');
  copy(el,child,base,ga);out.append(el);
 }
}
const topics=[["Senate",[["Members","/Senate/Members/List"],["Committees","/Senate/Committees"],["Schedules","/Senate/Schedules"],["Rules","/Senate/Rules"],["Journals","/Senate/Journals"],["Transcripts","/Senate/Transcripts"]]],["House",[["Members","/House/Members/List"],["Committees","/House/Committees"],["Schedules","/House/Schedules"],["Rules","/House/Rules"],["Journals","/House/Journals"],["Transcripts","/House/Transcripts"]]],["Legislation & Laws",[["Bills & Resolutions","/Legislation"],["Public Acts","/Legislation/PublicActs"]]],["Reports",[["Legislative Reports","/Reports"]]]];
function archiveHome(body,ga){
 const grid=node('div');grid.className='home archive-home';
 for(const [label,items] of topics){const section=node('section');section.className='group';section.append(node('h2',label));const links=node('div');links.className='links';for(const [label,source] of items)links.append(link(label,source==='/Reports'?reportsHref(ga):archiveHref(ga,source)));section.append(links);grid.append(section);}
 body.append(grid);if(hasBlueBook(ga)){const book=node('p');book.append(link('Illinois Blue Book · biographies, rosters and legislative records',archiveHref(ga,'/Reports/BlueBook')));body.append(book);}if(historicalAssembly(ga))body.append(node('p','Historical coverage varies by assembly. Some older records are available only as scanned documents.'));
}
function legislation(body,doc,base,ga){
 const groups=new Map();
 for(const a of doc.querySelectorAll('a[href]')){let u;try{u=new URL(a.getAttribute('href'),base);}catch{continue;}
 const type=u.pathname.match(/^\/Legislation\/(?:RegularSession|SpecialSession)\/([A-Z]+)$/i)?.[1].toUpperCase();if(!type)continue;
 const first=Number(u.searchParams.get('num1')),last=Number(u.searchParams.get('num2'));if(!first||!last)continue;
 const session=u.searchParams.get('SessionId')||u.searchParams.get('SessionID')||'',key=type+'|'+session;
 if(!groups.has(key))groups.set(key,{type,label:type+(u.pathname.includes('/SpecialSession/')?' · Special session '+session:''),url:u,links:new Map()});groups.get(key).links.set(u.href,{u,first,last});
 }
 const special=doc.querySelector('a[href="/Legislation/SpecialSession"]');if(special)body.append(link('Special sessions',archiveHref(ga,'/Legislation/SpecialSession')));
 for(const g of groups.values()){const h=node('h2',g.label);h.className='bar';const grid=node('nav');grid.className='range-grid';
 for(const {u,first,last} of g.links.values())grid.append(link(g.type+' '+String(first).padStart(4,'0')+'–'+String(last).padStart(4,'0'),destination(u.href,base,ga)));body.append(h,grid);}
 return groups.size>0;
}

const memberList=/^\/(House|Senate)\/Members(?:\/List)?\/?$/i;
// ILGA's rosters became photo cards in December 2026. Keep the archive's one layout for every
// assembly: a table of members, then one of former members under ILGA's own heading.
function memberCards(out,content,path,base,ga){
 const match=path.match(memberList);if(!match||content.querySelector('table#myTable')||!content.querySelector('.member-card'))return false;
 const groups=[{members:new Map()}];
 for(const el of content.querySelectorAll('h2,h3,h4,.member-card')){
  if(!el.matches('.member-card')){if(/^Former Members$/i.test(clean(el.textContent)))groups.push({heading:'Former Members',members:new Map()});continue;}
  const a=el.querySelector('a[href*="/Members/Details/" i]'),text=clean(el.textContent),district=text.match(/(\d{1,3})(?:st|nd|rd|th)\s+District/i)?.[1];
  if(!a||!district)continue;
  const target=destination(a.getAttribute('href'),base,ga);
  groups.at(-1).members.set(target,{name:clean(a.textContent),district,party:clean(a.parentElement.textContent).match(/\(([A-Z]+)\)\s*$/)?.[1]||'',target});
 }
 if(!groups[0].members.size)return false;
 for(const {heading,members} of groups){
  if(!members.size)continue;
  if(heading)out.append(node('h4',heading));
  const table=node('table'),head=table.createTHead().insertRow(),rows=table.createTBody();table.id='myTable';
  for(const label of [match[1].toLowerCase()==='house'?'Representative':'Senator','District','Party'])head.append(node('th',label));
  for(const m of members.values()){const row=rows.insertRow();row.insertCell().append(link(m.name,m.target));row.insertCell().textContent=m.district;row.insertCell().textContent=m.party;}
  out.append(table);
 }
 return true;
}
function enhanceDirectory(body,path){
 if(!memberList.test(path))return;
 const table=body.querySelector('#myTable');if(!table?.tBodies[0])return;
 const former=[...body.querySelectorAll('h2,h3,h4')].find(h=>/^Former Members$/i.test(clean(h.textContent)));if(former){former.className='bar';for(const t of body.querySelectorAll('table#myTable'))t.classList.add('archive-roster');}
 const groups=[...body.querySelectorAll('table#myTable')].filter(t=>t.tBodies[0]).map(t=>({table:t,rows:[...t.tBodies[0].rows]})),controls=node('div');controls.className='archive-controls';
 const filter=node('input');filter.type='search';filter.placeholder='Filter members';filter.setAttribute('aria-label','Filter members');
 const select=node('select');select.setAttribute('aria-label','Sort members');
 for(const [value,label] of [['name','Last name'],['district','District']]){const o=node('option',label);o.value=value;select.append(o);}
 const state=history.state?.archiveDirectory||{};filter.value=state.filter||'';select.value=state.sort||'name';
 function draw(){for(const {table,rows} of groups){const sorted=select.value==='district'?[...rows].sort((a,b)=>Number(a.cells[1].textContent)-Number(b.cells[1].textContent)):rows;table.tBodies[0].replaceChildren(...sorted.filter(row=>row.textContent.toLowerCase().includes(filter.value.toLowerCase())));}history.replaceState({...history.state,archiveDirectory:{filter:filter.value,sort:select.value}},'');}
 filter.oninput=select.onchange=draw;controls.append(filter,node('span','Sort by '),select);table.before(controls);draw();
}
function collapseSubcommittees(body){
 for(const table of body.querySelectorAll('table')){let parent=null,children=[];
 const finish=()=>{if(!parent||!children.length)return;const group=children;const b=node('button','▸');b.type='button';b.className='archive-toggle';b.setAttribute('aria-label','Show subcommittees for '+clean(parent.cells[0].textContent));b.setAttribute('aria-expanded','false');group.forEach(r=>r.hidden=true);b.onclick=()=>{const open=b.getAttribute('aria-expanded')!=='true';b.setAttribute('aria-expanded',String(open));b.textContent=open?'▾':'▸';group.forEach(r=>r.hidden=!open);};parent.cells[0].prepend(b);};
 for(const row of table.tBodies[0]?.rows||[]){if(/^[-–]/.test(clean(row.cells[0]?.textContent))&&parent)children.push(row);else{finish();parent=row;children=[];}}finish();}
}

const committeePage=/^\/(House|Senate)\/Committees\/(Members|MembersList|Hearings|Bills)\/(\d+)\/?$/i;
function committeeRecord(out,content,path,base,ga){
 const match=path.match(committeePage);if(!match)return false;
 const [,chamber,tab,id]=match,current=/^Members/i.test(tab)?'Members':tab[0].toUpperCase()+tab.slice(1).toLowerCase();
 const nav=node('nav');nav.setAttribute('aria-label','Committee records');
 for(const label of ['Members','Hearings','Bills'])nav.append(label===current?node('strong',label):link(label,archiveHref(ga,'/'+chamber+'/Committees/'+label+'/'+id)));
 out.append(nav);
 content.querySelectorAll('.nav-tabs,.dropdown').forEach(el=>el.remove());
 if(current==='Bills'){
  // ILGA leaves a committee's desktop bill table empty when it lists no bills for that
  // assembly, and says so only in the phone layout, which is not copied.
  const listed=[...content.querySelectorAll('table tbody tr')].some(row=>row.cells.length>1);
  if(!listed){const note=node('p','ILGA lists no bills for this committee in this assembly. ');note.append(link('Browse this assembly’s bills',archiveHref(ga,'/Legislation')));out.append(note);return true;}
 }
 if(current!=='Members'){copy(out,content,base,ga);return true;}
 const members=[];
 for(const card of content.querySelectorAll('.member-card')){
  const a=card.querySelector('a[href*="/Members/Details/" i]');if(!a)continue;
  const role=[];for(const n of card.querySelector('.card-text')?.childNodes||[]){if(n.nodeName==='BR')break;role.push(n.textContent);}
  members.push({role:clean(role.join(' '))||'Member',a,party:clean(a.parentElement.textContent).match(/\(([A-Z]+)\)\s*$/)?.[1]||''});
 }
 if(!members.length)for(const row of content.querySelectorAll('tr')){
  const a=row.querySelector('a[href*="/Members/Details/" i]');if(!a||row.cells.length<3)continue;
  members.push({role:clean(row.cells[0].textContent),a,party:clean(row.cells[2].textContent)});
 }
 if(!members.length){out.append(node('p','No members listed.'));return true;}
 const table=node('table'),head=table.createTHead().insertRow(),rows=table.createTBody();
 for(const label of ['Role','Members','Party'])head.append(node('th',label));
 for(const m of members){const row=rows.insertRow(),target=destination(m.a.getAttribute('href'),base,ga),name=clean(m.a.textContent);row.insertCell().textContent=m.role;row.insertCell().append(target?link(name,target):node('span',name));row.insertCell().textContent=m.party;}
 out.append(table);return true;
}
async function renderRecord(body,title,data,ga){
 const template=document.createElement('template');template.innerHTML=data.markup;const doc=template.content;
 doc.querySelectorAll('.d-sm-none,.d-md-none,.d-lg-none,.read-more').forEach(el=>el.remove());
 const heading=[...doc.querySelectorAll('h2')].find(h=>/General Assembly/i.test(h.textContent));
 title.textContent=clean(heading?.textContent)||assemblyFor(ga).label;
 if(heading)heading.remove();
 document.title=title.textContent+' · OGILGA';
 const content=doc.querySelector('#copyable-content')||doc;
 const fragment=document.createDocumentFragment();
 const path=new URL(data.officialUrl).pathname;
 if(/^\/Legislation\/PublicActs\/?$/i.test(path)&&content.querySelector('[id^=div_0001]')){
  const first=new URLSearchParams(location.search).get('first');
  const groups=[...content.querySelectorAll('[id]')].filter(el=>/^div_\d+$/.test(el.id));
  const grid=node('nav');grid.className='range-grid act-ranges';grid.setAttribute('aria-label','Public Act ranges');
  const lasts=new Map([...content.querySelectorAll('option')].map(o=>[Number(o.value),Number(clean(o.textContent).match(/through\s+\d+-(\d+)/i)?.[1])]));
  const act=n=>ga+'-'+String(n).padStart(4,'0');
  for(const group of groups){const n=Number(group.id.slice(4)),href=archiveHref(ga,'/Legislation/PublicActs')+'&first='+n;grid.append(link(act(n)+'–'+act(lasts.get(n)||n+99),href));}
  fragment.append(grid);if(first){const group=groups.find(el=>Number(el.id.slice(4))===Number(first));if(group)copy(fragment,group,data.officialUrl,ga);}
 }else if(committeeRecord(fragment,content,path,data.officialUrl,ga)||memberCards(fragment,content,path,data.officialUrl,ga)){
 }else if(new URL(data.officialUrl).pathname.toLowerCase()!=='/legislation'||!legislation(fragment,content,data.officialUrl,ga))copy(fragment,content,data.officialUrl,ga);
 for(const [key,label] of [['proponent','Proponents'],['opponent','Opponents'],['nopos','No position']])if(Array.isArray(data.witnesses?.[key])){
  const table=fragment.querySelector('table#'+key);if(table){const rows=table.tBodies[0]||table.createTBody();rows.replaceChildren();for(const item of data.witnesses[key]){const row=rows.insertRow();for(const field of ['name','firm','representation','testimony'])row.insertCell().textContent=item[field]||'';}if(!rows.rows.length)rows.insertRow().insertCell().textContent='No witness slips listed.';table.before(node('h3',label+' ('+data.witnesses[key].length+')'));}
 }
 if(data.witnessMarkup){const stream=document.createElement('template');stream.innerHTML=data.witnessMarkup;fragment.querySelector('#witness-slips-container')?.remove();copy(fragment,stream.content,data.officialUrl,ga);}
 // Floor transcripts are saved from the 104th on.
 if(ga>=104&&/^\/Legislation\/BillStatus\/?$/i.test(path)){
  const p=new Map([...new URL(data.officialUrl).searchParams].map(([k,v])=>[k.toLowerCase(),v])),table=[...fragment.querySelectorAll('table')].find(t=>/Date.*Chamber.*Action/s.test(t.textContent));
  const debate=table&&debateSection(table,ga,(p.get('doctypeid')||'').toUpperCase()+Number(p.get('docnum')));
  if(debate){const top=table.closest('.table-scroll')||table,heading=top.previousElementSibling;(heading?.matches('h2,h3')?heading:top).before(debate);}
 }
 await colorArchiveBills(fragment,ga);
 // The vote map, on the Votes page of a bill from an assembly that used today's district lines.
 if(/^\/Legislation\/BillStatus\/VoteHistory\/?$/i.test(path)&&ga>=103)try{
  const q=new Map([...new URL(data.officialUrl).searchParams].map(([k,v])=>[k.toLowerCase(),v])),{voteMap}=await import('./vote-map.mjs');
  voteMap(fragment,{ga,type:q.get('doctypeid')?.toUpperCase(),number:q.get('docnum'),session:q.get('sessionid')||''});
 }catch{/* The page shows ILGA's roll calls either way. */}
 const top=scrollY,focused=body.contains(document.activeElement)?document.activeElement.getAttribute('href'):null;
 body.replaceChildren(fragment);
 if(/^\/Search\/?$/i.test(path)){const url=new URL(data.officialUrl),form=node('form'),input=node('input'),select=node('select'),button=node('button','Search');form.className='archive-controls';input.type='search';input.value=url.searchParams.get('q')||'';input.required=true;input.setAttribute('aria-label','Search historical records');for(const [value,label] of [['Legis','Bills & Resolutions'],['PublicActs','Public Acts'],['Journals','Journals'],['Transcripts','Transcripts']]){const option=node('option',label);option.value=value;select.append(option);}select.value=url.searchParams.get('base')||'Legis';select.setAttribute('aria-label','Record type');button.type='submit';form.append(input,select,button);form.onsubmit=e=>{e.preventDefault();location.assign(archiveHref(ga,'/Search?'+new URLSearchParams({q:input.value,base:select.value})));};body.prepend(form);}
 enhanceDirectory(body,path);
 if(/\/(House|Senate)\/Committees\/?$/i.test(path))collapseSubcommittees(body);
 for(const table of [...body.querySelectorAll('table')].filter(t=>!t.parentElement.closest('table'))){const wrap=node('div');wrap.className='table-scroll';table.replaceWith(wrap);wrap.append(table);}
 if(!body.querySelector('table,a,li')&&clean(body.textContent).length<100)body.append(node('p','ILGA does not list electronic records on this page for this assembly.'));
 const tools=node('p');tools.className='archive-tools';const print=node('button','Print');print.type='button';print.onclick=()=>window.print();tools.append(print,' · ',link('Official source',data.officialUrl));body.append(tools);
 if(focused){scrollTo(0,top);[...body.querySelectorAll('a')].find(a=>a.getAttribute('href')===focused)?.focus({preventScroll:true});}
}
export async function mountArchives(root,params){
 const body=root.querySelector('.chamber-content'),nav=root.querySelector('nav'),status=root.querySelector('[role=status]'),title=root.querySelector('h1');
 body.classList.add('archive-content');nav.replaceChildren();status.replaceChildren();body.replaceChildren();
 if(params.get('view')==='assemblies'){
  title.textContent='Previous General Assemblies';document.title=title.textContent+' · OGILGA';nav.append(link('Home','./'));
  const list=node('div');list.className='assembly-grid';
  if(!assemblyFor(currentAssembly())){const item=link('','./');item.append(node('strong',currentAssembly()+'th General Assembly'),node('span','2027–2028 · Current'));list.append(item);}
  for(const a of assemblies){const item=link('',a.number===currentAssembly()?'./':archiveHref(a.number));item.append(node('strong',a.label.replace(/ \(.*/,'')),node('span',a.years+(a.number===currentAssembly()?' · Current':'')));list.append(item);}body.append(list);prefetchArchives(body);return;
 }
 const ga=Number(params.get('ga')),assembly=assemblyFor(ga);
 if(!assembly||ga===currentAssembly()&&currentAssembly()===104){status.replaceChildren('Choose a previous General Assembly. ',link('Select assembly','?view=assemblies'));return;}
 const source=params.get('source');void archiveStatuses(ga);title.textContent=assembly.label;
 document.title=assembly.label+' · OGILGA';if(historicalAssembly(ga))document.documentElement.dataset.archive=String(ga);
 const edition=document.querySelector('.mast-edition');edition.replaceChildren(node('span',assembly.label.replace(/ \(.*/,'')),node('span',assembly.years+(historicalAssembly(ga)?' · Historical':' · Current')));
 document.querySelector('.mast-brand').href=archiveHref(ga);
 if(historicalAssembly(ga)){const warning=node('div');warning.className='archive-warning';warning.setAttribute('role','note');warning.append(node('strong','Historical archive · '+assembly.label),node('span','You are viewing a previous General Assembly.'),link('Go to the current assembly','./'));document.querySelector('.mast').after(warning);}
 const mainNav=document.querySelector('.nav');mainNav.replaceChildren(link('Assembly home',archiveHref(ga)),link('Bills & Resolutions',archiveHref(ga,'/Legislation')),link('Senate',archiveHref(ga,'/Senate/Members/List')),link('House',archiveHref(ga,'/House/Members/List')),link('Change assembly','?view=assemblies'),link('Current assembly','./'));
 document.querySelector('.searchbox h2').textContent='Search the '+assembly.label.replace(/ \(.*/,'');
 for(const a of document.querySelectorAll('aside a[href]')){if(a.closest('.schedule')){a.href=archiveHref(ga,'/'+new URL(a.href).searchParams.get('chamber')+'/Schedules');continue;}const target=destination(a.href,'https://www.ilga.gov',ga);if(target)a.href=target;}
 const numberForm=document.getElementById('numberform');
 numberForm.onsubmit=async e=>{e.preventDefault();const match=document.getElementById('number').value.trim().toUpperCase().match(/^(SB|HB|SR|HR|SJR|HJR|SJRCA|HJRCA|EO|JSR|AM)\s*0*(\d+)$/),hint=document.getElementById('hint');if(!match){hint.textContent='Enter a bill number, such as SB 1999.';return;}try{const saved=await savedArchive(ga,'/Legislation')||await refreshArchive(ga,'/Legislation');const template=document.createElement('template');template.innerHTML=saved.markup;const a=[...template.content.querySelectorAll('a[href]')].find(a=>a.getAttribute('href').includes('/RegularSession/'+match[1]+'?'));if(!a)throw Error();const index=new URL(a.getAttribute('href'),saved.officialUrl),q=new URLSearchParams({DocNum:String(Number(match[2])),DocTypeID:match[1],GAID:assembly.id,SessionID:index.searchParams.get('SessionId')||index.searchParams.get('SessionID')});location.assign(archiveHref(ga,'/Legislation/BillStatus?'+q));}catch{hint.textContent='No electronic bill index is available for this assembly.';}};
 nav.append(link('Assembly home',archiveHref(ga)),' / ',link('Change assembly','?view=assemblies'),' / ',link('Return to current assembly','./'));
 if(!source){archiveHome(body,ga);prefetchArchives(body);return;}
 let official;try{official=new URL(source,'https://www.ilga.gov');if(!supported.test(official.pathname)||official.origin!=='https://www.ilga.gov')throw Error();}catch{status.textContent='This archive link is not supported.';return;}
 if(/^\/Reports\/?$/i.test(official.pathname)){location.replace(reportsHref(ga));return;}
 const back=link('Back to previous page',archiveHref(ga));
 if(document.referrer&&new URL(document.referrer).origin===location.origin)back.onclick=e=>{if(!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();history.back();}};
 nav.prepend(back,' / ');
 const recordList=official.pathname.match(/^\/(House|Senate)\/(Journals|Transcripts)\/?$/i);
 if(ga>=104&&recordList&&(await fetch(new URL('./records/'+ga+'-'+recordList[1]+'-'+recordList[2]+'.json',import.meta.url)).then(r=>r.ok).catch(()=>false))){const {mountRecords}=await import('./records.mjs');await mountRecords(root,new URLSearchParams({view:recordList[2].toLowerCase(),ga,chamber:recordList[1]}));return;}
 if(blueBookLibraryRoute(ga,official.pathname)){await showPreservedBook(body,title,ga,official.pathname,archiveHref);return;}
 if(blueBookRoute(ga,official.pathname)){await showBlueBook(body,title,ga,official.pathname,archiveHref);return;}
 if(/\.pdf$/i.test(official.pathname)){
  title.textContent='Document · '+assembly.label;const frame=node('iframe');frame.className='archive-document';frame.title='Historical legislative document';frame.src=official.href;body.append(link('Open PDF',official.href),frame);return;
 }
 await showArchive({ga,source,render:async data=>{await renderRecord(body,title,data,ga);const place=history.state?.archivePlace;if(place)requestAnimationFrame(()=>{scrollTo(0,place.top);[...body.querySelectorAll('a')].find(a=>a.href===place.href)?.focus({preventScroll:true});});},onError:()=>{const retry=node('button','Retry');retry.onclick=()=>location.reload();status.replaceChildren('This historical record is temporarily unavailable. ',retry,' · ',link('Official source',official.href));}});
 body.addEventListener('click',e=>{const a=e.target.closest('a');if(a)history.replaceState({...history.state,archivePlace:{top:scrollY,href:a.href}},'');});prefetchArchives(body);
}
