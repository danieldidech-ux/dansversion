import {apiBase} from './api-url.mjs?v=78045a51d3cf';
import {billUrl} from './bill-url.mjs?v=78045a51d3cf';
import {currentAssembly} from './assembly-lifecycle.mjs?v=78045a51d3cf';
import {assemblyFor} from './assemblies.mjs?v=78045a51d3cf';
const GA=currentAssembly();
// Identifiers checked on saved records: fixed for the 104th, from ILGA afterwards.
const officialIds=data=>GA===104?{ga:'18',session:'114'}:{ga:data.gaId!==undefined?String(data.gaId):assemblyFor(GA)?.id!==undefined?String(assemblyFor(GA).id):null,session:null};
const pending=new Map(),reading=new Map(),records=new Map();
const cacheName='ogilga-bill-records-'+GA+'-v2',backupKey=cacheName+':recent';
const storageUrl=id=>new URL('./saved-bill/'+GA+'?'+id,import.meta.url).href;
function query(q){
 const type=String(q.get('type')||'').toUpperCase(),number=String(Number(q.get('number')));
 if(!billUrl(type,number)||(q.has('ga')&&q.get('ga')!==String(GA)))throw Error('Invalid bill');
 const p=new URLSearchParams({type,number});
 for(const key of ['document','parent'])if(q.get(key))p.set(key,q.get(key));
 p.sort();return p;
}
function valid(data,q){
 if(!data||typeof data.markup!=='string'||!data.markup.trim()||data.ga!==undefined&&data.ga!==GA||GA>104&&data.ga!==GA)return false;
 const ids=officialIds(data);
 if(data.number?.replace(/^([A-Z]+)0*(\d+)$/, '$1$2')!==q.get('type')+q.get('number'))return false;
 try{const u=new URL(data.officialUrl),p=new Map([...u.searchParams].map(([k,v])=>[k.toLowerCase(),v]));
  if(u.protocol!=='https:'||!['ilga.gov','www.ilga.gov','lrb.ilga.gov'].includes(u.hostname)||u.username||u.password)return false;
  if(p.has('gaid')&&ids.ga&&p.get('gaid')!==ids.ga)return false;
  if(p.has('sessionid')&&ids.session&&p.get('sessionid')!==ids.session)return false;
  if(!q.has('document')&&(Number(p.get('docnum'))!==Number(q.get('number'))||p.get('doctypeid')?.toUpperCase()!==q.get('type')))return false;
  return true;
 }catch{return false;}
}
function putMemory(id,value){
 const old=records.get(id);
 if(old&&Date.parse(old.record.retrievedAt)>Date.parse(value.record.retrievedAt))return old;
 records.delete(id);records.set(id,value);
 let bytes=[...records.values()].reduce((n,v)=>n+2*(v.record.markup.length+(v.record.witnessMarkup?.length||0)),0);
 while(records.size>40||records.size>1&&bytes>32*1024*1024){const oldest=records.keys().next().value,v=records.get(oldest);bytes-=2*(v.record.markup.length+(v.record.witnessMarkup?.length||0));records.delete(oldest);}
 return value;
}
// Migrate the last successful records without the former five-minute expiry.
for(const [storage,key] of [['localStorage',backupKey],['sessionStorage','ogilga:bill-records:'+GA+':v1']])try{
 for(const [raw,value] of JSON.parse(globalThis[storage].getItem(key)||'[]')){
  const q=query(new URLSearchParams(raw));if(valid(value?.record,q))putMemory(q.toString(),value);
 }
}catch{}
let writes=Promise.resolve();
function remember(id,value){
 value=putMemory(id,value);
 // A small synchronous fallback also works where Cache Storage is unavailable.
 try{const recent=[...records].filter(([,v])=>v.record.markup.length<500000).slice(-4);localStorage.setItem(backupKey,JSON.stringify(recent));}catch{}
 writes=writes.catch(()=>{}).then(async()=>{
  try{
   const cache=await caches.open(cacheName),text=JSON.stringify(value);
   if(text.length>8*1024*1024)return;
   await cache.delete(storageUrl(id));await cache.put(storageUrl(id),new Response(text,{headers:{'content-type':'application/json','x-ogilga-bytes':String(new TextEncoder().encode(text).byteLength)}}));
   const keys=await cache.keys(),sizes=await Promise.all(keys.map(async k=>Number((await cache.match(k))?.headers.get('x-ogilga-bytes'))||0));
   let total=sizes.reduce((a,b)=>a+b,0),remaining=keys.length;
   for(let i=0;i<keys.length&&(remaining>200||total>32*1024*1024);i++){await cache.delete(keys[i]);total-=sizes[i];remaining--;}
  }catch{/* The in-memory and recent-record copies remain usable. */}
 });
}
export function cachedBill(params){try{return records.get(query(params).toString())?.record||null;}catch{return null;}}
export function readBill(params){
 const q=query(params),id=q.toString();
 if(records.has(id))return Promise.resolve(records.get(id).record);
 if(reading.has(id))return reading.get(id);
 const task=(async()=>{
  try{const response=await(await caches.open(cacheName)).match(storageUrl(id));if(response){const value=await response.json();if(valid(value.record,q)){putMemory(id,value);return value.record;}}}catch{}
  // Bundled overview snapshots exist only for the 104th.
  // A saved full text is used only for the exact document it was saved from.
  if(GA!==104||q.has('parent'))return null;
  try{
   const name='104-'+q.get('type')+q.get('number').padStart(4,'0')+(q.has('document')?'-text':'')+'.json.gz';
   const response=await fetch(new URL('./bill-snapshots/'+name,import.meta.url),{signal:AbortSignal.timeout(3000)});
   if(!response.ok)return null;
   const data=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
   if(q.has('document')&&data.document!==q.get('document'))return null;
   if(!valid(data,q))return null;
   const value=putMemory(id,{at:0,record:data});return value.record;
  }catch{return null;}
 })().finally(()=>reading.delete(id));reading.set(id,task);return task;
}
export function refreshBill(params){
 const q=query(params),id=q.toString();if(pending.has(id))return pending.get(id);
 const task=(async()=>{
  let response=await fetch(apiBase+'bill?'+id,{signal:AbortSignal.timeout(30000)});
  if([502,503,504].includes(response.status)){await new Promise(r=>setTimeout(r,600));response=await fetch(apiBase+'bill?'+id,{signal:AbortSignal.timeout(30000)});}
  if(!response.ok)throw Error('Unavailable');const data=await response.json();
  if(!valid(data,q))throw Error('Invalid bill record');
  const value={at:Date.now(),record:data};remember(id,value);return records.get(id)?.record||data;
 })().finally(()=>pending.delete(id));pending.set(id,task);return task;
}
export async function requestBill(params,{onUpdate,signal}={}){
 const q=query(params),id=q.toString(),saved=await readBill(q);
 if(saved){
  if(Date.now()-(records.get(id)?.at||0)>=60000){
   // Never await this refresh on the rendering path, and never discard a usable snapshot on failure.
   void refreshBill(q).then(data=>{if(!signal?.aborted)onUpdate?.(data);}).catch(()=>{});
  }
  return saved;
 }
 return refreshBill(q);
}
