import {nativeBillUrl} from './bill-url.mjs';
import {paintBill,enrichBills,legend} from './bill-rows.mjs';
import {apiBase} from './api-url.mjs';
import {timestamp} from './reader-panels.mjs';

const clean=value=>(value||'').replace(/\s+/g,' ').trim();
const node=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text||''});
const href=query=>'?'+new URLSearchParams(query);
function link(label,url) {const a=node('a',label);a.href=url;return a;}
function bar(label) {const title=node('h2',label); title.className='bar'; return title;}
function official(raw,base) {
  if (!raw || raw.includes('<')) return null;
  let url;
  try {url=new URL(raw,base);} catch {return null;}
  return url.protocol==='https:' && /(^|\.)ilga\.gov$/i.test(url.hostname)?url:null;
}
function destination(url) {
  const bill=nativeBillUrl(url);
  if (bill) return bill;
  const member=url.pathname.match(/^\/(House|Senate)\/Members\/Details\/(\d+)\/?$/i);
  const committee=url.pathname.match(/^\/(House|Senate)\/Committees\/(Members(?:List)?|Bills|Hearings)\/(\d+)\/?$/i);
  const chamber=name=>name.toLowerCase()==='senate'?'Senate':'House';
  if (member) return href({view:'profile',chamber:chamber(member[1]),id:member[2]});
  if (committee) return href({view:'committees',chamber:chamber(committee[1]),id:committee[3],tab:({bills:'Bills',hearings:'Hearings'})[committee[2].toLowerCase()]||'MembersList'});
  return url.href;
}
function cellContents(out,source,base) {
  for (const child of source.childNodes) {
    if (child.nodeType===Node.TEXT_NODE) {out.append(child.textContent);continue;}
    if (child.nodeType!==Node.ELEMENT_NODE || child.matches('.d-none,script,style,button,[hidden]')) continue;
    if (child.tagName==='BR') {out.append(document.createElement('br'));continue;}
    const url=child.tagName==='A' && official(child.getAttribute('href'),base);
    if (url && clean(child.textContent)) out.append(link(clean(child.textContent),destination(url)));
    else cellContents(out,child,base);
  }
}
function copyTable(source,base,{directory=false}={}) {
  const table=document.createElement('table');
  const bills=[];
  const sponsorColumn=[...source.rows[0]?.cells||[]].findIndex(cell=>/sponsor/i.test(cell.textContent));
  for (const row of source.rows) {
    const out=table.insertRow();
    for (const cell of row.cells) {
      const td=document.createElement(cell.tagName.toLowerCase());
      if (cell.colSpan>1) td.colSpan=cell.colSpan;
      cellContents(td,cell,base);
      out.append(td);
    }
    const billLink=[...row.querySelectorAll('a[href]')].map(a=>official(a.getAttribute('href'),base)).find(url=>url && /^\/Legislation\/BillStatus\/?$/i.test(url.pathname));
    if (billLink) {
      const p=Object.fromEntries([...new URL(billLink.href).searchParams].map(([k,v])=>[k.toLowerCase(),v]));
      if(p.doctypeid && p.docnum && (!p.gaid || p.gaid==='18')) {
        const item={number:p.doctypeid.toUpperCase()+String(Number(p.docnum)).padStart(4,'0')};
        out.dataset.bill=item.number;
        const cell=sponsorColumn>=0?out.cells[sponsorColumn]:out.insertCell();
        cell.className='bill-sponsors';paintBill(out,item);bills.push(item);
      }
    }
    if (directory && out.cells.length>=4) {
      const url=official(row.cells[0].querySelector('a')?.getAttribute('href'),base);
      if (url) {
        const target=destination(url);
        if (target.startsWith('?')) {
          const p=new URLSearchParams(target.slice(1));p.set('tab','Bills');
          out.cells[3].replaceChildren(link('Bills',href(p)));
        }
      }
    }
  }
  const wrap=node('div');wrap.className='table-scroll';wrap.append(table);
  if(bills.length) {
    if(sponsorColumn<0 && table.rows[0]?.querySelector('th')) table.rows[0].append(node('th','Sponsors'));
    wrap.prepend(legend());
    // Start after insertion so every bill row can be updated in place.
    queueMicrotask(()=>void enrichBills(bills,table));
  }
  return wrap;
}
function tables(doc) {return [...doc.querySelectorAll('table')].filter(t=>t.rows.length);}
export function legislationGroups(doc,base) {
  const groups=new Map();
  for (const a of doc.querySelectorAll('a[href]')) {
    const url=official(a.getAttribute('href'),base);
    const type=url?.pathname.match(/^\/Legislation\/RegularSession\/([A-Z]+)$/i)?.[1].toUpperCase();
    if (!type) continue;
    if (!groups.has(type)) groups.set(type,{label:type,ranges:new Map()});
    const group=groups.get(type);
    const first=Number(url.searchParams.get('num1')),last=Number(url.searchParams.get('num2'));
    if (!first) {group.label=clean(a.textContent);continue;}
    if (last>=first) group.ranges.set(first,last);
  }
  if (!groups.size) throw Error('No legislation index');
  return groups;
}
function legislation(body,doc,base) {
  for (const [type,{label,ranges}] of legislationGroups(doc,base)) {
    body.append(bar(label));
    const grid=node('div');grid.className='range-grid';
    for (const [first,last] of ranges) {
      // Sparse order/message series sometimes span more than 100 numbers
      // in a single official link. Each displayed batch stays within 100.
      for (let n=first;n<=last;n+=100) {
        const end=Math.min(last,n+99);
        const text=String(n).padStart(4,'0')+'–'+String(end).padStart(4,'0');
        const a=link(text,href({view:'bills',type,first:n,last:end}));
        a.setAttribute('aria-label',type+' '+text);grid.append(a);
      }
    }
    body.append(grid.childElementCount?grid:node('p','No ranges listed.'));
  }
}
function rules(body,doc,base) {
  const list=node('ul');list.className='doc-list';
  const seen=new Set();
  for (const a of doc.querySelectorAll('a[href]')) {
    const url=official(a.getAttribute('href'),base);
    if (!url || !/\.pdf$/i.test(url.pathname) || seen.has(url.href)) continue;
    seen.add(url.href);
    const li=node('li');li.append(link(clean(a.textContent)+' (PDF)',url.href));list.append(li);
  }
  if (!list.childElementCount) throw Error('No rules documents');
  body.append(bar('Rules and amendments'),list);
}
function committees(body,doc,base,chamber,id,tab) {
  if (id) {
    const nav=node('nav');nav.setAttribute('aria-label','Committee records');
    for (const [key,label] of [['MembersList','Members'],['Hearings','Hearings'],['Bills','Bills']]) {
      if (tab===key) nav.append(node('strong',label));
      else nav.append(link(label,href({view:'committees',chamber,id,tab:key})));
    }
    body.append(nav);
  }
  const all=tables(doc);
  if (tab==='Hearings' && id) {
    const unique=new Set();
    for (const table of all) {
      const text=clean(table.textContent);
      if (!text || unique.has(text) || unique.size>=2) continue;
      body.append(bar(unique.size?'Previous hearings':'Scheduled hearings'),copyTable(table,base));unique.add(text);
    }
    if (!unique.size) body.append(node('p','No hearings listed.'));
    return;
  }
  const table=id && tab==='MembersList'?all.find(t=>t.querySelector('a[href*="/Members/Details/" i]') && t.rows[0]?.cells.length>=2):
    all.find(t=>t.rows[0]?.cells.length>=2);
  if (!table) {
    if (id) {body.append(node('p',tab==='Bills'?'No bills listed.':'No members listed.'));return;}
    throw Error('Committee list unavailable');
  }
  body.append(copyTable(table,base,{directory:!id}));
}
function committeeAssignments(source,base) {
  const header=[...source.rows[0].cells].map(cell=>clean(cell.textContent).toLowerCase());
  const codeIndex=header.indexOf('code');
  const nameIndex=header.indexOf('committee');
  if (codeIndex<0 || nameIndex<0) return copyTable(source,base);

  const groups=new Map();
  const chairIndex=header.findIndex(label=>label.startsWith('chair'));
  for (const row of [...source.rows].slice(1)) {
    const nameCell=row.cells[nameIndex], codeCell=row.cells[codeIndex];
    if (!nameCell || !codeCell) continue;
    const name=node('span');
    cellContents(name,nameCell,base);
    const code=clean(codeCell.textContent);
    const parentCode=code.split('-')[0].trim();
    const isChild=!!parentCode && parentCode!==code;
    const key=parentCode || clean(name.textContent);
    if (!groups.has(key)) groups.set(key,{parents:[],children:[]});
    const item=node('li');
    const line=node('div');line.className='assignment-line';
    name.className='assignment-name';
    line.append(name);
    const meta=node('div');meta.className='assignment-meta';
    if (code) meta.append(node('span',code));
    if (chairIndex>=0 && row.cells[chairIndex]) {
      const chair=node('span');
      cellContents(chair,row.cells[chairIndex],base);
      if (clean(chair.textContent)) {chair.prepend('Chair: ');meta.append(chair);}
    }
    for (const [index,cell] of [...row.cells].entries()) {
      if ([nameIndex,codeIndex,chairIndex].includes(index)) continue;
      const extra=node('span');cellContents(extra,cell,base);
      if (clean(extra.textContent)) meta.append(extra);
    }
    line.append(meta);item.append(line);
    groups.get(key)[isChild?'children':'parents'].push(item);
  }
  if (!groups.size) return copyTable(source,base);
  const list=node('ul');list.className='assignment-list';
  const ordered=[...groups.entries()].sort(([codeA,a],[codeB,b])=>{
    const title=group=>group.parents[0]?.querySelector('.assignment-name')?.textContent;
    return (title(a)||codeA).localeCompare(title(b)||codeB);
  });
  for (const [code,group] of ordered) {
    const parent=group.parents[0] || node('li','Parent committee ('+code+')');
    list.append(parent,...group.parents.slice(1));
    if (!group.children.length) continue;
    const children=node('ul');
    const parentName=clean(parent.querySelector('.assignment-name')?.textContent)||code;
    children.setAttribute('aria-label',parentName+' subcommittees');
    children.setAttribute('role','list');
    children.append(...group.children);
    parent.append(children);
  }
  list.setAttribute('role','list');
  const panel=node('div');
  panel.className='assignment-panel';
  const toggle=document.createElement('input');
  toggle.type='checkbox';
  toggle.id='assignment-details-toggle';
  const label=node('label','Show chairs and codes');
  label.htmlFor=toggle.id;
  panel.append(toggle,label,list);
  return panel;
}
function profile(body,doc,base,chamber,id,primary) {
  const card=doc.querySelector('.member-photo')?.parentElement || doc.querySelector('h5')?.parentElement;
  if (!card) throw Error('No profile');
  const photo=official(card.querySelector('img')?.getAttribute('src'),base);
  if (photo) {const img=document.createElement('img');img.src=photo.href;img.alt='';body.append(img);}
  for (const p of card.querySelectorAll('p')) body.append(node('p',clean(p.textContent)));
  const contact=[...doc.querySelectorAll('h3')].find(h=>clean(h.textContent)==='Member Details')?.parentElement;
  for (const row of contact?.querySelectorAll('.card-body > .row') || []) {
    const heading=row.querySelector('.fw-bold,h3'),details=row.querySelector('.col-sm-8,p');
    if (!heading || !details) continue;
    const label=clean(heading.textContent),block=node('section');
    block.append(bar(label.replace(/:$/,'')));
    const content=node('div');cellContents(content,details,base);block.append(content);body.append(block);
  }
  for (const [label,selector] of [['Committee assignments','#pane-Committees'],['Sponsored legislation','#pane-Bills']]) {
    const source=doc.querySelector(selector+' table') || tables(doc).find(t=>label==='Committee assignments'?/Committee\s+Code/i.test(clean(t.rows[0]?.textContent)):/Bill #/i.test(t.rows[0]?.textContent));
    const details=node('details');details.append(node('summary',label));
    if (label==='Sponsored legislation') {
      details.open=primary;
      details.append(link(primary?'Show all sponsored bills':'Show primary sponsorships',href({view:'profile',chamber,id,...(primary?{}:{primary:1})})));
    }
    if (selector==='#pane-Committees') {
      details.id='committee-assignments';
      details.open=location.hash==='#committee-assignments';
      details.append(source?committeeAssignments(source,base):node('p','None listed.'));
    } else details.append(source?copyTable(source,base):node('p','None listed.'));
    body.append(details);
  }
}
export async function mountChamber(root,params) {
  const view=params.get('view'),chamber=params.get('chamber')==='Senate'?'Senate':'House';
  const id=params.get('id'),tab=params.get('tab')||'MembersList';
  const body=root.querySelector('.chamber-content'),nav=root.querySelector('nav'),status=root.querySelector('[role=status]');
  nav.append(link('Home','./'));
  if (view==='profile') nav.append(' / ',link(chamber+' members',href({view:'members',chamber})));
  if (view==='committees' && id) nav.append(' / ',link(chamber+' committees',href({view,chamber})));
  const title=root.querySelector('h1');
  title.textContent=({legislation:'Bills & Resolutions',committees:chamber+' Committees',rules:chamber+' Rules',profile:chamber+' Member'})[view];
  async function load() {
    status.textContent='Checking ILGA…';
    try {
      const response=await fetch(apiBase+'chamber?'+params);
      if (!response.ok) throw Error('Official page unavailable');
      const data=await response.json();
      const template=document.createElement('template');template.innerHTML=data.markup;
      const doc=template.content, content=document.createDocumentFragment();
      const heading=[...doc.querySelectorAll('h2')].find(h=>/General Assembly/i.test(h.textContent));
      if (heading) title.textContent=clean(heading.textContent);
      document.title=title.textContent+' · OGILGA';
      if (view==='legislation') legislation(content,doc,data.officialUrl);
      if (view==='committees') committees(content,doc,data.officialUrl,chamber,id,tab);
      if (view==='rules') rules(content,doc,data.officialUrl);
      if (view==='profile') profile(content,doc,data.officialUrl,chamber,id,params.get('primary')==='1');
      body.replaceChildren(content);
      if (view==='profile' && location.hash==='#committee-assignments') body.querySelector('#committee-assignments')?.scrollIntoView();
      status.replaceChildren(timestamp(data),' · ',link('Official ILGA source',data.officialUrl));
      if (history.state?.chamberPlace) requestAnimationFrame(()=>{
        const place=history.state.chamberPlace;
        window.scrollTo(0,place.top);
        [...body.querySelectorAll('a')].find(a=>a.href===place.url)?.focus({preventScroll:true});
      });
    } catch {
      const retry=node('button','Retry');retry.onclick=load;
      status.replaceChildren('Could not load the official record. ',retry);
    }
  }
  body.addEventListener('click',e=>{const a=e.target.closest('a');if(a)history.replaceState({...history.state,chamberPlace:{top:scrollY,url:a.href}},'');});
  await load();
}

