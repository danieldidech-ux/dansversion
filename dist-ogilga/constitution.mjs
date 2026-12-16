import {apiBase} from './api-url.mjs?v=78045a51d3cf';
import {showSavedPage} from './saved-pages.mjs?v=78045a51d3cf';
const clean=s=>(s||'').replace(/\s+/g,' ').trim();
const node=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text||''});
const href=page=>'?'+new URLSearchParams({view:'constitution',...(page==='conmain.htm'?{}:{page})});
function target(raw,base){try{const u=new URL(raw,base),page=u.pathname.split('/').at(-1);return ['ilga.gov','www.ilga.gov','lrb.ilga.gov'].includes(u.hostname)&&/^con[a-z0-9]{1,24}\.html?$/i.test(page)?page:null;}catch{return null;}}
function link(text,url){return Object.assign(node('a',text),{href:url});}
function plainCopy(source,base){
 if(source.nodeType===Node.TEXT_NODE)return document.createTextNode(source.textContent);
 if(source.nodeType!==Node.ELEMENT_NODE||['SCRIPT','STYLE','NOSCRIPT'].includes(source.tagName))return document.createDocumentFragment();
 if(source.tagName==='A'){try{const u=new URL(source.getAttribute('href'),base);if(u.protocol==='https:'&&['ilga.gov','www.ilga.gov','lrb.ilga.gov'].includes(u.hostname)){const dest=target(u.href,base);return link(clean(source.textContent),dest?href(dest):u.href);}}catch{}}
 const allowed=['P','BR','STRONG','B','EM','I','U','SUP','SUB','UL','OL','LI','TABLE','TBODY','THEAD','TR','TD','TH'];
 const out=allowed.includes(source.tagName)?document.createElement(source.tagName.toLowerCase()):document.createDocumentFragment();
 for(const child of source.childNodes)out.append(plainCopy(child,base));return out;
}
export async function mountConstitution(root,params){
 const page=params.get('page')||'conmain.htm',body=root.querySelector('.constitution-body'),status=root.querySelector('[role=status]'),heading=root.querySelector('h1');
 root.querySelector('button').onclick=()=>window.print();
 if(page!=='conmain.htm')root.querySelector('.crumbs').append(' / ',link('Illinois Constitution',href('conmain.htm')));
 async function load(){await showSavedPage({params,url:apiBase+'constitution?'+params,root:body,render(data){
  const template=document.createElement('template');template.innerHTML=data.markup;const doc=template.content,fragment=document.createDocumentFragment();
  const headings=[...doc.querySelectorAll('h4')].map(h=>clean(h.textContent));
  const title=page==='conmain.htm'?'Illinois Constitution':page==='conent.htm'?'Illinois Constitution — Full Text':page==='conampro.htm'?'Amendments and Conventions Proposed':headings.join(' — ')||'Illinois Constitution';
  heading.textContent=title;document.title=title+' · OGILGA';
  if(page==='conmain.htm'){
   fragment.append(node('p',headings[0]||'Constitution of the State of Illinois'));
   const links=new Map();for(const a of doc.querySelectorAll('a[href]')){const dest=target(a.getAttribute('href'),data.officialUrl);if(dest&&dest!==page)links.set(dest,clean(a.textContent));}
   const order=key=>key==='conp.htm'?0:/^con\d+\.htm$/.test(key)?Number(key.match(/\d+/)[0]):({ 'contrans.htm':15,'conampro.htm':16,'conent.htm':17 }[key]||18);
   const list=node('ul');list.className='statute-index';for(const [dest,label] of [...links].sort((a,b)=>order(a[0])-order(b[0]))){const li=node('li');li.append(link(label,href(dest)));list.append(li);}fragment.append(list);
  }else{
   const text=node('div');text.className='statute-text constitution-text';const toc=node('details');toc.className='statute-toc';const list=node('ul');list.className='statute-index';let count=0;
   for(const pre of doc.querySelectorAll(page==='conent.htm'?'h4,pre':'pre')){
    if(pre.tagName==='H4'){const h=node('h2',clean(pre.textContent));h.className='bar';text.append(h);continue;}
    const raw=pre.textContent.replace(/\r\n?/g,'\n').trim();
    const pieces=raw.split(/(?=^SECTION\s+\d+[A-Z]?\.)/m);
    for(const piece of pieces){if(!piece.trim())continue;const lines=piece.trim().split('\n');const section=/^SECTION\s+(\d+[A-Z]?)\.\s*(.*)$/.exec(lines[0]);
     const block=node('section');if(section){count++;const h=node('h2',clean(lines.shift()));h.className='bar';h.id='constitution-section-'+section[1]+'-'+count;block.append(h);const li=node('li');li.append(link(h.textContent,href(page)+'#'+h.id));list.append(li);}
     for(const paragraph of lines.join('\n').split(/\n\s*\n/)){if(paragraph.trim())block.append(node('p',clean(paragraph)));}text.append(block);
    }
   }
   if(!text.textContent.trim()){
    for(const child of doc.childNodes){if(child.nodeType===Node.ELEMENT_NODE&&['CENTER','H2','H4','HR'].includes(child.tagName))continue;text.append(plainCopy(child,data.officialUrl));}
   }
   if(!text.textContent.trim())throw Error('Constitution text unavailable');
   if(count){toc.append(node('summary','Sections in this article ('+count+')'),list);fragment.append(toc);}fragment.append(text);
   const nav=node('nav');nav.className='rangeNav';nav.setAttribute('aria-label','Constitution articles');const seen=new Set();
   for(const a of doc.querySelectorAll('a[href]')){const dest=target(a.getAttribute('href'),data.officialUrl);if(!dest||dest===page||seen.has(dest))continue;seen.add(dest);const label=clean(a.textContent).replace(/^to /i,'');nav.append(link(label,href(dest)));}fragment.append(nav);
  }
  body.replaceChildren(fragment);status.replaceChildren(link('Official ILGA source',data.officialUrl));
  requestAnimationFrame(()=>{if(location.hash)document.getElementById(location.hash.slice(1))?.scrollIntoView();else if(history.state?.constitutionPlace){const saved=history.state.constitutionPlace;scrollTo(0,saved.top);[...body.querySelectorAll('a')].find(a=>a.href===saved.href)?.focus({preventScroll:true});}});
 },onError(){const retry=node('button','Retry');retry.onclick=load;status.replaceChildren('Could not load this Constitution page. ',retry);}});}
 body.addEventListener('click',e=>{const a=e.target.closest('a');if(a)history.replaceState({...history.state,constitutionPlace:{top:scrollY,href:a.href}},'');});
 await load();
}
