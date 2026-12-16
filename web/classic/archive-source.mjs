import {currentAssembly,historicalAssembly,frozenSnapshot} from './assembly-lifecycle.mjs';
import {sourceLinks} from '../../source-links.mjs';
import {assemblyFor} from './assemblies.mjs';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';

export function archiveTarget(number,value='/Legislation') {
  const assembly=assemblyFor(number);if(!assembly||!Number.isInteger(assembly.id)||assembly.number>currentAssembly()||(assembly.number===104&&!historicalAssembly(104)))throw Error('Invalid historical assembly');
  const url=new URL(value,'https://www.ilga.gov');
  if(url.protocol!=='https:'||!['www.ilga.gov','ilga.gov','lrb.ilga.gov'].includes(url.hostname)||url.username||url.password||url.port)throw Error('Invalid archive source');
  if(!/^\/(?:Legislation(?:\/|$)|(?:House|Senate)\/(?:Members|Committees|Hearings|Rules|Schedules|Journals|Transcripts|AudioVideo)(?:\/|$)|Reports(?:\/|$)|Search(?:\/|$)|Documents\/|Uploads\/)/i.test(url.pathname))throw Error('Unsupported archive source');
  if(/(?:Create|Submit|Delete|Update|SignIn|Logout|ExportWitnessSlips)/i.test(url.pathname)||url.search.length>4096)throw Error('Unsupported archive action');
  for(const [key,value] of url.searchParams)if(key.toLowerCase()==='gaid'&&Number(value)!==assembly.id)throw Error('Assembly mismatch');
  url.hash='';url.hostname='www.ilga.gov';url.searchParams.sort();
  return {assembly,url,key:assembly.number+'|'+url.pathname+url.search};
}
export const archiveFile=key=>createHash('sha256').update(key).digest('hex')+'.json.gz';
// The current assembly's ILGA identifiers are discovered at runtime. Until they are
// known, send no assembly cookie so ILGA serves its own default.
export function currentCookie(number=currentAssembly()) {
  return assemblyFor(number)?archiveCookie(number):null;
}
export function archiveCookie(number) {
  const a=assemblyFor(number);if(!a)throw Error('Invalid assembly');
  return 'ILGA.Web.GAId='+a.id+'; ILGA.Web.GANum='+a.number+'; ILGA.Web.GALabel='+encodeURIComponent(a.label);
}
export function parseArchivePage(page,number) {
  const a=assemblyFor(number);if(!a)throw Error('Invalid assembly');
  // Fail closed if ILGA silently switches a historical request to a different GA.
  const main=page.html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]||(/^\/Documents\//i.test(new URL(page.officialUrl).pathname)?page.html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1]:null);
  if(!main)throw Error('Historical content unavailable');
  const headings=[...main.matchAll(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/gi)].map(m=>m[1]).join(' ');
  const labels=[...headings.matchAll(/\b(\d{2,3})(?:st|nd|rd|th)\s+General Assembly/gi)].map(m=>Number(m[1]));
  if(labels.length&&labels.some(n=>n!==a.number))throw Error('Historical assembly mismatch');
  const source=new URL(page.officialUrl);
  if(/^\/Legislation\/(RegularSession|SpecialSession)\/[A-Z]+$/i.test(source.pathname)){const first=Number(source.searchParams.get('num1')),last=Number(source.searchParams.get('num2'));if(first&&last)for(const u of sourceLinks(main,source))if(/^\/Legislation\/BillStatus$/i.test(u.pathname)){const number=Number(u.searchParams.get('DocNum'));if(number&&(number<first||number>last))throw Error('Historical bill range mismatch');}}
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
      if(/^\/Search\/?$/i.test(url.pathname))return archiveSearch(assembly,url,loadPage);
      const page=await loadPage(url.href,false,assembly.number),data=parseArchivePage(page,assembly.number);
      const stream=page.html.match(/fetch\(['"](\/Legislation\/BillStatus\/WitnessSlipsStream\?[^'"]+)['"]\)/i)?.[1];
      if(stream)data.witnessMarkup=(await loadPage(new URL(stream,url).href,false,assembly.number)).html;
      records.delete(key);records.set(key,data);while(records.size>80)records.delete(records.keys().next().value);return data;
    })().finally(()=>pending.delete(key));pending.set(key,task);return task;
  }
  // Closed assemblies are immutable snapshots, including explicit client refreshes.
  if(saved&&frozenSnapshot(number,saved.retrievedAt))return saved;
  if(saved&&!fresh){if(Date.now()-Date.parse(saved.retrievedAt)>60000)void refresh().catch(()=>{});return saved;}
  return refresh();
}

const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function archiveSearch(assembly,url,loadPage){
 const q=(url.searchParams.get('q')||'').trim().slice(0,500),kind=['Legis','PublicActs','Journals','Transcripts'].includes(url.searchParams.get('base'))?url.searchParams.get('base'):'Legis';
 const index=Math.max(1,Math.min(10000,Number(url.searchParams.get('page'))||1));
 let markup='<main><h2>Search - '+escape(assembly.label)+'</h2>';
 if(q){
  const api=new URL('https://www.ilga.gov/API/Search/Results');api.search=new URLSearchParams({QueryString:q,PageSize:25,SearchType:kind,PageIndex:index,GAId:assembly.id,GaNumber:assembly.number,ChamberId:'',LegislationType:''});
  const page=await loadPage(api.href,false,assembly.number),data=JSON.parse(page.html);
  if(!Array.isArray(data.results)||data.request&&Number(data.request.gaNumber)!==assembly.number)throw Error('Invalid historical search');
  markup+='<p>'+escape(data.totalFound)+' results for “'+escape(q)+'”</p><ol start="'+((index-1)*25+1)+'">';
  for(const r of data.results){if(r.gaId!=null&&Number(r.gaId)!==assembly.id)throw Error('Search assembly mismatch');
   const path='/Documents'+(r.fullTextPath||'');const title=r.documentABR||r.documentNotation||r.documentName||r.documentTitle||'Document';
   markup+='<li><a href="'+escape(path)+'">'+escape(title)+'</a>';
   if(r.legislationId>1&&r.parentDocumentTypeId){const p=new URLSearchParams({DocNum:r.parentDocumentNumber,DocTypeID:r.parentDocumentTypeId.trim(),GAID:assembly.id,SessionID:r.sessionId,LegID:r.legislationId});markup+=' · <a href="/Legislation/BillStatus?'+escape(p.toString())+'">'+escape(r.parentDocumentTypeId.trim()+' '+r.parentDocumentNumber)+' — Bill status</a>';}
   markup+='<p>'+escape((r.summary||'').replace(/<[^>]*>/g,''))+'</p></li>';
  }
  markup+='</ol><nav>';for(const [n,label] of [[index-1,'Previous results'],[index+1,'Next results']])if(n>0&&(n<index||index*25<data.totalFound))markup+='<a href="/Search?'+escape(new URLSearchParams({q,base:kind,page:n}).toString())+'">'+label+'</a> ';markup+='</nav>';
 }
 markup+='</main>';return parseArchivePage({html:markup,officialUrl:url.href,retrievedAt:new Date().toISOString()},assembly.number);
}
