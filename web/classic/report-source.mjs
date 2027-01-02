// The feed's Legislative Reports: ILGA's on-request reports read live, and the saved
// copies of its standing reports (report-store.mjs).
import {readFile} from 'node:fs/promises';
import {assemblyFor} from './assemblies.mjs';
import {parseReportPage} from './report-parse.mjs';
import {reportById,savedInquiries,openingReports,assemblyYears,archivedReports,firstArchivedReports} from './reports-data.mjs';
import {readIndex,readPart} from './report-store.mjs';
import {gunzipSync} from 'node:zlib';
import {billVotes} from './vote-record.mjs';
import {statuteBills} from './statute-index.mjs';

const origin='https://www.ilga.gov';
// Only this many bytes of saved reports stay in memory.
const KEEP=24*1024*1024,FRESH=300_000;

function day(value,ga){
 const m=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);if(!m)return null;
 const date=new Date(value+'T12:00:00Z');if(Number.isNaN(date.valueOf())||date.toISOString().slice(0,10)!==value)return null;
 // An assembly runs from January of its first year into January after its second.
 const [first,second]=assemblyYears(ga);if(Number(m[1])<first||value>(second+1)+'-01-31')return null;
 return m[2]+'/'+m[3]+'/'+m[1];
}
// The official address of an on-request report, or null for anything else.
export function liveReportUrl(report,params,assembly){
 if(!report||report.file||savedInquiries.includes(report.id))return null;
 if(report.inquiry)return origin+'/reports/inquiry?'+new URLSearchParams({Report:report.inquiry,ChamberID:report.chamber});
 const [type,number]=report.id.split('-'),q=new URLSearchParams({t:type,k:number,ga:String(assembly.id)});
 if(report.by==='year'){if(!['1','2'].includes(params.get('year')))return null;q.set('y',params.get('year'));}
 else{const date=day(params.get('date'),assembly.number);if(!date)return null;q.set('d',date);
  if(report.by==='range'){const end=day(params.get('end'),assembly.number);if(!end||params.get('end')<params.get('date'))return null;q.set('d2',end);}}
 q.set('h',report.title);return origin+'/Reports/Preview?'+q;
}
export function createReportSource({
 dataOrigin=process.env.REPORT_DATA_ORIGIN||'https://raw.githubusercontent.com/danieldidech-ux/dansversion/report-data/',
 read=async name=>{
  if(process.env.REPORT_DATA_DIR)return readFile(process.env.REPORT_DATA_DIR+'/'+name);
  const r=await fetch(dataOrigin+name,{signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('Saved report unavailable');return Buffer.from(await r.arrayBuffer());
 }}={}){
 let manifest=null,manifestAt=0,manifestTask=null;const files=new Map(),pending=new Map();let bytes=0;
 function refresh(){return manifestTask||=read('manifest.json').then(b=>{const next=JSON.parse(b);if(next.version!==1||!next.reports)throw Error('Invalid report list');manifest=next;manifestAt=Date.now();return next;}).finally(()=>manifestTask=null);}
 async function list(fresh=false){
  if(!manifest||fresh)return refresh();
  if(Date.now()-manifestAt>FRESH)void refresh().catch(()=>{manifestAt=Date.now()-FRESH+30_000;});
  return manifest;
 }
 async function load(name){
  if(!/^files\/[a-f0-9]{24}\.bin$/.test(name))throw Error('Invalid report file');
  if(files.has(name)){const b=files.get(name);files.delete(name);files.set(name,b);return b;}
  if(!pending.has(name))pending.set(name,read(name).then(b=>{files.set(name,b);bytes+=b.length;while(bytes>KEEP&&files.size>1){const [old,was]=files.entries().next().value;files.delete(old);bytes-=was.length;}return b;}).finally(()=>pending.delete(name)));
  return pending.get(name);
 }
 async function saved(ga,id,part){
  const key=ga+'/'+id;let entry=(await list()).reports[key];if(!entry)return null;
  let file;try{file=await load(entry.file);}catch{entry=(await list(true)).reports[key];if(!entry)return null;file=await load(entry.file);}
  const index=readIndex(file),number=part===null?0:Number(part),blocks=readPart(file,number);if(!blocks)return null;
  return {...index,parts:index.parts.map(({at,z,...p})=>p),part:number,blocks,source:entry.source,retrievedAt:manifest.updatedAt};
 }
 // ILGA's two long lists of bills in the opposite chamber give each bill's short title and both
 // sponsors, which its other reports on the same bills leave out.
 async function billsInOpposite(ga){
  const found=new Map();
  for(const [id,chamber] of [['house-bills-in-senate','Senate'],['senate-bills-in-house','House']]){
   try{
    const entry=(await list()).reports[ga+'/'+id];if(!entry)continue;const file=await load(entry.file);
    for(const n of readIndex(file).parts.keys())for(const b of readPart(file,n))if(b.head?.join()==='Bill,Sponsors,Description,Last Action')for(const row of b.rows){
     const [first,second]=String(row[1]).split('\n');found.set(String(row[0]).split(' ')[0],{sponsors:first+'\n'+(second||'No '+chamber+' sponsor'),title:String(row[2]).split('\n')[0]});}
   }catch{/* The report still shows what it holds itself. */}
  }
  return found;
 }
 async function withOppositeSponsors(ga,data){
  const found=await billsInOpposite(ga);if(!found.size)return data;
  return {...data,blocks:data.blocks.map(b=>b.head?.[0]==='Bill'&&b.head[1]==='Sponsor'?{...b,head:['Bill','Sponsors',...b.head.slice(2)],rows:b.rows.map(row=>{const bill=found.get(String(row[0]).split(' ')[0]);return bill&&row.length>1?[row[0],bill.sponsors,...row.slice(2)]:row;})}:b)};
 }
 // ILGA's file of these synopses cuts a long line of sponsors short. Its synopses of all bills do not.
 async function wholeSponsors(ga,b){
  try{
   const entry=(await list()).reports[ga+'/bill-synopsis-all-introduced-bills-with-last-action-cumulative'];if(!entry)return b;
   const [,type,number]=b.n.match(/^([A-Z]+)(\d+)$/),file=await load(entry.file),parts=readIndex(file).parts;
   for(const [n,p] of parts.entries())if(!p.r||p.r[0]===type&&p.r[1]<=Number(number)&&Number(number)<=p.r[2]){
    const same=readPart(file,n).find(x=>x.k==='syn'&&x.n===b.n);if(same)return {...b,s:b.s.map((line,i)=>same.s[i]?.startsWith(line.replace(/\)$/,''))?same.s[i]:line)};}
  }catch{/* ILGA's shorter line stays. */}
  return b;
 }
 // The synopses of these bills open one at a time from a single list of them all.
 async function openingList(ga,id,bill){
  const entry=(await list()).reports[ga+'/'+id];if(!entry)return null;
  const file=await load(entry.file),{parts,...info}=readIndex(file),all=[...parts.keys()].flatMap(n=>readPart(file,n)).filter(b=>b.k==='syn');
  const data={...info,parts:[],part:0,source:entry.source,retrievedAt:manifest.updatedAt};
  if(bill){const one=all.find(b=>b.n===bill);return one?{...data,blocks:[await wholeSponsors(ga,one)]}:null;}
  const found=await billsInOpposite(ga);
  return {...data,blocks:all.length?[{k:'open',rows:all.map(b=>[b.n,found.get(b.n)?.title||'',found.get(b.n)?.sponsors||''])}]:[]};
 }
 // Each assembly's floor votes by district (scripts/build-vote-maps.mjs), about half a megabyte each.
 const votes=new Map();
 async function voteFile(ga,fresh=false){
  const file=(await list(fresh)).votes?.[ga]?.file;if(!file)return null;
  if(!/^votes\/\d{3}-[a-f0-9]{24}\.json\.gz$/.test(file))throw Error('Invalid vote file');
  if(votes.get(ga)?.file!==file){
   const task=read(file).then(b=>JSON.parse(gunzipSync(b)));votes.set(ga,{file,task});task.catch(()=>{if(votes.get(ga)?.task===task)votes.delete(ga);});
  }
  return votes.get(ga).task;
 }
 // The current assembly's bills by the section of law they name (scripts/build-statute-bills.mjs).
 let named=null;
 async function statuteFile(ga,fresh=false){
  const file=(await list(fresh)).statutes?.[ga]?.file;if(!file)return null;
  if(!/^statutes\/\d{3}-[a-f0-9]{24}\.json\.gz$/.test(file))throw Error('Invalid statute list');
  if(named?.file!==file){const mine={file,task:read(file).then(b=>JSON.parse(gunzipSync(b)))};named=mine;mine.task.catch(()=>{if(named===mine)named=null;});}
  return named.task;
 }
 return {
  async statutes(ga,act,section){
   let data;try{data=await statuteFile(ga);}catch{data=await statuteFile(ga,true);}
   // A new assembly has no list until its first bills are saved.
   return statuteBills(data||{ga,bills:{},acts:{}},act,section);
  },
  async votes(ga,bill,session){
   let data;try{data=await voteFile(ga);}catch{data=await voteFile(ga,true);}
   // A special session has bills with the same numbers; the saved votes are the regular session's.
   const regular=(await list()).assemblies?.[ga]?.session;
   if(!data||session&&regular&&session!==String(regular))return {ga,votes:[],seatings:{}};
   return billVotes(data,bill);
  },
  // Which saved reports exist for an assembly, for the report list.
  async list(ga){const {reports,assemblies}=await list(),found={};for(const [key,r] of Object.entries(reports)){const [n,id]=key.split('/');if(Number(n)===ga)found[id]={issued:r.issued,empty:r.empty};}
   // For the health check: the copies are recent and ILGA's list is still the one shown here.
   const current=Date.now()-Date.parse(manifest.updatedAt)<6*3600_000&&!manifest.listChanges?.length;
   return {ga,reports:found,session:assemblies?.[ga]?.session||null,retrievedAt:manifest.updatedAt,current};},
  async report(ga,params,loadPage){
   const id=params.get('report')||'',part=params.get('part');
   if(part!==null&&!/^\d{1,4}$/.test(part))return null;
   const archived=ga<104,report=reportById(id);
   if(archived?!(ga>=firstArchivedReports&&archivedReports.some(r=>r[0]===id)):!report)return null;
   if(archived||report.file||savedInquiries.includes(id)){
    const bill=params.get('bill');if(bill!==null&&!/^[A-Z]{2,5}\d{4,7}(?: · [\w ]{1,40})?$/.test(bill))return null;
    let data=openingReports.includes(id)?await openingList(ga,id,bill):await saved(ga,id,part);if(!data)return {missing:true};
    if(id==='bills-in-opposite-chamber-with-description')data=await withOppositeSponsors(ga,data);
    return {...data,session:(await list()).assemblies?.[ga]?.session||null};
   }
   const assembly=assemblyFor(ga),url=assembly&&liveReportUrl(report,params,assembly);if(!url)return null;
   const page=await loadPage(url,false,ga),data=parseReportPage(page.html,{id});
   // ILGA's heading always names the current assembly, so check the bills themselves.
   if(data.gaIds.some(n=>Number(n)!==assembly.id))throw Error('Report assembly mismatch');
   delete data.gaIds;
   return {...data,id,ga,source:page.officialUrl,retrievedAt:page.retrievedAt};
  }
 };
}
