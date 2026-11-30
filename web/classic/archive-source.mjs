import {assemblyFor} from './assemblies.mjs';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';

export function archiveTarget(number,value='/Legislation') {
  const assembly=assemblyFor(number);if(!assembly||assembly.number===104)throw Error('Invalid historical assembly');
  const url=new URL(value,'https://www.ilga.gov');
  if(url.protocol!=='https:'||!['www.ilga.gov','ilga.gov','lrb.ilga.gov'].includes(url.hostname)||url.username||url.password||url.port)throw Error('Invalid archive source');
  if(!/^\/(?:Legislation(?:\/|$)|(?:House|Senate)\/(?:Members|Committees|Hearings|Rules|Schedules|Journals|Transcripts|AudioVideo)(?:\/|$)|Reports(?:\/|$)|Search(?:\/|$)|Documents\/|Uploads\/)/i.test(url.pathname))throw Error('Unsupported archive source');
  if(/(?:Create|Submit|Delete|Update|SignIn|Logout|ExportWitnessSlips)/i.test(url.pathname)||url.search.length>4096)throw Error('Unsupported archive action');
  for(const [key,value] of url.searchParams)if(key.toLowerCase()==='gaid'&&Number(value)!==assembly.id)throw Error('Assembly mismatch');
  url.hash='';url.hostname='www.ilga.gov';url.searchParams.sort();
  return {assembly,url,key:assembly.number+'|'+url.pathname+url.search};
}
export const archiveFile=key=>createHash('sha256').update(key).digest('hex')+'.json.gz';
export function archiveCookie(number) {
  const a=assemblyFor(number);if(!a)throw Error('Invalid assembly');
  return 'ILGA.Web.GAId='+a.id+'; ILGA.Web.GANum='+a.number+'; ILGA.Web.GALabel='+encodeURIComponent(a.label);
}
export function parseArchivePage(page,number) {
  const a=assemblyFor(number);if(!a)throw Error('Invalid assembly');
  // Fail closed if ILGA silently switches a historical request to a different GA.
  const main=page.html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1];
  if(!main)throw Error('Historical content unavailable');
  const labels=[...main.matchAll(/\b(\d{2,3})(?:st|nd|rd|th)\s+General Assembly/gi)].map(m=>Number(m[1]));
  if(labels.length&&labels.some(n=>n!==a.number))throw Error('Historical assembly mismatch');
  const witnesses={};
  for(const m of page.html.matchAll(/<script\b[^>]*id=["']witness-(proponent|opponent|nopos)-data["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    const data=JSON.parse(m[2]);if(Array.isArray(data))witnesses[m[1]]=data;
  }
  return {ga:a.number,markup:main.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,''),officialUrl:page.officialUrl,retrievedAt:page.retrievedAt,witnesses};
}
const records=new Map(),pending=new Map();
export async function archiveRecord(number,value,loadPage,{fresh=false}={}) {
  const {assembly,url,key}=archiveTarget(number,value);
  let saved=records.get(key);
  if(!saved)try{saved=JSON.parse(gunzipSync(readFileSync(new URL('./archive-snapshots/'+archiveFile(key),import.meta.url))));if(saved.ga!==assembly.number)throw Error('Mismatch');}catch{saved=null;}
  async function refresh(){
    if(pending.has(key))return pending.get(key);
    const task=(async()=>{
      const page=await loadPage(url.href,false,assembly.number),data=parseArchivePage(page,assembly.number);
      const stream=page.html.match(/fetch\(['"](\/Legislation\/BillStatus\/WitnessSlipsStream\?[^'"]+)['"]\)/i)?.[1];
      if(stream)data.witnessMarkup=(await loadPage(new URL(stream,url).href,false,assembly.number)).html;
      records.delete(key);records.set(key,data);while(records.size>80)records.delete(records.keys().next().value);return data;
    })().finally(()=>pending.delete(key));pending.set(key,task);return task;
  }
  if(saved&&!fresh){if(Date.now()-Date.parse(saved.retrievedAt)>86400000)void refresh().catch(()=>{});return saved;}
  return refresh();
}
