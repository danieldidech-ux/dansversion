// Keeps the saved copies of ILGA's standing reports current. Run every hour by
// .github/workflows/refresh-reports.yml.
//
// ILGA issues these reports as PDF and CSV files, up to 160 MB each, and rewrites them
// through the day. This asks ILGA when each file last changed, downloads only the changed
// ones, reads their text (pdftotext, from poppler-utils), turns it into data with
// web/classic/report-parse.mjs, and saves the result in the folder named by
// REPORT_DATA_DIR, a checkout of the report-data branch.
//
// - Every report is filed under the General Assembly printed on it, so the 104th's last
//   copies stay available after ILGA starts issuing the 105th's.
// - The 93rd through 103rd's reports no longer change and are read once.
// - A report that fails keeps its previous copy.
// - ILGA's own list of reports is compared with web/classic/reports-data.mjs, so a report
//   that ILGA adds, renames or drops is noticed.
import {execFile} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {mkdir,open,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {createInterface} from 'node:readline';
import {promisify} from 'node:util';
import {execFileSync} from 'node:child_process';
import {assemblyFor} from '../web/classic/assemblies.mjs';
import {assemblyContext} from '../web/classic/assembly-context.mjs';
import {currentAssembly} from '../web/classic/assembly-lifecycle.mjs';
import {archiveCookie,currentCookie} from '../web/classic/archive-source.mjs';
import {parseReportPage,parseStandingReport} from '../web/classic/report-parse.mjs';
import {allReports,archivedReports,firstArchivedReports,ordinal,reportById,savedInquiries} from '../web/classic/reports-data.mjs';
import {packReport,partition,readIndex,readPart} from '../web/classic/report-store.mjs';

const run=promisify(execFile),origin='https://www.ilga.gov',folder='/documents/reports/static/';
const dir=process.env.REPORT_DATA_DIR||'report-data',GA=currentAssembly();
const only=process.env.REPORT_ONLY?new RegExp(process.env.REPORT_ONLY):null;
const log={startedAt:new Date().toISOString(),assembly:GA,saved:[],unchanged:0,layout:[],doubts:[],failures:[],listChanges:[]};
const manifest=await readFile(dir+'/manifest.json','utf8').then(JSON.parse).catch(()=>({version:1,reports:{},sources:{},assemblies:{},previous:[]}));
await mkdir(dir+'/files',{recursive:true});
const before=new Set(Object.values(manifest.reports).map(r=>r.file));

async function ask(path,{method='GET',ga=GA,timeout=60000}={}){
 let error;
 for(let i=0;i<3;i++){
  try{
   const cookie=assemblyFor(ga)?archiveCookie(ga):currentCookie();
   const r=await fetch(origin+encodeURI(path).replace(/%25/g,'%'),{method,signal:AbortSignal.timeout(timeout),headers:{'user-agent':'DansVersion-ILGA-Feed/1.0',...(cookie?{cookie}:{})}});
   if(!r.ok){await r.body?.cancel();const e=Error('ILGA HTTP '+r.status);e.status=r.status;throw e;}
   return r;
  }catch(e){error=e;if(e.status===404)break;await new Promise(done=>setTimeout(done,1500*(i+1)));}
 }
 throw error;
}
const loadPage=async(url,fresh,ga)=>{const r=await ask(url.replace(origin,''),{ga:ga||GA});return {html:await r.text(),officialUrl:url,retrievedAt:new Date().toISOString()};};
async function save(ga,id,info,blocks,source){
 const file=packReport({ga,id,...info},partition(blocks)),name='files/'+createHash('sha256').update(file).digest('hex').slice(0,24)+'.bin';
 await writeFile(dir+'/'+name,file);
 manifest.reports[ga+'/'+id]={file:name,issued:info.issued,empty:!!info.empty,source,bytes:file.length};
 log.saved.push(ga+'/'+id);console.log(new Date().toISOString().slice(11,19),ga+'/'+id,file.length);
}

async function savePdf(id,path,expect){
 const pdf=tmpdir()+'/report-'+randomBytes(6).toString('hex')+'.pdf';
 try{
  const response=await ask(path,{timeout:300000}),out=await open(pdf,'w');
  try{for await(const chunk of response.body)await out.write(chunk);}finally{await out.close();}
  const {stdout}=await run('pdftotext',['-layout',pdf,'-'],{maxBuffer:256*1024*1024});
  // Reads one page again: from below its column headings, or in the order it was written.
  let written=null;
  const recrop=(page,asWritten)=>{
   log.reread=(log.reread||0)+1;
   if(asWritten)return (written||=execFileSync('pdftotext',['-raw',pdf,'-'],{encoding:'utf8',maxBuffer:256*1024*1024}).split('\f'))[page-1]||'';
   const words=execFileSync('pdftotext',['-bbox','-f',page,'-l',page,pdf,'-'].map(String),{encoding:'utf8'});
   const heading=words.match(/yMax="([\d.]+)">Short<\/word>/);if(!heading)return '';
   return execFileSync('pdftotext',['-layout','-f',page,'-l',page,'-x',0,'-y',Math.ceil(Number(heading[1])),'-W',3000,'-H',3000,pdf,'-'].map(String),{encoding:'utf8'});
  };
  const report=parseStandingReport(stdout,path.split('/').pop().replace(/^\d+(?:st|nd|rd|th)/,''),{recrop});
  if(expect&&report.ga!==expect)throw Error('Report names the '+report.ga+'th General Assembly');
  if(!assemblyFor(report.ga)&&report.ga!==GA)throw Error('Unexpected assembly '+report.ga);
  if(report.ga<104&&/^sponsor-bill/.test(id))await wholeTitles(report);
  if(report.layout)log.layout.push(report.ga+'/'+id+' '+JSON.stringify(report.problems));else if(report.problems)log.doubts.push(report.ga+'/'+id+' '+JSON.stringify(report.problems));
  const pages=report.blocks.filter(b=>b.k==='pre').length;if(pages&&!report.layout)log.doubts.push(report.ga+'/'+id+' '+pages+' pages kept as laid out');
  await save(report.ga,id,{issued:report.issued,subtitle:report.title,empty:report.empty,layout:!!report.layout},report.blocks,origin+encodeURI(path));
 }finally{await rm(pdf,{force:true});}
}

// The older sponsor listings break long titles in the middle of a word ('ELECTR ONIC').
// The same assembly's other reports print them whole.
const titles=new Map();
async function wholeTitles(report){
 if(!titles.has(report.ga)){
  const known=new Map();
  for(const id of ['committee-status-report-house','committee-status-report-senate','status-of-bills-cumulative']){
   const saved=manifest.reports[report.ga+'/'+id];if(!saved)continue;
   const file=await readFile(dir+'/'+saved.file),{parts}=readIndex(file);
   for(let i=0;i<parts.length;i++)for(const b of readPart(file,i)){const bill=b.head?.indexOf('Bill'),title=b.head?.indexOf('Description');
    if(bill>=0&&title>=0)for(const row of b.rows){const n=row[bill].replace(/ [a-z]$/,'');if(!known.has(n))known.set(n,row[title]);}}
  }
  titles.set(report.ga,known);
 }
 const known=titles.get(report.ga),bare=s=>s.replace(/\s/g,'');
 for(const b of report.blocks)if(b.k==='table')for(const row of b.rows){const whole=known.get(row[0]);if(whole&&bare(whole)===bare(row[1]))row[1]=whole;}
}

function csvRow(line){
 const cells=[];let cell='',quoted=false;
 for(let i=0;i<line.length;i++){const c=line[i];
  if(quoted){if(c==='"'){if(line[i+1]==='"'){cell+='"';i++;}else quoted=false;}else cell+=c;}
  else if(c==='"')quoted=true;else if(c===','){cells.push(cell);cell='';}else cell+=c;}
 cells.push(cell);return cells;
}
async function saveVotes(ga,path,modified){
 const file=tmpdir()+'/votes-'+ga+'.csv';
 try{
  const response=await ask(path,{timeout:300000}),out=await open(file,'w');
  try{for await(const chunk of response.body)await out.write(chunk);}finally{await out.close();}
  const members=new Map();let first=true;
  for await(const line of createInterface({input:createReadStream(file,'utf8'),crlfDelay:Infinity})){
   if(first){first=false;if(line.replace(/^\ufeff/,'')!=='GA,Member,Chamber,Session,Legislation,Vote Type,Vote Date,Vote')throw Error('Unexpected vote columns');continue;}
   if(!line.trim())continue;
   const [number,member,chamber,session,legislation,on,date,vote]=csvRow(line);
   if(Number(number)!==ga||vote===undefined)throw Error('Unexpected vote row');
   const key=chamber+'|'+member;if(!members.has(key))members.set(key,[]);
   members.get(key).push([legislation+(session==='Regular Session'?'':' · '+session),on,date.replace(/^(\d{4})-(\d\d)-(\d\d)$/,'$2/$3/$1'),vote]);
  }
  if(members.size<100)throw Error('Vote file is incomplete');
  const sorted=[...members].sort((a,b)=>a[0].localeCompare(b[0]));
  const parts=sorted.map(([key,rows])=>{const [g,l]=key.split('|');return {l,g,n:rows.length,blocks:[{k:'table',head:['Bill','Vote on','Date','Vote'],rows}]};});
  const issued=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(modified)).replace(',','');
  const pack=packReport({ga,id:'member-votes',issued,subtitle:[],empty:false},parts),name='files/'+createHash('sha256').update(pack).digest('hex').slice(0,24)+'.bin';
  await writeFile(dir+'/'+name,pack);
  manifest.reports[ga+'/member-votes']={file:name,issued,empty:false,source:origin+path,bytes:pack.length};log.saved.push(ga+'/member-votes');
 }finally{await rm(file,{force:true});}
}

