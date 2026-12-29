import {requestBill} from './bill-data.mjs';
const mounts=new WeakMap();
export function unmountBill(root){mounts.get(root)?.();mounts.delete(root);}
import {billUrl,nativeBillUrl} from './bill-url.mjs';
import {paintBill,labels,displayStatus} from './bill-rows.mjs';
import {currentAssembly} from './assembly-lifecycle.mjs';
import {debateSection} from './floor-debate.mjs';
// The vote map (vote-map.mjs) loads with a Votes page and nowhere else.
const isVotes=target=>/\/BillStatus\/VoteHistory(?:\?|$)/i.test(target||'');
let voteMaps=null;
const node=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const clean=value=>(value||'').replace(/\s+/g,' ').trim();
const link=(text,href)=>Object.assign(node('a',text),{href});
const parse=markup=>{const t=document.createElement('template');t.innerHTML=markup;return t.content;};
function official(raw,base) {
  try {const u=new URL(raw,base);return u.protocol==='https:' && ['ilga.gov','www.ilga.gov','lrb.ilga.gov'].includes(u.hostname)?u:null;}catch{return null;}
}
export async function mountBill(root,params) {
  unmountBill(root);
  const controller=new AbortController();let disposed=false;
  mounts.set(root,()=>{disposed=true;controller.abort();});
  const type=params.get('type'),number=params.get('number'),home=billUrl(type,number);
  const status=root.querySelector('[role=status]'),body=root.querySelector('.bill-content'),nav=root.querySelector('.bill-nav');
  if (!home) {status.textContent='Enter a valid bill or resolution number.';return;}
  const back=root.querySelector('.back');
  back.href='?'+new URLSearchParams({view:'bills',type,first:Math.floor((Number(number)-1)/100)*100+1});
  back.onclick=null;
  if (history.state?.ogilgaBill || document.referrer) {
    const from=new URL(history.state?.from||document.referrer);
    if(from.origin===location.origin && from.pathname===location.pathname && from.search && (history.state?.ogilgaBill || from.searchParams.get('view')!=='bill')) {
      back.textContent='Back to previous page';back.href=from.href;
      back.onclick=e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();history.back();}};
    }
  }
  let record,doc,version=0;
  const request=requestBill;
  function documentLink(url,label,parent='') {
    const q=new URLSearchParams(home.slice(1));q.set('document',url.href);
    if(parent) q.set('parent',parent);
    return link(label,'?'+q);
  }
  function destination(url,label,parent) {
    const member=url.pathname.match(/^\/(House|Senate)\/Members\/Details\/(\d+)\/?$/i);
    if(member) return link(label,'?'+new URLSearchParams({view:'profile',chamber:member[1].toLowerCase()==='house'?'House':'Senate',id:member[2]}));
    const bill=nativeBillUrl(url);
    if(bill) return link(label,bill);
    if (/\.pdf$/i.test(url.pathname) || /ExportWitnessSlips/i.test(url.pathname)) {
      const a=link(label+(/\.pdf$/i.test(url.pathname)&&! /PDF/i.test(label)?' (PDF)':''),url.href);a.target='_blank';a.rel='noopener';return a;
    }
    if (/^\/legislation\/(billstatus\/(fulltext|votehistory|witnessslips)|publicacts\/view|ilcs\/fulltext)/i.test(url.pathname)) return documentLink(url,label,parent);
    return link(label,url.href);
  }
  function copy(out,source,base,parent='') {
    for(const child of source.childNodes) {
      if(child.nodeType===Node.TEXT_NODE) {out.append(child.textContent);continue;}
      if(child.nodeType!==Node.ELEMENT_NODE || child.matches('script,style,iframe,object,embed,form,select,input,button,label,svg,.d-md-none,.hidden-cell,[hidden]')) continue;
      if(child.tagName==='A') {
        const raw=child.getAttribute('href'),u=raw && official(raw,base),text=clean(child.textContent);
        if(/Printer Friendly/i.test(text)) continue;
        out.append(u?destination(u,text,parent):node('span',text));continue;
      }
      const tag=child.tagName.toLowerCase();
      const allowed=['div','span','p','br','b','strong','em','i','u','s','strike','del','ins','sup','sub','code','pre','table','thead','tbody','tfoot','tr','td','th','ul','ol','li','h2','h3','h4','hr'];
      const el=node(allowed.includes(tag)?tag:'span');
      if(child.matches('.d-none.d-md-flex'))el.className='bill-versions';
      if(child.id==='menuTabs')el.className='bill-positions';
      if(child.matches('span.h5'))el.className='bill-subhead';
      if(['td','th'].includes(tag)) for(const a of ['colspan','rowspan']) if(/^\d{1,3}$/.test(child.getAttribute(a)||'')) el.setAttribute(a,child.getAttribute(a));
      if(['number','lineNum','junk'].some(c=>child.classList.contains(c))) el.className='bill-line-number';
      if(['h2','h3','h4'].includes(tag)) el.className='bar';
      copy(el,child,base,parent);out.append(el);
    }
  }
  function section(title,source,{id}={}) {
    const el=node('section');if(id)el.id=id;
    const h=node('h2',title);h.className='bar';el.append(h);
    if(source) copy(el,source,record.officialUrl);
    return el;
  }
  function overview() {
    const fragment=document.createDocumentFragment();
    const heading=[...doc.querySelectorAll('h2')].find(h=>clean(h.textContent)==='Synopsis As Introduced');
    if(heading) {
      const synopsis=node('section');synopsis.append(node('h2','Synopsis As Introduced'));synopsis.firstChild.className='bar';
      const first=heading.nextElementSibling;if(first) copy(synopsis,first,record.officialUrl);
      fragment.append(synopsis);
      const affected=[...doc.querySelectorAll('h2')].find(h=>/Statutes Amended/i.test(h.textContent));
      if(affected) {const refs=node('div');for(let el=affected.nextElementSibling;el && el!==heading;el=el.nextElementSibling)copy(refs,{childNodes:[el]},record.officialUrl);if(clean(refs.textContent)){const details=node('details');details.append(node('summary','Statutes affected'),refs);fragment.append(details);}}
      // Keep each amendment's synopsis with its own document link.
      let part=null;
      for(let el=first?.nextElementSibling;el;el=el.nextElementSibling) {
        const a=el.matches('span') && el.querySelector('a[href*="billstatus/fulltext" i]');
        if(a) {part=node('details');const summary=node('summary',clean(a.textContent));part.append(summary,destination(official(a.getAttribute('href'),record.officialUrl),'Read amendment'));fragment.append(part);}
        else if(part) {const holder=node('div');copy(holder,{childNodes:[el]},record.officialUrl);part.append(holder);}
      }
    }
    // Sponsors appear once, in the box at the top of the page (renderHead).
    const actionTable=[...doc.querySelectorAll('table')].find(t=>/Date.*Chamber.*Action/s.test(t.textContent));
    const debate=actionTable&&debateSection(actionTable,currentAssembly(),type.toUpperCase()+Number(number));if(debate)fragment.append(debate);
    if(actionTable) fragment.append(section('Actions',{childNodes:[actionTable]},{id:'bill-actions'}));
    if(!heading && !actionTable) copy(fragment,doc.querySelector('.tab-content')||doc,record.officialUrl);
    body.replaceChildren(fragment);
  }
  function parentFor(url) {
    const path=new URL(url).pathname.toLowerCase();
    return [...doc.querySelectorAll('#menuTabs a[href]')].map(a=>official(a.getAttribute('href'),record.officialUrl)).find(u=>u?.pathname.toLowerCase()===path)?.href || '';
  }
  // The official sponsor block is copied verbatim. Restore the list convention:
  // opposite-chamber sponsors in italics, and an explicit verified absence.
  function markOppositeChamber(sponsor) {
    const houseOrigin=type.startsWith('H')||(type==='JSR'&&!!record.summary?.houseSponsor);
    const opposite=houseOrigin?'Senate':'House',heading=new RegExp('^'+opposite+'\\b','i');
    // The official markup is not reliably nested (a stray </a> can put the next
    // chamber's heading inside the previous chamber's span), so walk in document order.
    let inside=false,found=false;const texts=[];
    const walker=document.createTreeWalker(sponsor,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT);
    for(let n=walker.nextNode();n;n=walker.nextNode()) {
      if(n.nodeType===Node.ELEMENT_NODE){
        if(n.classList.contains('bill-subhead')){inside=heading.test(clean(n.textContent));found||=inside;}
        else if(inside&&n.tagName==='A')n.classList.add('opposite-chamber');
      } else if(inside&&clean(n.textContent)&&!n.parentElement.closest('.bill-subhead,a'))texts.push(n);
    }
    for(const n of texts){const wrap=node('span');wrap.className='opposite-chamber';n.replaceWith(wrap);wrap.append(n);}
    if(!found&&record.summary?.bothChambers&&record.summary?.sponsorStatus==='verified')sponsor.append(node('div','No '+opposite+' sponsor'));
  }
  function renderHead(target) {
    root.querySelector('h1').textContent=record.number+' — '+(record.summary?.subject||record.title);
    document.title=record.number+' · OGILGA';
    const lead=root.querySelector('.bill-lead');lead.replaceChildren();
    const sponsor=node('div');sponsor.className='bill-sponsors';lead.append(sponsor);paintBill(lead,record);lead.classList.add('bill-lead');
    const allSponsors=doc.querySelector('#sponsorDiv');
    if(allSponsors?.querySelector('a[href]')){
      sponsor.replaceChildren();
      copy(sponsor,allSponsors,record.officialUrl);
      markOppositeChamber(sponsor);
    }
    const state=displayStatus(record.summary);if(labels[state]) lead.append(node('strong',labels[state]));
    const last=[...doc.querySelectorAll('h2')].find(h=>clean(h.textContent)==='Last Action')?.nextElementSibling;
    if(last){const p=node('p');copy(p,last,record.officialUrl);lead.append(p);}
    nav.replaceChildren(link('Overview',home));
    for(const a of doc.querySelectorAll('#menuTabs a[href]')) {
      const url=official(a.getAttribute('href'),record.officialUrl);
      if(url && /\/(FullText|VoteHistory|WitnessSlips)$/i.test(url.pathname)) nav.append(documentLink(url,clean(a.textContent)));
    }
    const print=node('button','Print');print.type='button';print.onclick=()=>window.print();nav.append(print);
    for(const a of nav.querySelectorAll('a')) if((new URL(a.href).searchParams.get('document')||'')===(target||'')) a.setAttribute('aria-current','page');
  }
  function renderDocument(data,target) {
      const source=parse(data.markup),main=source.querySelector('.tab-content')||source.querySelector('#copyable-content')||source;
      source.querySelector('#witness-slips-container')?.remove();
      const content=node('div');
      const fulltext=source.querySelector('#billtextanchor');
      // The official desktop link group contains every version; omit its duplicate mobile group.
      copy(content,main,data.officialUrl,parentFor(target));
      if(fulltext) content.classList.add('bill-document');
      if(data.witnessMarkup!==undefined) {
        const table=node('table');table.innerHTML='<thead><tr><th>Name</th><th>Firm, Business or Agency</th><th>Representing</th></tr></thead>';
        const rows=node('tbody');
        const streamed=parse(data.witnessMarkup);
        for(const row of streamed.querySelectorAll('tr')) if(row.cells.length)copy(rows,{childNodes:[row]},data.officialUrl);
        table.append(rows);
        const label=node('label','Find a witness '),input=node('input');input.type='search';label.append(input);
        input.oninput=()=>{for(const r of rows.rows)r.hidden=!r.textContent.toLowerCase().includes(input.value.toLowerCase());};
        content.append(label,table);if(!rows.rows.length)content.append(node('p','No witness slips listed for this position.'));
      }
      for(const table of [...content.querySelectorAll('table')].filter(t=>!t.parentElement.closest('table'))) {const wrap=node('div');wrap.className='table-scroll';table.replaceWith(wrap);wrap.append(table);}
      if(voteMaps&&isVotes(target))voteMaps.voteMap(content,{ga:currentAssembly(),type,number,session:new URL(target).searchParams.get('SessionID')||''});
      body.replaceChildren(content);
  }
  const fingerprint=data=>JSON.stringify([data.title,data.summary,data.markup.replace(/<input\b(?=[^>]*\btype=["']hidden["'])[^>]*>/gi,''),data.witnessMarkup]);
  async function show(query,restore=false) {
    const current=++version,target=query.get('document');
    const active=()=>!disposed&&current===version;
    const mapping=isVotes(target)&&!voteMaps?import('./vote-map.mjs').then(m=>{voteMaps=m;}).catch(()=>{}):null;
    status.replaceChildren();body.setAttribute('aria-busy','true');
    let displayed=false,shownDocument;
    const waiting=setTimeout(()=>{if(active()&&!displayed)status.textContent='Loading bill record…';},400);
    function ready(){displayed=true;clearTimeout(waiting);status.replaceChildren();body.removeAttribute('aria-busy');}
    function preserve(draw){
      let top=scrollY;const details=new Map([...body.querySelectorAll('details')].map(d=>[clean(d.querySelector('summary')?.textContent),d.open]));
      const inputs=[...body.querySelectorAll('input')].map(i=>({value:i.value,start:i.selectionStart,end:i.selectionEnd,focused:i===document.activeElement}));
      const focused=root.contains(document.activeElement)?document.activeElement?.getAttribute('href'):null;
      const reading=body.querySelector('.debate-day[open]'),place=reading?.getBoundingClientRect().top;
      draw();
      for(const d of body.querySelectorAll('details')){const key=clean(d.querySelector('summary')?.textContent);if(details.has(key))d.open=details.get(key);}
      [...body.querySelectorAll('input')].forEach((input,i)=>{const saved=inputs[i];if(!saved)return;input.value=saved.value;input.dispatchEvent(new Event('input'));if(saved.focused){input.focus({preventScroll:true});input.setSelectionRange(saved.start,saved.end);}});
      if(focused)[...root.querySelectorAll('a')].find(a=>a.getAttribute('href')===focused)?.focus({preventScroll:true});
      // An open floor debate stays under the reader's eyes even if the text above it changed length.
      if(reading?.isConnected)top+=reading.getBoundingClientRect().top+scrollY-place-top;
      scrollTo(0,top);requestAnimationFrame(()=>{if(active())scrollTo(0,top);});
    }
    function selecting(){const selection=getSelection();return selection&&!selection.isCollapsed&&body.contains(selection.anchorNode);}
    function applyBase(data,background=false){
      if(!active()||background&&selecting()||record&&Date.parse(record.retrievedAt)>Date.parse(data.retrievedAt))return;
      if(background&&record&&fingerprint(record)===fingerprint(data)){record=data;return;}
      record=data;doc=parse(record.markup);
      const draw=()=>{renderHead(target);if(!target)overview();};
      if(background)preserve(draw);else draw();
      if(!target)ready();
    }
    function applyDocument(data,background=false){
      if(!active()||background&&selecting()||shownDocument&&Date.parse(shownDocument.retrievedAt)>Date.parse(data.retrievedAt))return;
      if(background&&shownDocument&&fingerprint(shownDocument)===fingerprint(data))return;
      shownDocument=data;
      if(background)preserve(()=>renderDocument(data,target));else renderDocument(data,target);
      ready();
    }
    try {
      const base=new URLSearchParams({type,number});
      applyBase(await request(base,{signal:controller.signal,onUpdate:data=>applyBase(data,true)}));
      if(!active())return;
      if(target){
        await mapping;if(!active())return;
        const q=new URLSearchParams({type,number,document:target});const parent=query.get('parent');if(parent)q.set('parent',parent);
        applyDocument(await request(q,{signal:controller.signal,onUpdate:data=>applyDocument(data,true)}));
      }
      if(restore&&history.state?.billPlace)requestAnimationFrame(()=>{if(active())scrollTo(0,history.state.billPlace.top);});
    }catch{
      if(!active()||displayed)return;
      body.replaceChildren();body.removeAttribute('aria-busy');const retry=node('button','Retry');retry.onclick=()=>show(query);
      status.replaceChildren('The bill record could not be loaded. ',retry);
    }finally{clearTimeout(waiting);}
  }
  root.addEventListener('click',e=>{
    const a=e.target.closest('a');if(!a||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||a.target==='_blank')return;
    const url=new URL(a.href);
    if(url.origin===location.origin && url.pathname===location.pathname && url.searchParams.get('view')==='bill' && url.searchParams.get('type')===type && url.searchParams.get('number')===String(Number(number))) {
      e.preventDefault();history.replaceState({...history.state,billPlace:null},'',url);void show(url.searchParams);root.querySelector('h1').scrollIntoView();
    } else history.replaceState({...history.state,billPlace:{top:scrollY}},'');
  },{signal:controller.signal});
  await show(params,true);
}

