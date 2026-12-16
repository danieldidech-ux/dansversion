import {assemblyFor} from './assemblies.mjs?v=78045a51d3cf';
import {preservedImage,preservedBook,appendPreservedPage} from './bluebook-library.mjs?v=78045a51d3cf';
// Factual rosters transcribed from the State Library's historical Blue Books.
// A Blue Book is a dated publication, not a claim to capture every later vacancy.
const editions=new Set(Array.from({length:16},(_,i)=>77+i)),pending=new Map();
const node=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const link=(text,href)=>Object.assign(node('a',text),{href});
const source=id=>'https://www.idaillinois.org/digital/collection/bb/id/'+id+'/';
export function blueBookRoute(ga,path){return editions.has(Number(ga))&&/^\/(House|Senate)\/Members(?:\/List|\/Pictures|\/BlueBook\/[a-z0-9-]+)?\/?$/i.test(path);}
export function blueBookData(ga){if(!editions.has(Number(ga)))return Promise.resolve(null);if(!pending.has(ga))pending.set(ga,fetch(new URL('./bluebooks/'+ga+'.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('Blue Book unavailable');return r.json();}).catch(e=>{pending.delete(ga);throw e;}));return pending.get(ga);}
export async function showBlueBook(body,title,ga,path,href){
 const data=await blueBookData(ga),chamber=path.split('/')[1],members=data.members[chamber],id=path.split('/BlueBook/')[1];
 if(!members)throw Error('Invalid chamber');body.replaceChildren();
 const citation=node('p');citation.className='notes';citation.append('Source: ',link('Illinois Blue Book, '+data.edition,source(data.bookId)),'. Illinois Secretary of State; digitized by the Illinois State Library.');
 if(id){
  const member=members.find(m=>m.id===id);if(!member)throw Error('Unknown historical member');
  title.textContent=member.name+' · '+assemblyFor(ga).label;
  const back=link('Back to '+chamber+' members',href(ga,'/'+chamber+'/Members/List'));body.append(back);
  body.append(node('p',(chamber==='Senate'?'Senator':'Representative')+' · District '+member.district+' · '+member.party));
  if(member.note)body.append(node('p',member.note));
  body.append(node('p',data.coverage),citation);
  if(!member.bioId){const book=await preservedBook(ga),normalize=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim(),tokens=normalize(member.name).split(' ').filter(t=>t.length>2&&!['mrs','jr','sr'].includes(t));const matches=book.pages.filter(p=>p.id!==String(member.rosterId)&&tokens.every(t=>normalize(p.text).includes(t)));const heading=node('h2','Preserved Blue Book references');heading.className='bar';body.append(heading);const refs=node('ul');for(const p of matches){const li=node('li');li.append(link(p.label,href(ga,'/Reports/BlueBook/'+p.id)));refs.append(li);}body.append(refs,link('Search this Blue Book',href(ga,'/Reports/BlueBook')+'&bookSearch='+encodeURIComponent(member.sortName.split(',')[0])));const roster=book.pages.find(p=>p.id===String(member.rosterId));if(roster){const h=node('h2','Published roster · page '+member.rosterPage);h.className='bar';body.append(h);appendPreservedPage(body,roster,ga);}}
  if(member.bioId){
   const h=node('h2','Blue Book biography · page '+member.bioPage);h.className='bar';body.append(h);
   const attribution=node('p');attribution.append(link('Open saved biography page',href(ga,'/Reports/BlueBook/'+member.bioId)));body.append(attribution);
   const img=node('img');img.className='bluebook-page';img.alt='Original Blue Book biography page '+member.bioPage+' including '+member.name;img.src=preservedImage(ga,member.bioId);img.width=682;img.height=1024;img.onerror=()=>{attribution.prepend('The saved scan could not be loaded. ');};body.append(img);
  }
 }else{
  title.textContent=chamber+' Members · '+assemblyFor(ga).label;
  const note=node('p',data.coverage);note.className='notes';body.append(note);
  const controls=node('div');controls.className='archive-controls';
  const filter=node('input');filter.type='search';filter.placeholder='Filter members';filter.setAttribute('aria-label','Filter members');
  const label=node('label','Sort by '),sort=node('select');sort.setAttribute('aria-label','Sort members');for(const [value,text]of [['name','Last name'],['district','District']]){const o=node('option',text);o.value=value;sort.append(o);}label.append(sort);controls.append(filter,label);
  const table=node('table');table.className='list';const head=table.createTHead().insertRow();for(const text of ['Member','District','Party']){const th=node('th',text);th.scope='col';head.append(th);}const rows=table.createTBody();
  const saved=history.state?.archiveDirectory||{};filter.value=saved.filter||'';sort.value=saved.sort||'name';
  const draw=()=>{rows.replaceChildren();const selected=members.filter(m=>(m.name+' '+m.district+' '+m.party).toLowerCase().includes(filter.value.toLowerCase())).sort((a,b)=>(sort.value==='district'?a.district-b.district:0)||a.sortName.localeCompare(b.sortName));for(const m of selected){const row=rows.insertRow();row.insertCell().append(link(m.name,href(ga,'/'+chamber+'/Members/BlueBook/'+m.id)));row.insertCell().textContent=m.district;row.insertCell().textContent=m.party;}history.replaceState({...history.state,archiveDirectory:{filter:filter.value,sort:sort.value}},'');};filter.oninput=sort.onchange=draw;draw();
  body.append(controls,table,citation,link('Browse all preserved Blue Book pages',href(ga,'/Reports/BlueBook')));
  if(Number(ga)<=82){const sources=node('p');sources.className='notes';sources.append('Published roster: ');const rosterPages=[...new Map(members.map(m=>[m.rosterId,m.rosterPage])).entries()];for(const [i,[id,page]]of rosterPages.entries()){if(i)sources.append(' · ');sources.append(link('page '+page,href(ga,'/Reports/BlueBook/'+id)));}body.append(sources);}
 }
 document.title=title.textContent+' · OGILGA';
}
