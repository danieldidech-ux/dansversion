import {apiBase} from './api-url.mjs?v=78045a51d3cf';
import {currentAssembly} from './assembly-lifecycle.mjs?v=78045a51d3cf';
import {newestSponsor} from './sponsor-newest.mjs?v=78045a51d3cf';
// The saved sponsor index is large (about 830 KB). Load it only where bills are listed.
let sponsorIndex=null,sponsorTask=null;
export function sponsorsReady(){return sponsorTask||=import('./sponsor-index.mjs?v=78045a51d3cf').then(m=>sponsorIndex=m).catch(()=>null);}
const savedSponsor=number=>sponsorIndex?.savedSponsor(number)||null;
const mk=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
export const labels={committee:'Assigned to substantive committee',both:'Reached both chambers','committee-both':'Reached both chambers · Assigned to substantive committee',floor:'Pending floor action','floor-both':'Pending floor action · Second chamber',passed:'Passed both / pending governor',signed:'Signed by governor',vetoed:'Vetoed'};
export function displayStatus(summary) {
  return summary?.billStatus==='committee'&&summary.bothChambers?'committee-both':summary?.billStatus||'';
}
export function legend() {
  const out=mk('div','');out.className='bill-key';out.setAttribute('aria-label','Bill status colors');out.setAttribute('role','group');
  const title=mk('strong','Bill status');title.className='bill-key-title';out.append(title);
  for(const [key,label] of Object.entries(labels).filter(([key])=>!key.endsWith("-both"))) {const span=mk('span',label);span.className=key;out.append(span);}
  return out;
}
export function paintBill(row,item) {
  cachedSponsors([item]);
  const cell=row.querySelector('.bill-sponsors'), summary=item.summary;
  const signature=JSON.stringify(summary&&[summary.senateSponsor,summary.houseSponsor,summary.senateSponsorId,summary.houseSponsorId,summary.billStatus,summary.bothChambers]);
  if(summary&&cell.dataset.sponsors===signature)return;
  if(summary)cell.dataset.sponsors=signature;
  cell.replaceChildren();
  if(!summary) {cell.textContent=item.failed?'Sponsors unavailable':'';return;}
  const status=displayStatus(summary);
  row.className=status?'bill-'+status:'';
  row.title=labels[status]||'';
  // Color is not the only carrier of status: screen readers and printouts get the words.
  if(row.cells){row.querySelector('.status-text')?.remove();if(labels[status]){const words=mk('span',' — '+labels[status]);words.className='visually-hidden status-text';row.cells[0]?.append(words);}}
  const type=item.number.match(/^[A-Z]+/)[0];
  for(const [i,chamber] of ((type.startsWith('H')||(type==='JSR'&&summary.houseSponsor))?['House','Senate']:['Senate','House']).entries()) {
    const name=summary[chamber.toLowerCase()+'Sponsor'];
    if(name) {
      const line=mk('div','');
      line.setAttribute('aria-label',chamber+' sponsor: '+name);
      line.title=chamber+' sponsor';
      const text=mk(i===1?'em':'span',name);
      const id=summary[chamber.toLowerCase()+'SponsorId'];
      if (/^\d+$/.test(id||'')) {
        const a=mk('a','');
        a.href='?'+new URLSearchParams({view:'profile',chamber,id});
        a.dataset.place=item.number+'-'+chamber+'-sponsor';
        a.append(text);line.append(a);
      } else line.append(text);
      cell.append(line);
    }
    else if(i===1 && summary.bothChambers) cell.append(mk('div','No '+chamber+' sponsor'));
  }
}
const storageKey='ogilga:sponsors:'+currentAssembly()+':v2',known=new Map(),saved=new Map();
try{for(const [number,data] of JSON.parse(sessionStorage.getItem(storageKey)||'[]'))if(/^[A-Z]+\d+$/.test(number)&&data?.summary&&Number.isFinite(Date.parse(data.retrievedAt)))known.set(number,{...data,stale:true});}catch{}
function remember(items){
  for(const item of items)if(item.summary){const newest=newestSponsor(known.get(item.number),item);known.delete(item.number);known.set(item.number,{summary:newest.summary,retrievedAt:newest.sponsorRetrievedAt||newest.retrievedAt,stale:true});}
  while(known.size>1000)known.delete(known.keys().next().value);
  try{sessionStorage.setItem(storageKey,JSON.stringify([...known]));}catch{}
}
export function cachedSponsors(items){
  for(const item of items){
    const newest=newestSponsor(savedSponsor(item.number),known.get(item.number),item);
    if(newest&&newest!==item){item.summary=newest.summary;item.sponsorRetrievedAt=newest.retrievedAt;item.stale=true;}
  }
  return items;
}
// statusLine, when given, is an existing status element: the loading note goes there
// instead of a new paragraph above the table, so the table never jumps.
export async function enrichBills(items,root,statusLine) {
  await sponsorsReady();
  cachedSponsors(items);
  const groups=new Map();
  for(const item of items){const type=item.number.match(/^[A-Z]+/)[0],number=Number(item.number.slice(type.length)),first=Math.floor((number-1)/100)*100+1,key=type+':'+first;
    if(!groups.has(key))groups.set(key,{type,first,last:first+99,items:[]});groups.get(key).items.push(item);
  }
  // One update per table, never a row-by-row repaint while responses arrive.
  const updates=new Map();let cursor=0;const batches=[...groups.values()];
  const notice=mk('p','Loading sponsors…');notice.className='notes';notice.setAttribute('role','status');
  const needed=items.some(b=>!b.summary),borrowed=needed&&statusLine&&!statusLine.textContent;
  if(borrowed)statusLine.textContent='Loading sponsors…';else if(needed&&!statusLine)root.closest('table')?.before(notice);
  async function batch(g){
    // Member/committee/Public Act tables can span many ranges. Fetch only their
    // listed bills; warming every surrounding hundred would waste thousands of requests.
    if(g.items.length<50){
      const result=[];let next=0;
      await Promise.all(Array.from({length:2},async()=>{while(next<g.items.length){const item=g.items[next++];if(item.summary&&!item.stale){result.push(item);continue;}
        try{const number=Number(item.number.slice(g.type.length)),response=await fetch(apiBase+'sponsors?'+new URLSearchParams({type:g.type,number}),{signal:AbortSignal.timeout(20000)});if(!response.ok)throw Error('Unavailable');const data=await response.json();if(data.summary)result.push({...item,summary:data.summary,retrievedAt:data.retrievedAt,sponsorRetrievedAt:data.retrievedAt,stale:!!data.stale});}catch{/* Keep any saved summary. */}
      }}));return result;
    }
    const key=g.type+':'+g.first;let task=saved.get(key);
    if(!task){task=(async()=>{
      const start=Date.now();let data;
      do{
        const response=await fetch(apiBase+'range-sponsors?'+new URLSearchParams({type:g.type,first:g.first,last:g.last,pending:'metadata'}),{signal:AbortSignal.timeout(20000)});
        if(!response.ok)throw Error('Unavailable');data=await response.json();
        if(!data.pending)break;
        await new Promise(r=>setTimeout(r,Math.max(500,Math.min(2000,data.retryAfter||1000))));
      }while(Date.now()-start<180000);
      if(!data.bills?.length)throw Error('Unavailable');return data.bills;
    })();saved.set(key,task);task.finally(()=>saved.delete(key)).catch(()=>{});}
    return task;
  }
  await Promise.all(Array.from({length:2},async()=>{while(cursor<batches.length){const g=batches[cursor++];try{for(const b of await batch(g))if(b.summary)updates.set(b.number,b);}catch{/* Preserve the previous verified sponsors on refresh failure. */}}}));
  for(const item of items){const next=newestSponsor(item,updates.get(item.number));if(next&&next!==item){item.summary=next.summary;item.sponsorRetrievedAt=next.sponsorRetrievedAt||next.retrievedAt;item.stale=!!next.stale;}else if(!item.summary)item.failed=true;}
  remember([...updates.values()]);
  for(const item of items)for(const row of root.querySelectorAll('[data-bill="'+CSS.escape(item.number)+'"]'))paintBill(row,item);
  notice.remove();
  if(borrowed&&statusLine.textContent==='Loading sponsors…')statusLine.textContent='';
}

