import {apiBase} from './api-url.mjs';
const mk=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
export const labels={committee:'Assigned to substantive committee',both:'Reached both chambers',passed:'Passed both / pending governor',signed:'Signed by governor',vetoed:'Vetoed'};
export function legend() {
  const out=mk('div','');out.className='bill-key';out.setAttribute('aria-label','Bill status colors');
  for(const [key,label] of Object.entries(labels)) {const span=mk('span',label);span.className=key;out.append(span);}
  return out;
}
export function paintBill(row,item) {
  const cell=row.querySelector('.bill-sponsors'), summary=item.summary||known.get(item.number)?.summary;
  cell.replaceChildren();
  if(!summary) {cell.textContent=item.failed?'Sponsors unavailable':'';return;}
  row.className=summary.billStatus?'bill-'+summary.billStatus:'';
  row.title=labels[summary.billStatus]||'';
  const type=item.number.match(/^[A-Z]+/)[0];
  for(const [i,chamber] of (type.startsWith('H')?['House','Senate']:['Senate','House']).entries()) {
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
const storageKey='ogilga:sponsors:104:v1',known=new Map(),saved=new Map();
try{for(const [number,data] of JSON.parse(sessionStorage.getItem(storageKey)||'[]'))if(/^[A-Z]+\d+$/.test(number)&&data?.summary&&Date.now()-data.savedAt<1800000)known.set(number,data);}catch{}
function remember(items){
  for(const item of items)if(item.summary){known.delete(item.number);known.set(item.number,{summary:item.summary,savedAt:Date.now()});}
  while(known.size>1000)known.delete(known.keys().next().value);
  try{sessionStorage.setItem(storageKey,JSON.stringify([...known]));}catch{}
}
export function cachedSponsors(items){for(const item of items)if(!item.summary&&known.has(item.number)){item.summary=known.get(item.number).summary;item.stale=true;}return items;}
export async function enrichBills(items,root) {
  cachedSponsors(items);
  const groups=new Map();
  for(const item of items){const type=item.number.match(/^[A-Z]+/)[0],number=Number(item.number.slice(type.length)),first=Math.floor((number-1)/100)*100+1,key=type+':'+first;
    if(!groups.has(key))groups.set(key,{type,first,last:first+99,items:[]});groups.get(key).items.push(item);
  }
  // One update per table, never a row-by-row repaint while responses arrive.
  const updates=new Map();let cursor=0;const batches=[...groups.values()];
  const notice=mk('p','Loading sponsors…');notice.className='notes';notice.setAttribute('role','status');
  if(items.some(b=>!b.summary))root.closest('table')?.before(notice);
  async function batch(g){
    // Member/committee/Public Act tables can span many ranges. Fetch only their
    // listed bills; warming every surrounding hundred would waste thousands of requests.
    if(g.items.length<50){
      const result=[];let next=0;
      await Promise.all(Array.from({length:2},async()=>{while(next<g.items.length){const item=g.items[next++];if(item.summary&&!item.stale){result.push(item);continue;}
        try{const number=Number(item.number.slice(g.type.length)),response=await fetch(apiBase+'sponsors?'+new URLSearchParams({type:g.type,number}),{signal:AbortSignal.timeout(20000)});if(!response.ok)throw Error('Unavailable');const data=await response.json();if(data.summary)result.push({...item,summary:data.summary});}catch{/* Keep any saved summary. */}
      }}));return result;
    }
    const key=g.type+':'+g.first;let task=saved.get(key);
    if(!task){task=(async()=>{
      const start=Date.now();let data;
      do{
        const response=await fetch(apiBase+'range-sponsors?'+new URLSearchParams({type:g.type,first:g.first,last:g.last}),{signal:AbortSignal.timeout(20000)});
        if(!response.ok)throw Error('Unavailable');data=await response.json();
        if(!data.pending)break;
        // A complete previous snapshot is immediately reusable; refresh on the next visit.
        if(data.bills?.length&&data.bills.every(b=>b.summary))break;
        await new Promise(r=>setTimeout(r,Math.max(500,Math.min(2000,data.retryAfter||1000))));
      }while(Date.now()-start<180000);
      if(!data.bills?.length)throw Error('Unavailable');return data.bills;
    })();saved.set(key,task);task.catch(()=>saved.delete(key));}
    return task;
  }
  await Promise.all(Array.from({length:2},async()=>{while(cursor<batches.length){const g=batches[cursor++];try{for(const b of await batch(g))if(b.summary)updates.set(b.number,b);}catch{/* Preserve the previous verified sponsors on refresh failure. */}}}));
  for(const item of items){const next=updates.get(item.number);if(next?.summary)item.summary=next.summary;else if(!item.summary)item.failed=true;}
  remember([...updates.values()]);
  for(const item of items)for(const row of root.querySelectorAll('[data-bill="'+CSS.escape(item.number)+'"]'))paintBill(row,item);
  notice.remove();
}