async function pool(items,size,work){let next=0;await Promise.all(Array.from({length:size},async()=>{while(next<items.length){const item=items[next++];try{await work(item);}catch(e){log.failures.push(item.name+': '+(e.cause?.message||e.message));}}}));}
async function changed(path,work){
 const r=await ask(path,{method:'HEAD'}),stamp=r.headers.get('last-modified')+'|'+r.headers.get('content-length');
 if(manifest.sources[path]===stamp){log.unchanged++;return;}
 await work(r.headers.get('last-modified'));manifest.sources[path]=stamp;
}

const context=await assemblyContext(loadPage).catch(e=>{log.failures.push('assembly: '+e.message);return {ready:false};});
if(context.ready)manifest.assemblies[GA]={id:context.id,session:String(context.regularSession||'')||null};
const jobs=[];
for(const report of allReports().filter(r=>r.file)){
 const path=folder+report.file.replace('{ga}',GA);
 jobs.push({name:report.id,go:()=>changed(path,modified=>report.id==='member-votes'?saveVotes(GA,path,modified):savePdf(report.id,path))});
}
for(const id of savedInquiries)if(context.ready)jobs.push({name:id,go:async()=>{
 const report=reportById(id),path='/reports/inquiry?Report='+report.inquiry+'&ChamberID='+report.chamber,page=await(await ask(path,{timeout:120000})).text(),data=parseReportPage(page,{id});
 if(data.gaIds.some(n=>Number(n)!==context.id))throw Error('Another assembly’s bills');
 const {blocks,issued,empty}=data,stamp=createHash('sha256').update(JSON.stringify(blocks)).digest('hex');
 if(manifest.sources[GA+path]===stamp){log.unchanged++;manifest.reports[GA+'/'+id].issued=issued;return;}
 await save(GA,id,{issued,subtitle:[],empty},blocks,origin+path);manifest.sources[GA+path]=stamp;
}});
for(let ga=firstArchivedReports;ga<Math.min(104,GA);ga++){
 for(const [id,,file] of archivedReports){
  if(manifest.reports[ga+'/'+id])continue;
  const path=folder+file.replace('{th}',ordinal(ga)).replace('{ga}',ga);
  jobs.push({name:ga+'/'+id,go:()=>changed(path,modified=>id==='member-votes'?saveVotes(ga,path,modified):savePdf(id,path,ga))});
 }
 // Bill pages of an earlier assembly are addressed by its regular session's number.
 if(!manifest.assemblies[ga]?.session)jobs.push({name:ga+' session',go:async()=>{
  const id=assemblyFor(ga).id,data=parseReportPage(await(await ask('/Reports/Preview?t=cr&k=6&ga='+id+'&y=1&h=Bills',{ga})).text(),{id:'cr-6'});
  if(!data.session||data.gaIds.some(n=>Number(n)!==id))throw Error('Session unavailable');manifest.assemblies[ga]={id,session:data.session};
 }});
}
const chosen=jobs.filter(j=>!only||only.test(j.name)),later=j=>/^\d+\/sponsor-bill/.test(j.name);
await pool(chosen.filter(j=>!later(j)),3,j=>j.go());await pool(chosen.filter(later),3,j=>j.go());

