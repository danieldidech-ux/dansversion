import {snapshotKey} from './snapshot-key.mjs?v=78045a51d3cf';
const memory=new Map(),pending=new Map(),cacheName='ogilga-reader-pages-v1';
const file=key=>new URL('./snapshots/'+key+'.json.gz',import.meta.url);
const storageUrl=key=>new URL('./saved-page/'+key,import.meta.url).href;
function valid(data){return data&&Number.isFinite(Date.parse(data.retrievedAt))&&(typeof data.markup==='string'||Array.isArray(data.ranges));}
export async function rememberPage(params,data){
  const key=snapshotKey(params);if(!key||!valid(data))return;
  const old=memory.get(key);if(old&&Date.parse(old.retrievedAt)>Date.parse(data.retrievedAt))return;
  memory.delete(key);memory.set(key,data);while(memory.size>40)memory.delete(memory.keys().next().value);
  try{const cache=await caches.open(cacheName);await cache.put(storageUrl(key),new Response(JSON.stringify(data),{headers:{'content-type':'application/json'}}));const keys=await cache.keys();for(const entry of keys.slice(0,Math.max(0,keys.length-40)))await cache.delete(entry);}catch{}
}
export function readSavedPage(params){
  const key=snapshotKey(params);if(!key)return Promise.resolve(null);
  if(memory.has(key))return Promise.resolve(memory.get(key));
  if(pending.has(key))return pending.get(key);
  const task=(async()=>{
    try{const cached=await(await caches.open(cacheName)).match(storageUrl(key));if(cached){const data=await cached.json();if(valid(data)){memory.set(key,data);while(memory.size>40)memory.delete(memory.keys().next().value);return data;}}}catch{}
    try{const response=await fetch(file(key));if(!response.ok)throw Error('No saved page');const stream=response.body.pipeThrough(new DecompressionStream('gzip'));const data=await new Response(stream).json();if(!valid(data))throw Error('Invalid saved page');memory.set(key,data);while(memory.size>40)memory.delete(memory.keys().next().value);return data;}catch{return null;}
  })().finally(()=>pending.delete(key));pending.set(key,task);return task;
}
function fingerprint(data){return JSON.stringify(data.markup!==undefined?data.markup.replace(/<input\b(?=[^>]*\btype=["']hidden["'])[^>]*>/gi,''):{ranges:data.ranges,acts:data.acts?.map(({act,number,actUrl,sequence})=>({act,number,actUrl,sequence}))});}
function place(root){return {top:scrollY,details:[...root.querySelectorAll('details')].map(d=>d.open),checks:[...root.querySelectorAll('input[type=checkbox]')].map(i=>i.checked),focus:root.contains(document.activeElement)?{id:document.activeElement.id,href:document.activeElement.getAttribute('href')}:null};}
function restore(root,saved){
  [...root.querySelectorAll('details')].forEach((d,i)=>{if(saved.details[i]!==undefined)d.open=saved.details[i];});
  [...root.querySelectorAll('input[type=checkbox]')].forEach((d,i)=>{if(saved.checks[i]!==undefined)d.checked=saved.checks[i];});
  requestAnimationFrame(()=>{scrollTo(0,saved.top);const f=saved.focus;if(f){const target=f.id?document.getElementById(f.id):[...root.querySelectorAll('a')].find(a=>a.getAttribute('href')===f.href);target?.focus({preventScroll:true});}});
}
export async function showSavedPage({params,url,root,render,onError}){
  let current=null;
  function apply(data){if(current&&Date.parse(data.retrievedAt)<Date.parse(current.retrievedAt))return;if(current&&fingerprint(current)===fingerprint(data)){current=data;return;}const saved=current?place(root):null;render(data);current=data;if(saved)restore(root,saved);}
  const saved=await readSavedPage(params);
  if(saved){try{apply(saved);}catch{}}
  const ttl=params.get('view')==='statutes'?300000:60000;
  if(current&&(params.get('view')==='publicact'||Date.now()-Date.parse(current.retrievedAt)<ttl))return;
  // Rendering is independent of upstream latency, including on a first visit.
  const refresh=(async()=>{try{const response=await fetch(url,{signal:AbortSignal.timeout(20000)});if(!response.ok)throw Error('Official source unavailable');const data=await response.json();if(!valid(data))throw Error('Invalid official record');apply(data);void rememberPage(params,data);}catch{if(!current)onError();}})();
  if(!current)await refresh;
}
export function installSnapshotPrefetch(){
  let active=0;const queued=new Set();
  function warm(event){const a=event.target.closest?.('a[href]');if(!a)return;const url=new URL(a.href,location.href);if(url.origin!==location.origin)return;const key=snapshotKey(url.searchParams);if(!key||memory.has(key)||queued.has(key)||active>=2)return;queued.add(key);active++;readSavedPage(url.searchParams).finally(()=>{active--;queued.delete(key);});}
  document.addEventListener('pointerover',warm,{passive:true});document.addEventListener('focusin',warm);document.addEventListener('touchstart',warm,{passive:true});
}
