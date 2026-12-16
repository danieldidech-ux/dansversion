import catalog from './bill-index-data.mjs?v=78045a51d3cf';
import {currentAssembly} from './assembly-lifecycle.mjs?v=78045a51d3cf';
const key='ogilga:bill-ranges:'+currentAssembly()+':v1';
const ranges=new Map();
function valid(data,type,first,last){
  return data&&Number.isFinite(Date.parse(data.retrievedAt))&&Array.isArray(data.bills)&&data.bills.length<=100&&data.bills.every(b=>{
    if(typeof b.title!=='string'||typeof b.number!=='string'||!b.number.startsWith(type))return false;
    const n=Number(b.number.slice(type.length));
    try{const u=new URL(b.url),q=u.searchParams;return Number.isInteger(n)&&n>=first&&n<=last&&u.protocol==='https:'&&['ilga.gov','www.ilga.gov'].includes(u.hostname)&&/^\/Legislation\/BillStatus\/?$/i.test(u.pathname)&&q.get('DocTypeID')===type&&Number(q.get('DocNum'))===n;}catch{return false;}
  });
}
try{for(const [id,value] of JSON.parse(sessionStorage.getItem(key)||'[]'))ranges.set(id,value);}catch{}
export function savedRange(type,first,last){
  const snapshot=currentAssembly()===104&&catalog.ranges.find(r=>r.type===type&&r.first===first);
  const base=snapshot&&{retrievedAt:snapshot.retrievedAt,bills:snapshot.bills.filter(([n])=>n<=last).map(([n,title,source])=>({number:type+String(n).padStart(4,'0'),title,url:/^\d+$/.test(source)?'https://ilga.gov/Legislation/BillStatus?'+new URLSearchParams({DocNum:n,GAID:'18',DocTypeID:type,LegId:source,SessionID:'114'}):source,stale:true}))};
  const saved=ranges.get(type+':'+first+':'+last);
  if(valid(saved,type,first,last)&&(!base||Date.parse(saved.retrievedAt)>=Date.parse(base.retrievedAt)))return structuredClone(saved);
  return base&&valid(base,type,first,last)?base:null;
}
export function rememberRange(type,first,last,data){
  if(!valid(data,type,first,last))return;
  // Sponsor snapshots have their own cache. Keep this cache small and reusable.
  const saved={retrievedAt:data.retrievedAt,bills:data.bills.map(({number,title,url})=>({number,title,url,stale:true}))};
  const id=type+':'+first+':'+last;ranges.delete(id);ranges.set(id,saved);
  while(ranges.size>8)ranges.delete(ranges.keys().next().value);
  try{sessionStorage.setItem(key,JSON.stringify([...ranges]));}catch{}
}
