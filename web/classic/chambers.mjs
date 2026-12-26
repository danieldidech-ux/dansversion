import {chairs} from './chairs.mjs';
import {currentAssembly} from './assembly-lifecycle.mjs';
import {monitorHearings} from './hearing-live.mjs';
import {showSavedPage} from './saved-pages.mjs';
import {mountLegislation} from './legislation-index.mjs';
export {legislationGroups} from './legislation-index.mjs';
import {nativeBillUrl,currentGaId} from './bill-url.mjs';
import {paintBill,enrichBills,legend,sponsorsReady} from './bill-rows.mjs';
import {apiBase} from './api-url.mjs';
import {timestamp} from './reader-panels.mjs';
import {districtMap,districtFromCard} from './district-map.mjs';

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
export function destination(url) {
  const hearing=url.pathname.match(/^\/(House|Senate)\/Hearings\/Details\/(\d+)\/(\d+)\/?$/i);
  if(hearing)return href({view:'committees',chamber:hearing[1].toLowerCase()==='house'?'House':'Senate',id:hearing[2],tab:'HearingDetails',hearing:hearing[3]});
  const result=url.pathname.match(/^\/(House|Senate)\/Hearings\/Results\/?$/i);
  if(result){
    const p=new Map([...url.searchParams].map(([k,v])=>[k.toLowerCase(),v]));
    const q={view:'committees',chamber:result[1].toLowerCase()==='house'?'House':'Senate',id:p.get('committeeid'),tab:'HearingResults',hearing:p.get('hearingid'),resultView:p.get('view')||'Bill'};
    for(const key of ['CClerkVoteId','LegislationDocumentId','LegislationId'])if(p.has(key.toLowerCase()))q[key]=p.get(key.toLowerCase());
    return href(q);
  }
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
    const label=clean(child.textContent)||child.getAttribute('title');
    if (url && label) out.append(link(label,destination(url)));
    else cellContents(out,child,base);
  }
}
function copyTable(source,base,{directory=false,hearingBills=false}={}) {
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
      if(p.doctypeid && p.docnum && currentGaId(p.gaid)) {
        const item={number:p.doctypeid.toUpperCase()+String(Number(p.docnum)).padStart(4,'0')};
        out.dataset.bill=item.number;
        const cell=sponsorColumn>=0?out.cells[sponsorColumn]:out.insertCell();
        cell.className='bill-sponsors';paintBill(out,item);if(!bills.length)void sponsorsReady();bills.push(item);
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
  if(directory){
    collapseSubcommittees(table);
  }
  // Saved chairs are the 104th's committee assignments.
  if(directory&&currentAssembly()===104){
    for(const row of table.rows){
      if(row.cells.length<4)continue;
      const first=row.cells[0],header=first.tagName==='TH';
      const cell=node(header?'th':'td',header?'Chair':'—');
      cell.className='chair-column';
      first.after(cell);
      if(header)continue;
      const target=first.querySelector('a');
      if(!target)continue;
      const p=new URL(target.href).searchParams,chamber=p.get('chamber');
      const chair=chairs[chamber+p.get('id')];
      if(!chair)continue;
      const member=link(chair[1],href({view:'profile',chamber,id:chair[0]}));
      cell.replaceChildren(member);
      const inline=node('span','Chair · ');inline.className='chair-inline';
      inline.append(member.cloneNode(true));first.append(inline);
    }
  }
  const wrap=node('div');wrap.className='table-scroll';wrap.append(table);
  if(bills.length) {
    if(sponsorColumn<0 && table.rows[0]?.querySelector('th')) table.rows[0].append(node('th','Sponsors'));
    if(hearingBills)formatHearingBills(table);
    wrap.prepend(legend());
    // Start after insertion so every bill row can be updated in place.
    queueMicrotask(()=>void enrichBills(bills,table));
  }
  return wrap;
}

function formatHearingBills(table) {
  const rows=[...table.rows],head=rows.shift();
  const labels=[...head.cells].map(c=>clean(c.textContent));
  const expected=['Bill #','Motion','Vote Motion','Vote Total','Vote Result','Witness Slip Results','Sponsors'];
  if(labels.length!==expected.length||!expected.every(label=>labels.includes(label)))return;
  const indices=expected.map(label=>labels.indexOf(label));
  if(rows.some(row=>row.cells.length!==labels.length))return;
  table.classList.add('hearing-bills');
  head.replaceChildren(...['Bill','Sponsors','Motion','Vote','Records'].map(label=>{const th=node('th',label);th.scope='col';return th;}));
  for(const row of rows){
    const cells=[...row.cells], [bill,motion,voteMotion,total,result,records,sponsors]=indices.map(i=>cells[i]);
    const vote=node('td'), motionText=clean(voteMotion.textContent),resultText=clean(result.textContent);
    if(motionText&&motionText!==resultText){const line=node('div');line.append(node('strong','Motion: '),...voteMotion.childNodes);vote.append(line);}
    if(resultText){const line=node('div');line.append(...result.childNodes);vote.append(line);}
    if(clean(total.textContent)){const line=node('div');line.className='hearing-vote-total';line.append(...total.childNodes);vote.append(line);}
    if(!vote.childNodes.length)vote.textContent='—';
    if(!clean(motion.textContent))motion.textContent='—';
    row.replaceChildren(bill,sponsors,motion,vote,records);
  }
}

function collapseSubcommittees(table) {
  const headings=[...table.rows[0]?.cells||[]].map(cell=>clean(cell.textContent).toLowerCase());
  const codeColumn=headings.indexOf('code');if(codeColumn<0)return;
  const groups=new Map(),all=[...table.rows].slice(1);
  for(const row of all) {
    const code=clean(row.cells[codeColumn]?.textContent);if(!code)continue;
    const key=code.split('-')[0];
    if(!groups.has(key))groups.set(key,{parent:null,children:[]});
    if(code===key)groups.get(key).parent=row;else groups.get(key).children.push(row);
  }
  const saved=new Set(history.state?.committeeOpen||[]);
  for(const [code,{parent,children}] of groups) {
    if(!parent)continue;
    parent.cells[0].classList.add('committee-name-cell');
    if(!children.length)continue;
    const name=clean(parent.cells[0].textContent),button=node('button','▸');
    button.type='button';button.className='committee-toggle';button.id='committee-toggle-'+code;
    button.dataset.committee=code;
    let previous=parent;
    for(const [index,row] of children.entries()){
      previous.after(row);previous=row;row.id='committee-child-'+code+'-'+index;
      row.classList.add('committee-child');
      const nameLink=row.cells[0].querySelector('a');if(nameLink)nameLink.textContent=nameLink.textContent.replace(/^\s*-\s*/,'');
    }
    button.setAttribute('aria-controls',children.map(r=>r.id).join(' '));
    function apply(open) {
      button.textContent=open?'▾':'▸';button.setAttribute('aria-expanded',String(open));
      button.setAttribute('aria-label',(open?'Hide':'Show')+' subcommittees for '+name);
      for(const row of children)row.hidden=!open;
    }
    apply(saved.has(code));
    button.onclick=()=>{
      apply(button.getAttribute('aria-expanded')!=='true');
      history.replaceState({...history.state,committeeOpen:[...table.querySelectorAll('.committee-toggle[aria-expanded="true"]')].map(b=>b.dataset.committee)},'');
    };
    parent.cells[0].prepend(button);
  }
}

function tables(doc) {return [...doc.querySelectorAll('table')].filter(t=>t.rows.length);}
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
function committees(body,doc,base,chamber,id,tab,data,params) {
  if (id) {
    const nav=node('nav');nav.setAttribute('aria-label','Committee records');
    for (const [key,label] of [['MembersList','Members'],['Hearings','Hearings'],['Bills','Bills']]) {
      if (tab===key) nav.append(node('strong',label));
      else nav.append(link(label,href({view:'committees',chamber,id,tab:key})));
    }
    body.append(nav);
  }
  if(tab==='HearingDetails'||tab==='HearingResults') {
    hearingRecord(body,doc,base,chamber,id,tab,data,params);return;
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

function hearingRecord(body,doc,base,chamber,id,tab,data,params) {
  doc.querySelectorAll('.d-md-none,.read-more').forEach(el=>el.remove());
  for(const button of doc.querySelectorAll('button[onclick]')) {
    const raw=button.getAttribute('onclick').match(/location\.href\s*=\s*['"]([^'"]+)['"]/i)?.[1];
    const url=raw&&official(raw,base);
    if(url&&/\/Hearings\/Results/i.test(url.pathname))button.replaceWith(link(clean(button.textContent),url.href));
  }
  const back=link('Back to hearings',href({view:'committees',chamber,id,tab:'Hearings'}));
  if(document.referrer) {
    const from=new URL(document.referrer);
    if(from.origin===location.origin&&from.searchParams.get('id')===id&&from.searchParams.get('tab')==='Hearings')
      back.onclick=e=>{if(!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();history.back();}};
  }
  const backRow=node('p');backRow.append(back);body.append(backRow);
  const all=tables(doc),info=all.find(t=>/Date:/.test(t.textContent)&&/Location:/.test(t.textContent));
  if(!info)throw Error('Hearing details unavailable');
  body.append(bar('Hearing details'),copyTable(info,base));
  if(tab==='HearingDetails') {
    const bills=all.find(t=>/Bill #/.test(t.rows[0]?.textContent));
    body.append(bar('Bills assigned to hearing'));
    body.append(bills?copyTable(bills,base,{hearingBills:true}):node('p','No bills listed for this hearing.'));
    return;
  }
  body.append(link('Hearing details',href({view:'committees',chamber,id,tab:'HearingDetails',hearing:params.get('hearing')})));
  for(const [key,label] of [['proponent','Proponents'],['opponent','Opponents'],['nopos','No position']]) {
    const witnesses=data.witnesses?.[key];
    if(!Array.isArray(witnesses))continue;
    const section=node('details');section.open=!!witnesses.length;
    section.append(node('summary',label+' ('+witnesses.length+')'));
    if(witnesses.length) {
      const table=document.createElement('table'),head=table.createTHead().insertRow(),rows=table.createTBody();
      for(const text of ['Name','Firm, Business or Agency','Representing','Testimony'])head.append(node('th',text));
      for(const item of witnesses){const row=rows.insertRow();for(const field of ['name','firm','representation','testimony'])row.insertCell().textContent=item[field]||'';}
      const wrap=node('div');wrap.className='table-scroll';wrap.append(table);section.append(wrap);
    }else section.append(node('p','No witness slips listed.'));
    body.append(section);
  }
  const votes=doc.querySelector('table#main');
  if(votes)body.append(bar('Vote details'),copyTable(votes,base));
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
  const label=node('label','Show chairs');
  label.htmlFor=toggle.id;
  panel.append(toggle,label,list);
  return panel;
}
function profile(body,doc,base,chamber,id,primary) {
  const card=doc.querySelector('.member-photo')?.parentElement || doc.querySelector('h5')?.parentElement;
  if (!card) throw Error('No profile');
  // Layout: one summary box on top with the photo, role, district and the
  // member's name; the offices, contact info and associated legislators under
  // their own heading; the district map; then the biography and longer lists.
  const hero=node('div');hero.className='mp-hero';
  const photo=official(card.querySelector('img')?.getAttribute('src'),base);
  if (photo) {const img=document.createElement('img');img.src=photo.href;img.alt='';hero.append(img);}
  // The name sits directly above the title, service dates and district.
  const facts=node('div');facts.className='mp-facts';
  const name=node('div');name.className='mp-name';facts.append(name);
  for (const p of card.querySelectorAll('p')) facts.append(node('p',clean(p.textContent)));
  hero.append(facts);body.append(hero);
  const contacts=node('div');contacts.className='mp-contacts';
  const offices=node('div');offices.className='mp-offices';
  offices.append(bar('Offices and contact'),contacts);body.append(offices);
  // Leadership titles replace 'Member Details' in ILGA's card heading.
  const contact=doc.querySelector('.member-info-col') || [...doc.querySelectorAll('h3')].find(h=>clean(h.textContent)==='Member Details')?.parentElement;
  let bio=null;
  for (const row of contact?.querySelectorAll('.card-body > .row') || []) {
    const heading=row.querySelector('.fw-bold,h3'),details=row.querySelector('.col-sm-8,p');
    if (!heading || !details) continue;
    const label=clean(heading.textContent).replace(/:$/,''),block=node('section');
    const content=node('div');cellContents(content,details,base);
    if (/^Biography/i.test(label)) {block.className='mp-bio';block.append(bar(label),content);bio=block;}
    else {const h=node('h2',label);h.className='mp-label';block.className='mp-contact';block.append(h,content);contacts.append(block);}
  }
  if (!contacts.childElementCount) offices.remove();
  // Biography first, then the folded district map, committee assignments and sponsored legislation.
  if (bio) body.append(bio);
  districtMap(body,chamber,districtFromCard([...card.querySelectorAll('p')].map(p=>clean(p.textContent))));
  for (const [label,selector] of [['Committee assignments','#pane-Committees'],['Sponsored legislation','#pane-Bills']]) {
    const source=doc.querySelector(selector+' table') || tables(doc).find(t=>label==='Committee assignments'?/Committee\s+Code/i.test(clean(t.rows[0]?.textContent)):/Bill #/i.test(t.rows[0]?.textContent));
    const details=node('details');details.className='mp-more';details.append(node('summary',label));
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
  if(view==='legislation'){mountLegislation(root);return;}
  const live=view==='committees'?monitorHearings(root,params):null;
  async function load() {
    status.replaceChildren();
    // Profiles and committees list bills: have saved sponsors ready before the first paint.
    if(['profile','committees'].includes(view))await sponsorsReady();
    await showSavedPage({params,url:apiBase+'chamber?'+params,root:body,render(data){
      const template=document.createElement('template');template.innerHTML=data.markup;
      const doc=template.content, content=document.createDocumentFragment();
      const heading=[...doc.querySelectorAll('h2')].find(h=>/General Assembly/i.test(h.textContent));
      if (heading) title.textContent=clean(heading.textContent);
      document.title=title.textContent+' · OGILGA';
      if (view==='committees') committees(content,doc,data.officialUrl,chamber,id,tab,data,params);
      if (view==='rules') rules(content,doc,data.officialUrl);
      if (view==='profile') profile(content,doc,data.officialUrl,chamber,id,params.get('primary')==='1');
      body.replaceChildren(content);
      // On member pages the name and General Assembly sit inside the summary box.
      const slot=view==='profile'&&body.querySelector('.mp-name');
      if (slot) {
        const [who,ga]=title.textContent.split(/\s+-\s+(?=\d+\w*\s+General Assembly)/);
        title.replaceChildren(node('span',who));
        if (ga) {const g=node('span',ga);g.className='mp-ga';title.append(g);}
        slot.append(title);
      }
      live?.paint();
      if (view==='profile' && location.hash==='#committee-assignments') body.querySelector('#committee-assignments')?.scrollIntoView();
      status.replaceChildren(timestamp(data),' · ',link('Official ILGA source',data.officialUrl));
      if (history.state?.chamberPlace) requestAnimationFrame(()=>{
        const place=history.state.chamberPlace;
        window.scrollTo(0,place.top);
        [...body.querySelectorAll('a')].find(a=>a.href===place.url)?.focus({preventScroll:true});
      });
    },onError(){
      const retry=node('button','Retry');retry.onclick=load;
      status.replaceChildren('Could not load the official record. ',retry);
    }});
  }
  body.addEventListener('click',e=>{const a=e.target.closest('a');if(a)history.replaceState({...history.state,chamberPlace:{top:scrollY,url:a.href}},'');});
  await load();
}


