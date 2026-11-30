// Permanently captured legislative sections. No State Library fetch is needed to read them.
const cache=new Map();
const node=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const link=(text,href)=>Object.assign(node('a',text),{href});
export const hasBlueBook=ga=>(Number(ga)>=77&&Number(ga)<=98)||Number(ga)===100;
export const blueBookLibraryRoute=(ga,path)=>hasBlueBook(ga)&&/^\/Reports\/BlueBook(?:\/\d+)?\/?$/i.test(path);
export function preservedBook(ga){if(!hasBlueBook(ga))return Promise.resolve(null);if(!cache.has(ga))cache.set(ga,fetch(new URL('./bluebooks/'+ga+'-book.json',import.meta.url)).then(r=>{if(!r.ok)throw Error('Preserved Blue Book unavailable');return r.json();}).catch(e=>{cache.delete(ga);throw e;}));return cache.get(ga);}
export const preservedImage=(ga,id)=>new URL('./bluebooks/pages/'+ga+'/'+id+'.jpg',import.meta.url).href;
export function appendPreservedPage(body,page,ga){
 const actions=node('p');actions.className='archive-tools';const original=link('Open saved scan',preservedImage(ga,page.id));const print=node('button','Print / save PDF');print.type='button';print.onclick=()=>window.print();actions.append(original);if(page.pdf){actions.append(' · ',link('Download saved PDF',new URL('./bluebooks/'+page.pdf,import.meta.url).href));}actions.append(' · ',print,' · ',link('Original source',page.source));body.append(actions);
 const img=node('img');img.className='bluebook-page';img.src=preservedImage(ga,page.id);img.alt='Illinois Blue Book '+page.label;img.decoding='async';body.append(img);
 if(page.text){const details=node('details');details.className='bluebook-transcript';details.append(node('summary','Searchable transcript'),node('p','Machine-transcribed from the original page; scanning errors may occur.'));const text=node('div',page.text);text.className='bluebook-text';details.append(text);body.append(details);}
}
export async function showPreservedBook(body,title,ga,path,href,options={}){
 const book=await preservedBook(ga),pid=path.match(/\/BlueBook\/(\d+)/i)?.[1];body.replaceChildren();title.textContent=(options.chamber?options.chamber+' members · ':'')+'Illinois Blue Book · '+book.edition;
 body.append(node('p',book.coverage));const intro=node('p');intro.className='notes';intro.append('Preserved by OGILGA from the Illinois Secretary of State’s Blue Book. ',link('Source volume',book.source));body.append(intro);
 if(pid){
  const i=book.pages.findIndex(p=>p.id===pid);if(i<0)throw Error('Unknown Blue Book page');const p=book.pages[i];title.textContent=p.label+' · Illinois Blue Book '+book.edition;
  const nav=node('nav');nav.className='bluebook-nav';nav.setAttribute('aria-label','Blue Book pages');nav.append(link('All pages',href(ga,'/Reports/BlueBook')));if(i>0)nav.append(link('Previous page',href(ga,'/Reports/BlueBook/'+book.pages[i-1].id)));if(i+1<book.pages.length)nav.append(link('Next page',href(ga,'/Reports/BlueBook/'+book.pages[i+1].id)));body.append(nav);appendPreservedPage(body,p,ga);
 }else{
  if(options.chamber)body.append(node('p','Search a member’s name or browse the preserved roster and biography pages below.'));
  const form=node('form');form.className='archive-controls';const input=node('input');input.type='search';input.placeholder='Search names, districts, committees';input.setAttribute('aria-label','Search this Blue Book');input.value=new URLSearchParams(location.search).get('bookSearch')||'';
  const button=node('button','Search');button.type='submit';const section=node('select');section.setAttribute('aria-label','Blue Book section');const all=node('option','All legislative pages');all.value='';section.append(all);for(const s of new Set(book.pages.map(p=>p.section))){const o=node('option',s);o.value=s;section.append(o);}form.append(input,button,section);body.append(form);
  const count=node('p'),list=node('ol');list.className='bluebook-results';count.setAttribute('role','status');body.append(count,list);
  const draw=()=>{const q=input.value.trim().toLocaleLowerCase(),terms=q.split(/\s+/).filter(Boolean);const pages=book.pages.filter(p=>(!section.value||p.section===section.value)&&terms.every(t=>(p.text+' '+p.label+' '+p.section).toLocaleLowerCase().includes(t)));count.textContent=pages.length+' matching '+(pages.length===1?'page':'pages');list.replaceChildren();for(const p of pages){const li=node('li');li.append(link(p.label,href(ga,'/Reports/BlueBook/'+p.id)),node('span',' · '+p.section));if(q){const t=p.text.replace(/\s+/g,' '),pos=t.toLowerCase().indexOf(terms[0]),start=Math.max(0,pos-65);li.append(node('p',(start?'…':'')+t.slice(start,start+240)+'…'));}list.append(li);}const u=new URL(location.href);if(q)u.searchParams.set('bookSearch',input.value);else u.searchParams.delete('bookSearch');history.replaceState(history.state,'',u);};form.onsubmit=e=>{e.preventDefault();draw();};input.oninput=draw;section.onchange=draw;draw();
 }
 document.title=title.textContent+' · OGILGA';
}
