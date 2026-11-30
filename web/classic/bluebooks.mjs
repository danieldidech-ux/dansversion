// Factual rosters transcribed from the State Library's historical Blue Books.
// A Blue Book is a dated publication, not a claim to capture every later vacancy.
const editions=new Set([77]),pending=new Map();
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
  title.textContent=member.name+' · '+ga+'th General Assembly';
  const back=link('Back to '+chamber+' members',href(ga,'/'+chamber+'/Members/List'));body.append(back);
  body.append(node('p',(chamber==='Senate'?'Senator':'Representative')+' · District '+member.district+' · '+member.party));
  if(member.note)body.append(node('p',member.note));
  body.append(node('p',data.coverage),citation);
  if(member.bioId){
   const h=node('h2','Blue Book biography · page '+member.bioPage);h.className='bar';body.append(h);
   const attribution=node('p');attribution.append(link('View the original biography and transcript',source(member.bioId)));body.append(attribution);
   const img=node('img');img.className='bluebook-page';img.alt='Original Blue Book biography page '+member.bioPage+' including '+member.name;img.src='https://www.idaillinois.org/digital/api/collection/bb/id/'+member.bioId+'/download';img.width=682;img.height=1024;img.onerror=()=>{img.remove();attribution.prepend('The scanned page could not be loaded. ');};body.append(img);
  }
 }else{
  title.textContent=chamber+' Members · '+ga+'th General Assembly ('+data.edition+')';
  const note=node('p',data.coverage);note.className='notes';body.append(note);
  const controls=node('div');controls.className='archive-controls';
  const filter=node('input');filter.type='search';filter.placeholder='Filter members';filter.setAttribute('aria-label','Filter members');
  const label=node('label','Sort by '),sort=node('select');sort.setAttribute('aria-label','Sort members');for(const [value,text]of [['name','Last name'],['district','District']]){const o=node('option',text);o.value=value;sort.append(o);}label.append(sort);controls.append(filter,label);
  const table=node('table');table.className='list';const head=table.createTHead().insertRow();for(const text of ['Member','District','Party']){const th=node('th',text);th.scope='col';head.append(th);}const rows=table.createTBody();
  const saved=history.state?.archiveDirectory||{};filter.value=saved.filter||'';sort.value=saved.sort||'name';
  const draw=()=>{rows.replaceChildren();const selected=members.filter(m=>(m.name+' '+m.district+' '+m.party).toLowerCase().includes(filter.value.toLowerCase())).sort((a,b)=>(sort.value==='district'?a.district-b.district:0)||a.sortName.localeCompare(b.sortName));for(const m of selected){const row=rows.insertRow();row.insertCell().append(link(m.name,href(ga,'/'+chamber+'/Members/BlueBook/'+m.id)));row.insertCell().textContent=m.district;row.insertCell().textContent=m.party;}history.replaceState({...history.state,archiveDirectory:{filter:filter.value,sort:sort.value}},'');};filter.oninput=sort.onchange=draw;draw();
  body.append(controls,table,citation);
  const sources=node('p');sources.className='notes';sources.append('Published roster: ',link('page 127',source(33505)));if(chamber==='House')sources.append(' · ',link('page 128',source(33506)),'. Michael J. Madigan is included from his ',link('biography on page 228',source(33606)),'.');body.append(sources);
 }
 document.title=title.textContent+' · OGILGA';
}
