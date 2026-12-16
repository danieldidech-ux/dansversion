import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash,X509Certificate} from 'node:crypto';
import {rootCertificates,setDefaultCACertificates} from 'node:tls';
import {gunzipSync,gzipSync} from 'node:zlib';
import {archiveCookie,parseArchivePage} from '../web/classic/archive-source.mjs';
import {currentAssembly,readAssemblyIdentity,frozenSnapshot} from '../web/classic/assembly-lifecycle.mjs';
import {registerAssembly} from '../web/classic/assemblies.mjs';
import archiveIndex from '../web/classic/archive-index.mjs';
const pem=await readFile('sectigo-ovr40.pem','utf8'),issuer=new X509Certificate(pem);
if(!issuer.ca||Date.now()<Date.parse(issuer.validFrom)||Date.now()>Date.parse(issuer.validTo)||!rootCertificates.some(p=>{const r=new X509Certificate(p);return r.subject===issuer.issuer&&issuer.verify(r.publicKey);}))throw Error('Invalid TLS intermediate');
setDefaultCACertificates([...rootCertificates,pem]);
const hash=b=>createHash('sha256').update(b).digest('hex');
const clean=s=>s.replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/\s+/g,' ').trim();
const folder='web/classic/records/';
await mkdir(folder+'files',{recursive:true});
const current=currentAssembly();
async function get(url,ga){
 for(let attempt=0;attempt<3;attempt++){
 try{
  let target=new URL(url);
  for(let n=0;n<5;n++){
   if(target.protocol!=='https:'||!['www.ilga.gov','ilga.gov','lrb.ilga.gov'].includes(target.hostname)||target.username||target.password||target.port)throw Error('Invalid official source');
   const r=await fetch(target,{redirect:'manual',signal:AbortSignal.timeout(45000),headers:{cookie:archiveCookie(ga),'user-agent':'OGILGA archive capture'}});
   if([301,302,303,307,308].includes(r.status)){const next=r.headers.get('location');await r.body?.cancel();target=new URL(next,target);continue;}
   if(!r.ok)throw Error('HTTP '+r.status);
   const bytes=Buffer.from(await r.arrayBuffer());if(bytes.length>80*1024*1024)throw Error('Document too large');
   return {bytes,url:target.href,type:r.headers.get('content-type')||''};
  }
 }catch(e){if(attempt===2)throw e;await new Promise(r=>setTimeout(r,1000));}
 }
 throw Error('Redirect limit');
}
if(current>104){
 // Obtain current identity without relying on the previous assembly's cookies.
 const r=await fetch('https://www.ilga.gov/ga',{signal:AbortSignal.timeout(30000)});
 const identity=readAssemblyIdentity(await r.text(),current);if(!identity)throw Error('Assembly not published');registerAssembly(identity);
}
const requested=(process.env.RECORD_ASSEMBLIES||(current>104?'104,'+current:String(current))).split(',').map(Number);
const inventory=[];
for(let ga=77;ga<=Math.min(current,104);ga++)for(const chamber of ['House','Senate'])for(const kind of ['Journals','Transcripts']){
 const item=archiveIndex[ga+'|/'+chamber+'/'+kind];if(!item)continue;
 const data=JSON.parse(gunzipSync(await readFile('web/classic/archive-snapshots/'+item.file)));
 const documents=parse(data,ga,chamber,kind);inventory.push({ga,chamber,kind,count:documents.length,examples:documents.slice(0,2)});
}
console.log('Historical document inventory',JSON.stringify(inventory.map(x=>({ga:x.ga,chamber:x.chamber,kind:x.kind,count:x.count,example:x.examples[0]?.source}))));
function parse(data,ga,chamber,kind){
 const found=new Map();
 for(const m of data.markup.matchAll(/<(option|a)\b[^>]*\b(?:value|href)\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/\1>/gi)){
  let u;try{u=new URL(m[2].replace(/&amp;/gi,'&'),data.officialUrl);}catch{continue;}
  if(u.protocol!=='https:'||!['www.ilga.gov','ilga.gov','lrb.ilga.gov'].includes(u.hostname)||!/\.(pdf|html?)$/i.test(u.pathname))continue;
  if(!/^\/Documents\/(?:House|Senate)\//i.test(u.pathname))continue;
  const pathGa=u.pathname.match(/\/(?:journals|transcripts)\/0*(\d+)\//i)?.[1];const transcriptGa=u.pathname.match(/\/[HS]trans(\d+)\//i)?.[1];if(transcriptGa&&Number(transcriptGa)!==ga)throw Error('Transcript assembly mismatch');
  if(pathGa&&Number(pathGa)!==ga)throw Error('Document assembly mismatch');
  u.hostname='www.ilga.gov';u.hash='';
  if(!found.has(u.href))found.set(u.href,{id:hash(u.href),source:u.href,label:clean(m[3])||u.pathname.split('/').at(-1)});
 }
 return [...found.values()];
}
let savedCount=0,totalBytes=0;const failures=[];
for(const ga of requested)for(const chamber of ['House','Senate'])for(const kind of ['Journals','Transcripts']){
 const path=folder+ga+'-'+chamber+'-'+kind+'.json';
 let previous;try{previous=JSON.parse(await readFile(path));}catch{}
 if(previous&&frozenSnapshot(ga,previous.retrievedAt)){console.log('Frozen',ga,chamber,kind,previous.documents.length);continue;}
 const source='https://www.ilga.gov/'+chamber+'/'+kind;
 let data;
 if(ga<current&&ga!==104&&archiveIndex[ga+'|/'+chamber+'/'+kind])data=JSON.parse(gunzipSync(await readFile('web/classic/archive-snapshots/'+archiveIndex[ga+'|/'+chamber+'/'+kind].file)));
 else {const page=await get(source,ga);data=parseArchivePage({html:page.bytes.toString('utf8'),officialUrl:page.url,retrievedAt:new Date().toISOString()},ga);}
 const documents=parse(data,ga,chamber,kind),old=new Map((previous?.documents||[]).map(d=>[d.id,d]));
 if(ga>=103&&!documents.length)throw Error('No documents parsed for '+source);
 // Merge new documents. Published records are never silently deleted or redownloaded.
 for(const d of previous?.documents||[])if(!documents.some(x=>x.id===d.id))documents.push(d);
 let cursor=0;
 async function worker(){
  while(cursor<documents.length){
   const pos=cursor++,d=documents[pos],prior=old.get(d.id);
   if(prior?.file){const bytes=await readFile(folder+prior.file);if(hash(bytes)!==prior.sha256)throw Error('Saved document checksum mismatch');documents[pos]=prior;continue;}
   let fetched;
   // One unavailable document must not block every other capture. Record it and continue.
   try{fetched=await get(d.source,ga);}catch(e){failures.push({ga,chamber,kind,source:d.source,error:String(e.message||e)});documents[pos]=d;continue;}
   const pdf=/\.pdf$/i.test(new URL(d.source).pathname);
   let bytes=fetched.bytes;
   if(pdf){if(bytes.subarray(0,5).toString()!=='%PDF-'){failures.push({ga,chamber,kind,source:d.source,error:'Response is not a PDF'});documents[pos]=d;continue;}}
   else {const html=bytes.toString('utf8');const markup=html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1];if(!markup){failures.push({ga,chamber,kind,source:d.source,error:'Invalid document HTML'});documents[pos]=d;continue;}bytes=gzipSync(JSON.stringify({markup,source:d.source}));}
   const file='files/'+d.id+(pdf?'.pdf':'.json.gz');
   await writeFile(folder+file,bytes);documents[pos]={...d,file,sha256:hash(bytes),bytes:bytes.length,savedAt:new Date().toISOString()};
   savedCount++;totalBytes+=bytes.length;if(savedCount%50===0)console.log('Saved',savedCount,'documents',Math.round(totalBytes/1024/1024),'MiB');
  }
 }
 await Promise.all([worker(),worker(),worker()]);
 // Documents that failed this run are left out of the manifest and retried next run.
 const kept=documents.filter(d=>d.file);
 const manifest={ga,chamber,kind,source,retrievedAt:data.retrievedAt,documents:kept};
 // Preserve the timestamp when no records have been added.
 if(previous&&ga===current&&JSON.stringify(previous.documents)===JSON.stringify(kept))manifest.retrievedAt=previous.retrievedAt;
 await writeFile(path,JSON.stringify(manifest)+'\n');
 console.log('Directory saved',ga,chamber,kind,kept.length);
}
console.log('Document capture complete',savedCount,'new files',Math.round(totalBytes/1024/1024),'MiB');
// A machine-readable report for the workflow summary and failure alert.
await writeFile(process.env.CAPTURE_REPORT||'capture-report.json',JSON.stringify({finishedAt:new Date().toISOString(),saved:savedCount,bytes:totalBytes,failures},null,1)+'\n');
if(failures.length){console.error('Documents not yet captured:',failures.length);process.exitCode=1;}
