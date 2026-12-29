import {reportGroups,reportById,savedInquiries,archivedReports,firstArchivedReports,assemblyYears,yearLabels} from './reports-data.mjs';
import {currentAssembly,historicalAssembly} from './assembly-lifecycle.mjs';
import {assemblyFor} from './assemblies.mjs';
import {archiveHref} from './archives.mjs';
import {archiveStatuses,colorArchiveBills} from './archive-colors.mjs';
import {billUrl} from './bill-url.mjs';
import {paintBill,legend,sponsorsReady} from './bill-rows.mjs';
import {savedRoster} from './member-roster.mjs';
import {memberFinder} from './member-finder.mjs';
import {apiBase} from './api-url.mjs';
import {timestamp} from './reader-panels.mjs';

const node=(tag,text='',cls='')=>{const n=Object.assign(document.createElement(tag),{textContent:text});if(cls)n.className=cls;return n;};
const link=(text,href)=>Object.assign(node('a',text),{href});
const bar=text=>node('h2',text,'bar');
const billWords=/\b(SJRCA|HJRCA|SJR|HJR|JSR|HB|SB|HR|SR|EO|AM)\s?0*(\d{1,7})\b/;
const actWords=/\b0*(\d{2,3}-\d{4})\b/;
const amended={h:'Amended in House',s:'Amended in Senate',b:'Amended in both chambers'};
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago'}).format(new Date());
const longDate=iso=>new Intl.DateTimeFormat('en-US',{timeZone:'UTC',dateStyle:'full'}).format(new Date(iso+'T12:00:00Z'));
const shiftDay=(iso,n)=>new Date(Date.parse(iso+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
// The last day an assembly's date reports can ask about, and the day they open on.
const lastDay=ga=>historicalAssembly(ga)?(assemblyYears(ga)[1]+1)+'-01-13':today();
const firstDay=ga=>assemblyYears(ga)[0]+'-01-01';
const query=(ga,q)=>'?'+new URLSearchParams({view:'reports',...(ga===currentAssembly()?{}:{ga}),...q});
const defaultYear=ga=>historicalAssembly(ga)||today()>=assemblyYears(ga)[1]+'-01-01'?'2':'1';

function startQuery(report,ga){
 const day=lastDay(ga);
 if(savedInquiries.includes(report.id)||report.file||report.inquiry)return {report:report.id};
 return {report:report.id,...(report.by==='year'?{year:defaultYear(ga)}:report.by==='range'?{date:shiftDay(day,-6),end:day}:{date:day})};
}
function field(label,input){const l=node('label',label+' ');l.append(input);return l;}
function dateInput(value,ga,name){const i=node('input');i.type='date';i.value=value;i.min=firstDay(ga);i.max=lastDay(ga);i.name=name;i.required=true;return i;}
function yearSelect(value,ga){const s=node('select');for(const [i,y] of assemblyYears(ga).entries())s.append(new Option((i?'Second':'First')+' year ('+y+')',String(i+1),false,String(i+1)===value));return s;}

// ---- The list of reports ----
function reportList(body,ga){
 const find=node('input');find.type='search';find.id='find-report';
 const tools=node('div','','archive-controls');tools.append(field('Find a report',find));body.append(tools);
 const updates=[],groups=[];
 for(const group of reportGroups){
  const wrap=node('section','','report-group');wrap.append(bar(group.title));
  let state={};const day=lastDay(ga);
  if(group.by){
   const controls=node('div','','archive-controls');
   if(group.by==='year'){state={year:defaultYear(ga)};const s=yearSelect(state.year,ga);s.onchange=()=>{state={year:s.value};update();};controls.append(field('Year',s));}
   else if(group.by==='date'){state={date:day};const i=dateInput(day,ga,'date');i.onchange=()=>{if(i.validity.valid){state={date:i.value};update();}};controls.append(field('Date',i));}
   else{const a=dateInput(shiftDay(day,-6),ga,'date'),b=dateInput(day,ga,'end');state={date:a.value,end:b.value};
    a.onchange=b.onchange=()=>{if(a.validity.valid&&b.validity.valid&&a.value<=b.value){state={date:a.value,end:b.value};update();}};controls.append(field('From',a),field('to',b));}
   wrap.append(controls);
  }
  const grid=node('div','','report-grid'),anchors=[];
  for(const [title,items] of group.sections){
   const section=node('section');section.append(node('h3',title));const list=node('ul');
   for(const item of items){
    const report=reportById(item.id),li=node('li'),a=link(yearLabels(item.label,ga),query(ga,startQuery(report,ga)));
    li.dataset.report=item.id;li.dataset.words=(group.title+' '+title+' '+a.textContent+' '+item.title).toLowerCase();
    if(report.by===group.by&&group.by)anchors.push([a,item.id]);
    li.append(a);list.append(li);
   }
   section.append(list);grid.append(section);
  }
  function update(){for(const [a,id] of anchors)a.href=query(ga,{report:id,...state});}
  updates.push(update);wrap.append(grid);body.append(wrap);groups.push(wrap);
 }
 const none=node('p','No report matches.');none.hidden=true;body.append(none);
 find.oninput=()=>{
  const words=find.value.toLowerCase().split(/\s+/).filter(Boolean);let shown=0;
  for(const wrap of groups){for(const section of wrap.querySelectorAll('.report-grid>section')){let any=0;for(const li of section.querySelectorAll('li')){li.hidden=!words.every(w=>li.dataset.words.includes(w));if(!li.hidden)any++;}section.hidden=!any;shown+=any;}wrap.hidden=!wrap.querySelector('.report-grid>section:not([hidden])');}
  none.hidden=shown>0;
 };
 // Say which of ILGA's standing reports currently have nothing in them.
 void fetch(apiBase+'reports?ga='+ga,{signal:AbortSignal.timeout(20000)}).then(r=>r.ok?r.json():null).then(data=>{
  for(const [id,r] of Object.entries(data?.reports||{}))if(r.empty){const li=body.querySelector('li[data-report="'+CSS.escape(id)+'"]');li?.append(node('span',' · no entries','report-none'));}
 }).catch(()=>{});
}
function archivedList(body,ga){
 if(ga<firstArchivedReports){body.append(node('p','ILGA has no Legislative Reports for this assembly.'));return;}
 const section=node('section','','report-group');section.append(bar('Summary Reports'));const list=node('ul');
 for(const [id,label] of archivedReports){const li=node('li');li.append(link(label,query(ga,{report:id})));list.append(li);}
 section.append(list);body.append(section);
}

// ---- One report ----
function context(data,ga,sponsorMembers=[]){
 const current=ga===currentAssembly(),assembly=assemblyFor(ga);
 const roster=current?['House','Senate'].flatMap(chamber=>savedRoster(chamber).members.map(m=>[m.name,chamber,new URL(m.url).pathname.split('/').filter(Boolean).at(-1)])):[];
 const serving=memberFinder(roster),sponsors=memberFinder(sponsorMembers);
 return {
  bill(type,number){
   if(current)return billUrl(type,number);
   const n=type+String(Number(number)).padStart(4,'0'),session=data.otherSessions?.[n]||data.session;if(!session||!assembly)return null;
   return archiveHref(ga,'/Legislation/BillStatus?'+new URLSearchParams({DocNum:String(Number(number)),DocTypeID:type,GAID:assembly.id,SessionID:session}));
  },
  act(id){return Number(id.split('-')[0])>=100?'?'+new URLSearchParams({view:'publicact',number:id}):archiveHref(Number(id.split('-')[0]),'/Legislation/PublicActs/View/'+id.padStart(8,'0'));},
  profile(chamber,id){return current?'?'+new URLSearchParams({view:'profile',chamber,id}):archiveHref(ga,'/'+chamber+'/Members/Details/'+id);},
  // Members who serve now, then former members, who still sponsor bills in ILGA's reports.
  member(name,chamber){const m=chamber&&(serving(name,chamber)||sponsors(name,chamber))||serving(name)||sponsors(name);return m?this.profile(m.chamber,m.id):null;},
  current
 };
}
const tidy=text=>text.replace(/(?:\s*\.){4,}\s*/g,' ');
// Text with its bill and Public Act numbers turned into links to this site's pages.
function linked(out,text,to,{bills=true}={}){
 let rest=tidy(String(text));
 while(rest){
  const bill=bills&&rest.match(billWords),act=rest.match(actWords),m=[bill,act].filter(Boolean).sort((a,b)=>a.index-b.index)[0];
  if(!m){out.append(rest);break;}
  const href=m===bill?to.bill(m[1],m[2]):to.act(m[1]);
  out.append(rest.slice(0,m.index),href?link(m[0],href):m[0]);rest=rest.slice(m.index+m[0].length);
 }
 return out;
}
// A bill's first sponsor sits where the bill began, and the second in the other chamber.
const sponsorChamber=(number,i)=>{const h=/^H/.test(number||''),s=/^S/.test(number||'');return h||s?(h===!i?'House':'Senate'):'';};
function person(value,to,chamber=''){
 if(Array.isArray(value)){const [name,chamber,id]=value;return link(name,to.profile(chamber==='H'?'House':'Senate',id));}
 value=value.replace(/([a-z])- (?=[A-Z])/g,'$1-');const href=to.member(value,chamber);return href?link(value,href):node('span',value);
}
// The second sponsor is in italics, as on the site's other lists; 'No Senate sponsor' is not a name.
function sponsorLine(cell,line,i,text){cell.classList.add('bill-sponsors');if(i&&!/^No (?:House|Senate) sponsor$/.test(text))line.className='opposite-chamber';}
function wrapTable(table){const wrap=node('div','','table-scroll');wrap.append(table);return wrap;}
function headRow(table,labels){const row=table.createTHead().insertRow();for(const l of labels){const th=node('th',l);th.scope='col';row.append(th);}}
function billCell(cell,value,to){
 // A special session numbers its bills from 1 again, so these are not the regular session's.
 if(String(value).includes(' · ')){cell.append(value);return null;}
 const m=String(value).match(/^([A-Z]+)(\d+)(?: ([hsb]))?$/);if(!m||!billWords.test(m[1]+m[2])){linked(cell,value,to);return null;}
 const number=m[1]+String(Number(m[2])).padStart(4,'0'),href=to.bill(m[1],m[2]);cell.append(href?link(number,href):number);
 if(m[3])cell.append(node('span',amended[m[3]],'report-mark'));
 return number;
}
function billTable(rows,to){
 const table=node('table','','report-bills');headRow(table,['Bill Number','Short Description','Sponsors','Last Action']);const body=table.createTBody();
 for(const [bill,mark,sponsor,opposite,title,date,chamber,action] of rows){
  const row=body.insertRow(),number=billCell(row.insertCell(),bill+(mark?' '+mark:''),to);row.insertCell().textContent=title;
  const names=row.insertCell();names.className='bill-sponsors';
  for(const [i,p] of [sponsor,opposite].entries())if(p){const line=node('div','',i?'opposite-chamber':'');line.append(person(p,to));names.append(line);}
  const last=row.insertCell();last.append(node('time',date+' · '+chamber));last.append(linked(node('div'),action,to));
  // ILGA's own sponsors stay; the saved record adds this site's status color.
  if(to.current&&number){row.dataset.bill=number;const spare=names.cloneNode(true).childNodes;paintBill(row,{number});if(!names.childNodes.length)names.replaceChildren(...spare);}
 }
 return wrapTable(table);
}
const peopleColumns=/^(?:Sponsors?|Member)$/,billColumns=/^(?:Bill|Bill #|Amendment)$/;
function plainTable(block,to){
 const table=node('table','',block.head?'report-table report-cols-'+block.head.length:'report-table'),labels=block.head?.map(h=>({'Bill #':'Bill','ABR - Short Description':'Short Description'})[h]||h);
 if(labels)headRow(table,labels);const body=table.createTBody();
 for(const values of block.rows){
  const row=body.insertRow();
  if(labels&&values.length===1&&labels.length>1){const th=node('th',values[0]);th.colSpan=labels.length;row.append(th);continue;}
  let number=null;
  for(const [i,value] of values.entries()){
   const cell=row.insertCell(),label=labels?.[i]||'';
   if(billColumns.test(label)||!labels&&i===0){number=billCell(cell,value,to);continue;}
   for(const [j,text] of String(value??'').split('\n').entries()){
    const line=node('div');if(peopleColumns.test(label)&&text)line.append(person(text,to,/Sponsor/.test(label)?sponsorChamber(number||values[labels.indexOf('Bill')],j):''));else linked(line,text,to,{bills:/Action|Motion|Synopsis/.test(label)});if(/Sponsor/.test(label))sponsorLine(cell,line,j,text);cell.append(line);
   }
   if(/^(?:Date|Date In|Date Out|Effective|Amendment Date|Vote|Chamber|Last Action Date)$/.test(label))cell.className='report-tight';
  }
 }
 return wrapTable(table);
}
function actionTable(rows,to){
 const table=node('table','','report-actions'),body=table.createTBody();
 for(const [,date,chamber,text] of rows){const row=body.insertRow();const d=row.insertCell();d.textContent=date.replace(/^(\w+) (\d\d) (\d\d)$/,(m,a,b,c)=>a+' '+Number(b)+', 20'+c);row.insertCell().textContent=({H:'House',S:'Senate'})[chamber]||'';linked(row.insertCell(),text,to,{bills:false});}
 return table;
}
function synopsis(b,to,opened=false){
 const out=node(opened?'div':'article','','report-bill'),title=node('h3'),m=b.n.match(/^([A-Z]+)(\d+)$/),href=to.bill(m[1],m[2]);
 title.append(href?link(b.n,href):b.n);if(b.x)title.append(' · ',link('Public Act '+b.x,to.act(b.x)));if(!opened)out.append(title);
 for(const s of b.s)out.append(node('p',s,'report-sponsors'));
 const actions=b.b.filter(x=>x[0]==='a');let citations=null,reference='';
 for(const [kind,text] of b.b){
  if(kind==='a')continue;
  if(kind==='c'){if(!citations){citations=node('p','','report-citations');out.append(citations);}else citations.append(node('br'));citations.append(text);continue;}
  // ILGA repeats 'Adds reference to:' before every citation; once above the list is enough.
  if(kind==='r'&&text===reference)continue;
  citations=null;reference=kind==='r'?text:'';
  if(kind==='h')out.append(node('h4',text));else if(kind==='r')out.append(node('p',text,'report-reference'));else out.append(linked(node('p'),text.replace(/([A-Za-z])- (?!(?:and|or|nor|to)\b)(?=[a-z])/g,'$1-'),to,{bills:false}));
 }
 if(actions.length){
  const last=node('p','','report-last');const recent=actions.at(-1),date=actions.findLast(a=>a[1])?.[1]||'';
  if(actions.length<4)out.append(actionTable(actions,to));
  else{last.append(node('strong','Last action: '),date.replace(/^(\w+) (\d\d) (\d\d)$/,(x,a,d,y)=>a+' '+Number(d)+', 20'+y)+' · ');linked(last,recent[3],to,{bills:false});out.append(last);
   const all=node('details');all.append(node('summary','All actions ('+actions.length+')'));all.addEventListener('toggle',()=>{if(all.open&&!all.querySelector('table'))all.append(actionTable(actions,to));});out.append(all);}
 }
 return out;
}
// One line for each bill, which opens to the bill's synopsis.
function openingList(rows,to,loadBill){
 const out=node('div','','report-opening'),head=node('div','','report-opening-head');for(const l of ['','Bill','Short Title','Sponsors'])head.append(node('span',l));out.append(head);
 for(const [number,title,names] of rows){
  const item=node('details','','report-line'),line=node('summary'),bill=node('span'),people=node('span','','bill-sponsors');
  billCell(bill,number,to);
  for(const [i,name] of names.split('\n').entries())if(name){const row=node('span');row.append(person(name,to,sponsorChamber(number,i)));sponsorLine(people,row,i,name);people.append(row);}
  line.append(bill,node('span',title),people);item.append(line);
  const body=node('div');item.append(body);
  item.addEventListener('toggle',async()=>{
   if(!item.open||body.dataset.state)return;body.dataset.state='loading';body.textContent='Loading…';
   try{body.replaceChildren(synopsis(await loadBill(number),to,true));}
   catch{delete body.dataset.state;const retry=node('button','Retry');retry.type='button';retry.onclick=()=>item.dispatchEvent(new Event('toggle'));body.replaceChildren('This synopsis is temporarily unavailable. ',retry);}
  });
  out.append(item);
 }
 return out;
}
function drawBlocks(data,to,loadBill){
 const out=document.createDocumentFragment();let painted=false;
 for(const b of data.blocks){
  if(b.k==='head'){const h=node('h2','','bar'),href=to.member(b.text);h.append(href?link(b.text,href):b.text);out.append(h);}
  else if(b.k==='note')out.append(node('p',b.text,'notes'));
  else if(b.k==='pre')out.append(node('pre',b.text,'report-pre'));
  else if(b.k==='syn')out.append(synopsis(b,to));
  else if(b.k==='open')out.append(openingList(b.rows,to,loadBill));
  else if(b.k==='bills'){if(to.current&&!painted){painted=true;out.append(legend());}out.append(billTable(b.rows,to));}
  else out.append(plainTable(b,to));
 }
 return out;
}
function partPicker(data,go){
 const nav=node('div','','archive-controls report-parts'),select=node('select'),groups=new Map();select.setAttribute('aria-label','Section of this report');
 for(const [i,p] of data.parts.entries()){
  const option=new Option(p.l+(p.n?' ('+p.n.toLocaleString('en-US')+')':''),String(i),false,i===data.part);
  if(p.g){if(!groups.has(p.g)){const g=node('optgroup');g.label=p.g;groups.set(p.g,g);select.append(g);}groups.get(p.g).append(option);}else select.append(option);
 }
 select.onchange=()=>go(Number(select.value));
 const step=(label,i)=>{const b=node('button',label);b.type='button';b.disabled=i<0||i>=data.parts.length;b.onclick=()=>go(i);return b;};
 nav.append(step('Previous',data.part-1),select,step('Next',data.part+1));
 if(data.parts.some(p=>p.r)){
  const form=node('form'),input=node('input'),button=node('button','Go'),hint=node('span','','notes');input.placeholder='HB 1234';input.size=9;button.type='submit';hint.setAttribute('role','status');
  form.append(field('Bill',input),button,hint);form.className='report-jump';
  form.onsubmit=e=>{e.preventDefault();const m=input.value.trim().toUpperCase().match(/^([A-Z]+)\s*0*(\d+)$/),at=m?data.parts.findIndex(p=>p.r&&p.r[0]===m[1]&&p.r[1]<=Number(m[2])&&Number(m[2])<=p.r[2]):-1;
   if(at<0){hint.textContent=m?'Not in this report.':'Enter a bill number, such as HB 1234.';return;}go(at,m[1]+m[2].padStart(4,'0'));};
  nav.append(form);
 }
 return nav;
}
function filterBox(content){
 const box=node('div','','archive-controls'),input=node('input'),count=node('span','','notes');input.type='search';count.setAttribute('role','status');
 box.append(field('Find in this list',input),count);
 const items=[...content.querySelectorAll('tbody>tr,.report-bill,.report-line')].filter(el=>!el.closest('.report-actions')&&!el.closest('.report-line>div'));
 if(items.length<8)return null;
 let timer;input.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>{const words=input.value.toLowerCase().split(/\s+/).filter(Boolean);let n=0;for(const el of items){const ok=words.every(w=>(el._words||=el.textContent.toLowerCase()).includes(w));el.hidden=!ok;if(ok)n++;}
  for(const table of content.querySelectorAll('.table-scroll'))table.hidden=words.length>0&&!table.querySelector('tbody>tr:not([hidden])');
  count.textContent=words.length?n+' of '+items.length:'';},120);};
 return box;
}
async function showReport({body,title,status,ga,params}){
 const id=params.get('report'),historical=ga<104,known=historical?archivedReports.find(r=>r[0]===id):reportById(id);
 if(!known||historical&&ga<firstArchivedReports){status.textContent='This report is not available for this assembly.';return;}
 const report=historical?{id,title:known[1]}:known,name=yearLabels(report.title,ga);
 title.textContent=name;document.title=name+' · OGILGA';
 const controls=node('div'),content=node('div','','report-content');body.append(controls,content);
 const by=historical||report.file||report.inquiry?null:report.by,q=Object.fromEntries(['year','date','end'].filter(k=>params.has(k)).map(k=>[k,params.get(k)]));
 const defaults=historical?{}:startQuery(report,ga);if(by)for(const k of ['year','date','end'])if(defaults[k]&&!q[k])q[k]=defaults[k];
 const open=next=>location.assign(query(ga,{report:id,...next}));
 if(by==='year'){const s=yearSelect(q.year,ga);s.onchange=()=>open({year:s.value});const c=node('div','','archive-controls');c.append(field('Year',s));controls.append(c);}
 else if(by){
  const form=node('form','','archive-controls'),a=dateInput(q.date,ga,'date'),b=by==='range'?dateInput(q.end,ga,'end'):null,go=node('button','Go');go.type='submit';
  if(b)form.append(field('From',a),field('to',b),go);else form.append(field('Date',a),go);
  if(!b){for(const [label,n] of [['Previous day',-1],['Next day',1]]){const d=shiftDay(q.date,n);if(d>=firstDay(ga)&&d<=lastDay(ga))form.append(link(label,query(ga,{report:id,date:d})));}}
  form.onsubmit=e=>{e.preventDefault();if(b&&b.value<a.value){b.setCustomValidity('The end date is before the start date.');b.reportValidity();b.setCustomValidity('');return;}open({date:a.value,...(b?{end:b.value}:{})});};controls.append(form);
 }
 let turn=0;
 async function load(part,bill){
  const mine=++turn;status.textContent='Loading…';content.setAttribute('aria-busy','true');
  try{
   const ask={ga,report:id,...q,...(part!==null?{part}:{})},url=apiBase+'report?'+new URLSearchParams(ask);
   let r=await fetch(url,{signal:AbortSignal.timeout(40000)});if([502,504].includes(r.status)){await new Promise(done=>setTimeout(done,800));r=await fetch(url,{signal:AbortSignal.timeout(40000)});}
   if(mine!==turn)return;
   if(r.status===404||r.status===503){
    content.replaceChildren(node('p',historicalAssembly(ga)?'This report is not available.':'ILGA has not issued this report for the '+ga+'th General Assembly yet.'));
    if(!historical&&ga>104)content.append(link('See the '+(ga-1)+'th General Assembly’s reports','?view=reports&ga='+(ga-1)));status.textContent='';return;
   }
   if(!r.ok)throw Error('Report unavailable');
   const data=await r.json();if(mine!==turn)return;
   const named=b=>['bills','open','head'].includes(b.k)||b.head?.some(h=>peopleColumns.test(h)),index=ga===currentAssembly()&&data.blocks.some(named)?await sponsorsReady():null;if(mine!==turn)return;
   const loadBill=async number=>{const r=await fetch(apiBase+'report?'+new URLSearchParams({ga,report:id,bill:number}),{signal:AbortSignal.timeout(40000)});if(!r.ok)throw Error('Synopsis unavailable');const found=(await r.json()).blocks.find(b=>b.k==='syn');if(!found)throw Error('Synopsis unavailable');return found;};
   const to=context(data,ga,index?.sponsorMembers()),fragment=drawBlocks(data,to,loadBill);
   content.replaceChildren();
   if(data.empty)content.append(node('p',by==='date'?'Nothing is listed for '+longDate(q.date)+'.':by==='range'?'Nothing is listed for these dates.':'ILGA lists nothing in this report right now.'));
   if(data.totals)content.append(node('p',data.totals,'notes'));
   const drawn=node('div');drawn.append(fragment);
   if(data.parts?.length>1){const go=(n,b)=>{const next=new URL(location.href);next.searchParams.set('part',n);history.pushState(null,'',next);void load(n,b);};content.append(partPicker(data,go));if(data.blocks[0]?.k!=='head')content.append(bar(data.parts[data.part].l));}
   const filter=filterBox(drawn);if(filter)content.append(filter);
   content.append(drawn);
   if(ga<currentAssembly()){void archiveStatuses(ga);void colorArchiveBills(drawn,ga);}
   const issued=node('p','','record-source');if(data.issued)issued.append('Issued by ILGA '+data.issued+'. ');issued.append(link('Official source',data.source));content.append(issued);
   status.replaceChildren(timestamp(data));
   if(bill){const heading=[...drawn.querySelectorAll('a')].find(a=>a.textContent===bill);heading?.closest('article,tr')?.scrollIntoView({block:'start'});heading?.focus({preventScroll:true});}
  }catch{
   if(mine!==turn)return;const retry=node('button','Retry');retry.type='button';retry.onclick=()=>load(part,bill);status.replaceChildren('This report is temporarily unavailable. ',retry);
  }finally{if(mine===turn)content.removeAttribute('aria-busy');}
 }
 const partOf=()=>{const p=new URLSearchParams(location.search).get('part');return /^\d{1,4}$/.test(p||'')?Number(p):null;};
 addEventListener('popstate',()=>void load(partOf()));
 await load(partOf());
}
export async function mountReports(root,params){
 const asked=Number(params.get('ga')||currentAssembly()),ga=Number.isInteger(asked)&&asked>=77&&asked<=currentAssembly()?asked:currentAssembly();
 const nav=root.querySelector('nav'),title=root.querySelector('h1'),status=root.querySelector('[role=status]'),body=root.querySelector('.chamber-content');
 body.className='chamber-content reports-content';body.replaceChildren();status.replaceChildren();
 const assembly=assemblyFor(ga),name=assembly?.label.replace(/ \(.*/,'')||ga+'th General Assembly';
 if(historicalAssembly(ga)){
  document.documentElement.dataset.archive=String(ga);
  document.querySelector('.mast-edition').replaceChildren(node('span',name),node('span',assembly.years+' · Historical'));
  const warning=node('div','','archive-warning');warning.setAttribute('role','note');warning.append(node('strong','Historical archive · '+assembly.label),link('Go to the current assembly','./'));document.querySelector('.mast').after(warning);
  nav.replaceChildren(link('Assembly home',archiveHref(ga)),' / ',link('Change assembly','?view=assemblies'));
 }else nav.replaceChildren(link('Home','./'));
 if(params.get('report')){nav.append(' / ',link('Legislative Reports',query(ga,{})));await showReport({body,title,status,ga,params});return;}
 title.textContent='Legislative Reports';document.title='Legislative Reports · OGILGA';
 if(ga>=104)reportList(body,ga);else archivedList(body,ga);
}
