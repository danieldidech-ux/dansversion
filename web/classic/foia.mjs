import {foia} from './foia-data.mjs';

const node=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text||''});
function bar(label){const title=node('h2',label);title.className='bar';return title;}
// Links in the data are either this site's own views or mailto addresses.
function inline(out,value){
 for(const part of [].concat(value||[])){
  if(typeof part==='string'){out.append(part);continue;}
  const a=node('a',part.text);a.href=part.href;out.append(a);
 }
 return out;
}
function block([kind,...rest]){
 if(kind==='p')return inline(node('p'),rest[0]);
 if(kind==='h')return node('h3',rest[0]);
 if(kind==='ul'){const list=node('ul');for(const item of rest[0])list.append(inline(node('li'),item));return list;}
 if(kind==='table'){
  const [headers,rows]=rest,table=node('table'),head=table.createTHead().insertRow();
  for(const label of headers){const th=node('th',label);th.scope='col';head.append(th);}
  const body=table.createTBody();
  for(const row of rows){const tr=body.insertRow();for(const cell of row)inline(tr.insertCell(),cell);}
  return table;
 }
 throw Error('Unknown FOIA block '+kind);
}
export function renderFoia(chamber){
 const page=foia[chamber],out=document.createDocumentFragment();
 out.append(node('p',page.intro));
 for(const section of page.sections){
  if(section[0]==='details'){
   const [,summary,blocks]=section,details=node('details');
   details.append(node('summary',summary),...blocks.map(block));out.append(details);continue;
  }
  const [heading,blocks]=section,wrap=node('section');
  wrap.append(bar(heading),...blocks.map(block));out.append(wrap);
 }
 return out;
}
export function mountFoia(root,params){
 const chamber=params.get('chamber')==='Senate'?'Senate':'House',page=foia[chamber];
 const nav=root.querySelector('nav'),title=root.querySelector('h1'),status=root.querySelector('[role=status]');
 const body=root.querySelector('.chamber-content');body.className='chamber-content foia-content';
 const home=node('a','Home');home.href='./';nav.replaceChildren(home);
 title.textContent=page.title;document.title=page.title+' · OGILGA';
 const tabs=node('nav');tabs.setAttribute('aria-label','Choose chamber');
 for(const name of ['House','Senate']){const a=node('a',name);a.href='?view=foia&chamber='+name;if(name===chamber)a.setAttribute('aria-current','page');tabs.append(a);}
 const source=node('a',page.source.label);source.href=page.source.url;
 status.replaceChildren('From '+page.posted+'. Official source: ',source);
 body.replaceChildren(tabs,renderFoia(chamber));
}
