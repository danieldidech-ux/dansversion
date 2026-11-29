import {apiBase} from './api-url.mjs';
const pending=new Map(),records=new Map(),key='ogilga:bill-records:104:v1';
try{for(const [id,data] of JSON.parse(sessionStorage.getItem(key)||'[]'))if(data?.record?.markup&&Date.now()-data.at<300000)records.set(id,data);}catch{}
const idFor=q=>new URLSearchParams([...q].filter(([k])=>['type','number','document','parent'].includes(k)).sort(([a],[b])=>a.localeCompare(b))).toString();
export function cachedBill(q){const data=records.get(idFor(q));return data&&Date.now()-data.at<60000?data.record:null;}
export function requestBill(q){
  const id=idFor(q),record=cachedBill(q);if(record)return Promise.resolve(record);
  if(pending.has(id))return pending.get(id);
  const task=(async()=>{
    let response=await fetch(apiBase+'bill?'+id,{signal:AbortSignal.timeout(30000)});
    if([502,503,504].includes(response.status)){await new Promise(r=>setTimeout(r,600));response=await fetch(apiBase+'bill?'+id,{signal:AbortSignal.timeout(30000)});}
    if(!response.ok)throw Error('Unavailable');const data=await response.json();
    if(typeof data.markup!=='string')throw Error('Invalid record');
    records.delete(id);records.set(id,{at:Date.now(),record:data});while(records.size>8)records.delete(records.keys().next().value);
    try{sessionStorage.setItem(key,JSON.stringify([...records]));}catch{}
    return data;
  })().finally(()=>pending.delete(id));pending.set(id,task);return task;
}