// ILGA's own list of reports, compared with this site's.
try{
 const html=(await loadPage(origin+'/Reports',true,GA)).html.replace(/&amp;/g,'&').replace(/&#39;/g,"'"),body=html.slice(html.indexOf('name="frmReports"'));
 const theirs=new Set([...body.matchAll(/Preview\('(\w+)',\s*(\d+)/g)].map(m=>m[1]+'-'+m[2]));
 for(const m of body.matchAll(/href="\/reports\/inquiry\?Report=(\w+)&ChamberID=([HS])"/gi))theirs.add(m[1]+'|'+m[2]);
 for(const m of body.matchAll(/href="\/documents\/reports\/static\/([^"]+)"/gi))theirs.add(decodeURIComponent(m[1]));
 const ours=new Set(allReports().map(r=>r.file?.replace('{ga}',GA)||(r.inquiry?r.inquiry+'|'+r.chamber:r.id)));
 if(theirs.size>20){for(const t of theirs)if(!ours.has(t))log.listChanges.push('ILGA lists '+t+', which this site does not');for(const o of ours)if(!theirs.has(o))log.listChanges.push('ILGA no longer lists '+o);}
 else log.failures.push('report list: ILGA’s list could not be read');
}catch(e){log.failures.push('report list: '+e.message);}

// Keep the files of the previous list too: the feed may hold that list for a few minutes.
const now=new Set(Object.values(manifest.reports).map(r=>r.file)),keep=new Set([...now,...before]);
for(const f of await readdir(dir+'/files'))if(!keep.has('files/'+f))await rm(dir+'/files/'+f);
manifest.version=1;manifest.updatedAt=new Date().toISOString();delete manifest.previous;
await writeFile(dir+'/manifest.json',JSON.stringify(manifest));
log.finishedAt=manifest.updatedAt;log.bytes=Object.values(manifest.reports).reduce((n,r)=>n+(r.bytes||0),0);
await writeFile('report-refresh.json',JSON.stringify(log,null,1));
console.log(JSON.stringify(log,null,1));
if(log.failures.length>Math.max(3,jobs.length*.1))process.exitCode=1;
