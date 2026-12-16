import sessions from './archive-sessions.mjs?v=78045a51d3cf';
import {archiveStatusLabels} from './archive-bill-data.mjs?v=78045a51d3cf';
const pending=new Map();
export function historicalBillKey(ga,source){
 const url=new URL(source,'https://www.ilga.gov'),p=new Map([...url.searchParams].map(([k,v])=>[k.toLowerCase(),v]));
 if(!/^\/Legislation\/BillStatus(?:\/|$)/i.test(url.pathname))return null;
 const type=p.get('doctypeid')?.toUpperCase(),number=Number(p.get('docnum')),session=sessions[ga]?.[p.get('sessionid')];
 if(session===undefined||!type||!Number.isSafeInteger(number)||number<1)return null;
 return `${session}|${type}|${number}`;
}
export function archiveStatuses(ga){
 if(!sessions[ga])return Promise.resolve(null);
 if(!pending.has(ga))pending.set(ga,(async()=>{const r=await fetch(new URL('./archive-bills/'+ga+'-status.json.gz',import.meta.url));if(!r.ok)throw Error();const data=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json();if(data.ga!==Number(ga))throw Error();return data.statuses;})().catch(()=>{pending.delete(ga);return null;}));
 return pending.get(ga);
}
export async function colorArchiveBills(body,ga){
 const links=[...body.querySelectorAll('a[href]')].map(a=>{const url=new URL(a.href);if(url.searchParams.get('view')!=='archive'||Number(url.searchParams.get('ga'))!==Number(ga))return null;const key=historicalBillKey(ga,url.searchParams.get('source')||'/');return key?{a,key}:null;}).filter(Boolean);
 if(!links.length)return;const statuses=await archiveStatuses(ga);if(!statuses)return;let colored=false;
 for(const {a,key}of links){const status=statuses[key],row=a.closest('tr');if(!row||!archiveStatusLabels[status])continue;row.classList.add('bill-'+status);row.title=archiveStatusLabels[status];colored=true;}
 if(colored){const legend=document.createElement('div');legend.className='bill-key';legend.setAttribute('aria-label','Bill status colors');legend.setAttribute('role','group');const title=document.createElement('strong');title.className='bill-key-title';title.textContent='Bill status';legend.append(title);for(const [value,label]of Object.entries(archiveStatusLabels)){const item=document.createElement('span');item.className=value;item.textContent=label;legend.append(item);}body.prepend(legend);}
}
