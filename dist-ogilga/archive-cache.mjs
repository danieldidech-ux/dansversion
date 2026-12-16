import {historicalAssembly,frozenSnapshot} from './assembly-lifecycle.mjs?v=78045a51d3cf';
import index from './archive-index.mjs?v=78045a51d3cf';
import {apiBase} from './api-url.mjs?v=78045a51d3cf';
const memory=new Map(),pending=new Map(),cacheName='ogilga-archives-v1';
export function archiveKey(ga,source){const u=new URL(source,'https://www.ilga.gov');u.hash='';u.searchParams.sort();return ga+'|'+u.pathname+u.search;}
const storageKey=key=>new URL('./archive-cache/'+encodeURIComponent(key),import.meta.url).href;
function keep(key,data){memory.delete(key);memory.set(key,data);while(memory.size>20)memory.delete(memory.keys().next().value);return data;}
function valid(ga,data){return data?.ga===Number(ga)&&typeof data.markup==='string'&&Number.isFinite(Date.parse(data.retrievedAt));}
async function remember(key,data){keep(key,data);try{const cache=await caches.open(cacheName);await cache.put(storageKey(key),new Response(JSON.stringify(data)));const keys=await cache.keys();for(const old of keys.slice(0,Math.max(0,keys.length-80)))await cache.delete(old);}catch{}}
export async function savedArchive(ga,source){
 const key=archiveKey(ga,source);if(memory.has(key))return memory.get(key);
 try{const r=await(await caches.open(cacheName)).match(storageKey(key));if(r){const data=await r.json();if(valid(ga,data)&&Date.parse(data.retrievedAt)>=Date.parse(index[key]?.retrievedAt||'1970-01-01'))return keep(key,data);}}catch{}
 const file=index[key]?.file;if(!file)return null;
 try{const r=await fetch(new URL('./archive-snapshots/'+file,import.meta.url));if(!r.ok)throw Error();const data=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json();if(!valid(ga,data))throw Error();return keep(key,data);}catch{return null;}
}
export function refreshArchive(ga,source){
 const key=archiveKey(ga,source);if(pending.has(key))return pending.get(key);
 const task=(async()=>{const r=await fetch(apiBase+'archive?'+new URLSearchParams({ga,source}),{signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('Archive unavailable');const data=await r.json();if(!valid(ga,data))throw Error('Assembly mismatch');await remember(key,data);return data;})().finally(()=>pending.delete(key));pending.set(key,task);return task;
}
export async function showArchive({ga,source,render,onError}){
 const saved=await savedArchive(ga,source);if(saved)await render(saved);
 if(saved&&(frozenSnapshot(ga,saved.retrievedAt)||Date.now()-Date.parse(saved.retrievedAt)<60000))return;
 try{const next=await refreshArchive(ga,source);if(!saved||next.markup!==saved.markup)await render(next);}catch{if(!saved)onError();}
}
export function prefetchArchives(root){let active=0;const queued=new Set();function warm(e){const a=e.target.closest?.('a');if(!a)return;const u=new URL(a.href),ga=u.searchParams.get('ga'),source=u.searchParams.get('source');if(u.origin!==location.origin||u.searchParams.get('view')!=='archive'||!source||active>=2)return;const key=archiveKey(ga,source);if(queued.has(key))return;queued.add(key);active++;savedArchive(ga,source).then(saved=>saved||refreshArchive(ga,source)).catch(()=>{}).finally(()=>active--);}root.addEventListener('pointerover',warm,{passive:true});root.addEventListener('focusin',warm);root.addEventListener('touchstart',warm,{passive:true});}
