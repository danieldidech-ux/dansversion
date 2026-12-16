import {currentAssembly} from './assembly-lifecycle.mjs?v=78045a51d3cf';
export const scheduleName=(chamber,tab='')=>'schedules-'+currentAssembly()+'-'+chamber+(tab==='legislation'?'-legislation':'')+'.json';
export function validSchedule(data,chamber,tab=''){
 try{
  const u=new URL(data.officialUrl);
  return data.ga===currentAssembly()&&Number.isFinite(Date.parse(data.retrievedAt))&&
   typeof data.markup==='string'&&/Daily Calendar|Hearing Schedules|Session Schedule|Legislation In Hearings|Legislation in Committee/i.test(data.markup)&&
   ['www.ilga.gov','ilga.gov'].includes(u.hostname)&&u.protocol==='https:'&&
   u.pathname.toLowerCase()===('/'+chamber+'/Schedules'+(tab==='legislation'?'/Legislation':'')).toLowerCase();
 }catch{return false;}
}
export async function loadSchedule({chamber,tab='',url,render,onError,fetcher=fetch,storage=globalThis.localStorage}){
 const name=scheduleName(chamber,tab),key='ogilga:'+name;
 let current=null,liveDone=false,liveFailed=false;
 function apply(data,live=false){
  if(!validSchedule(data,chamber,tab))throw Error('Invalid schedule');
  if(current&&Date.parse(current.retrievedAt)>Date.parse(data.retrievedAt))return;
  render(data,{refreshing:!live&&!liveDone,failed:!live&&liveFailed});current=data;
 }
 try{const saved=JSON.parse(storage?.getItem(key)||'null');if(saved)apply(saved);}catch{}
 // Start both requests together. A sleeping data service never holds up the saved page.
 const snapshot=(async()=>{
  try{const r=await fetcher(new URL('./'+name,import.meta.url),{signal:AbortSignal.timeout(5000)});
   if(!r.ok)throw Error();apply(await r.json());
  }catch{}
 })();
 const refresh=(async()=>{
  try{
   const r=await fetcher(url,{signal:AbortSignal.timeout(35000)});
   if(!r.ok)throw Error();const data={...await r.json(),ga:currentAssembly()};
   apply(data,true);liveDone=true;
   try{storage?.setItem(key,JSON.stringify(data));}catch{}
  }catch{liveDone=true;liveFailed=true;await snapshot;onError(current);}
 })();
 await Promise.all([snapshot,refresh]);
}
// ILGA labels schedule panels relative to the day it was read. A saved copy from an
// earlier Central day must not keep calling that day "Today".
const centralDay=t=>new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',year:'numeric',month:'numeric',day:'numeric'}).format(new Date(t));
export function periodHeading(period,retrievedAt,now=Date.now()){
 const current=centralDay(retrievedAt)===centralDay(now);
 if(current)return period==='Today'?'Today':'This '+period.toLowerCase();
 const label=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',weekday:'short',month:'short',day:'numeric'}).format(new Date(retrievedAt));
 return period==='Today'?label+' (day of last check)':period==='Week'?'Week of last check ('+label+')':'Month of last check ('+label+')';
}
export const scheduleIsFromEarlierDay=(retrievedAt,now=Date.now())=>centralDay(retrievedAt)!==centralDay(now);
