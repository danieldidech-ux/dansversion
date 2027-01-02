// This session's bills that name a section of the statutes, folded under that section's citation.
// A section no bill names shows nothing. The lists are built by scripts/build-statute-bills.mjs
// and follow the General Assembly, so a new one starts over with its own first bills.
import {apiBase} from './api-url.mjs';
import {currentAssembly} from './assembly-lifecycle.mjs';
import {billUrl} from './bill-url.mjs';
import {paintBill} from './bill-rows.mjs';
import {namesThis,readCitation} from './statute-index.mjs';

const FIRST=5;
const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
const answers=new Map();
function ask(query){
 if(!answers.has(query))answers.set(query,fetch(apiBase+'statute-bills?'+query,{signal:AbortSignal.timeout(20000)}).then(r=>{if(!r.ok)throw Error('Unavailable');return r.json();}).catch(e=>{answers.delete(query);throw e;}));
 return answers.get(query);
}
// The section "Act" stands for the whole act.
const query=(act,section)=>new URLSearchParams({ga:currentAssembly(),act,...(section?{section}:{})}).toString();

// Each section printed on the page: where it is first cited, and all of its text, since a section
// with two versions in force is printed twice.
function sectionsOn(text){
 const found=new Map();let current=null;
 for(const code of text.querySelectorAll('code')){
  const words=code.textContent.replace(/\s+/g,' ').trim(),c=/^\(\d+ ILCS [^()]+\/[^()]+\)$/i.test(words)?readCitation(words):null;
  if(!c){if(current)current.text+=' '+words;continue;}
  current=found.get(c.cite);if(!current)found.set(c.cite,current={...c,code,text:''});
 }
 return [...found.values()];
}
function billRow(b){
 const row=make('tr'),type=b.number.match(/^[A-Z]+/)[0],link=make('a',b.number);row.dataset.bill=b.number;
 link.href=billUrl(type,b.number.slice(type.length));
 row.insertCell().append(link);
 const title=row.insertCell();title.append(b.title);
 // A bill that became law has already done what the others propose.
 const does={rep:b.act?'Repealed this section':'Would repeal this section',new:'Added this section'}[b.kind];
 if(does)title.append(make('span',does,'statute-bills-kind'));
 row.insertCell().className='bill-sponsors';
 const last=row.insertCell();
 if(b.date)last.append(Object.assign(make('time',new Date(b.date+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC'})),{dateTime:b.date}),' ');
 last.append(b.action);
 paintBill(row,{number:b.number,summary:b.summary,retrievedAt:b.retrievedAt});
 return row;
}
function fill(body,bills){
 const table=make('table'),head=table.createTHead().insertRow(),rows=table.createTBody();
 for(const name of ['Bill','Short title','Sponsors','Last action'])head.append(Object.assign(make('th',name),{scope:'col'}));
 rows.append(...bills.slice(0,FIRST).map(billRow));body.replaceChildren(table);
 if(bills.length>FIRST){
  const all=make('button','Show all '+bills.length);all.type='button';
  all.onclick=()=>{const rest=bills.slice(FIRST).map(billRow);rows.append(...rest);all.remove();rest[0].querySelector('a').focus({preventScroll:true});};
  body.append(all);
 }
}
function fold(title,count,load){
 const box=make('details',null,'statute-bills'),body=make('div',null,'statute-bills-body');let started=false;
 box.append(make('summary',title+' ('+count+')'),body);
 async function open(){
  started=true;body.replaceChildren(make('p','Loading…'));
  try{fill(body,await load());}
  catch{const again=make('button','Try again');again.type='button';again.onclick=open;body.replaceChildren(make('p','Could not load these bills.'),again);}
 }
 box.addEventListener('toggle',()=>{if(box.open&&!started)void open();});
 return box;
}
const listed=(act,section,text)=>async()=>(await ask(query(act,section))).bills.filter(b=>namesThis([b.number,b.kind,b.act],text));

// The lists arrive after the text does. Whatever the reader is looking at stays where it is.
function holdPlace(text,change){
 const root=document.documentElement,at=scrollY>0?[...text.querySelectorAll('code')].find(c=>c.getBoundingClientRect().bottom>0):null,before=at?.getBoundingClientRect().top;
 const own=root.style.overflowAnchor;root.style.overflowAnchor='none';change();
 if(at)scrollBy(0,at.getBoundingClientRect().top-before);
 root.style.overflowAnchor=own;
}
function addFolds(text,act,sections,named){
 for(const s of sections){
  const bills=(named[s.section]||[]).filter(b=>namesThis(b,s.text));if(!bills.length)continue;
  let after=s.code;while(after.nextSibling&&after.tagName!=='BR')after=after.nextSibling;
  after.after(fold('Bills this session that list this section',bills.length,listed(act,s.section,s.text)));
 }
 // ILGA lists a bill that repeals a whole act under the act, not under each of its sections.
 const whole=(named.Act||[]).filter(([,kind])=>kind==='rep').length;
 if(whole)text.before(fold('Bills this session that would repeal this whole act',whole,async()=>(await ask(query(act,'Act'))).bills.filter(b=>b.kind==='rep').map(b=>({...b,kind:''}))));
}
// Lists already on hand go in at once, so a page redrawn with fresh text keeps its open ones.
const ready=new Map();
export function addStatuteBills(text){
 const acts=new Map();for(const s of sectionsOn(text))acts.set(s.act,[...(acts.get(s.act)||[]),s]);
 // One act to a page, apart from a few that print notes from several.
 return Promise.all([...acts].slice(0,3).map(async([act,sections])=>{
  const key=query(act);if(ready.has(key))return addFolds(text,act,sections,ready.get(key));
  try{ready.set(key,(await ask(key)).sections);}catch{return;}
  if(text.isConnected)holdPlace(text,()=>addFolds(text,act,sections,ready.get(key)));
 }));
}
