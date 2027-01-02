// Lists, for every section of the Illinois Compiled Statutes, the bills of the current General
// Assembly that name it, for the statute pages. Runs right after scripts/refresh-reports.mjs, on
// the same checkout of the report-data branch (REPORT_DATA_DIR), and writes statutes/ there.
//
// Each bill is read from its saved page (web/classic/bill-snapshots), which gains a new bill within
// minutes of its filing. That page is read again about once a week, so ILGA's own daily synopsis of
// every bill, among the saved reports, supplies any newer amendment and last action.
import {createHash} from 'node:crypto';
import {mkdir,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {gunzipSync,gzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {currentAssembly} from '../web/classic/assembly-lifecycle.mjs';
import {readIndex,readPart} from '../web/classic/report-store.mjs';
import {billOrder,packBill,pageAmendments,pageSteps,sectionsNamed,synopsisAmendments,synopsisSteps} from '../web/classic/statute-index.mjs';

const synopses='bill-synopsis-all-introduced-bills-with-last-action-cumulative';
const words=html=>html.replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim();
const plain=action=>action.replace(/(?: ?\.){3,} ?/,' ').trim();
const months='JanFebMarAprMayJunJulAugSepOctNovDec';
// "01/01/2027 03:21 AM" in Springfield, taken as late as daylight time allows, so a page read after it is never called older.
function issuedAt(text){const m=/^(\d+)\/(\d+)\/(\d+) (\d+):(\d+) ([AP])M$/.exec(text||'');return m?Date.UTC(m[3],m[1]-1,m[2],m[4]%12+(m[6]==='P'?12:0)+5,m[5]):0;}
const lastOnPage=markup=>{const m=/Last Action<\/h2>[\s\S]*?(\d{1,2})\/(\d{2})\/(\d{4})\s*-\s*(?:House|Senate|Joint)?:?([\s\S]*?)<\/span>\s*<\/div>/.exec(markup);return m?{date:m[3]+'-'+m[1].padStart(2,'0')+'-'+m[2],action:plain(words(m[4]))}:null;};
const lastInSynopsis=lines=>{const [,when,,action]=lines.findLast(l=>l[0]==='a')||[],m=/^(\w{3}) (\d{2}) (\d{2})$/.exec(when||'');return m?{date:'20'+m[3]+'-'+String(months.indexOf(m[1])/3+1).padStart(2,'0')+'-'+m[2],action:plain(action)}:null;};

export function readBill(number,record,synopsis){
 const s=record.summary||{},amended=!!synopsis&&synopsisAmendments(synopsis).join()!==pageAmendments(record.markup).join();
 const named=sectionsNamed(amended?synopsisSteps(synopsis):pageSteps(record.markup));
 const last=synopsis&&lastInSynopsis(synopsis)||lastOnPage(record.markup)||{date:'',action:''};
 const act=/^Public Act (\d{3}-\d{4})/.exec(last.action)?.[1]||/PublicActs\/View\/(\d{3}-\d{4})/i.exec(record.markup)?.[1]||'';
 const status=act?'signed':/^(?:Sent to the Governor|Passed Both Houses)/.test(last.action)?'passed':s.billStatus||'';
 return {number,named,amended,title:s.subject||record.title||'',senate:s.senateSponsor||'',house:s.houseSponsor||'',senateId:s.senateSponsorId||'',houseId:s.houseSponsorId||'',status,both:s.bothChambers,...last,act,retrievedAt:record.retrievedAt};
}
export async function buildStatuteBills(dir,{GA=currentAssembly(),snapshots=new URL('../web/classic/bill-snapshots/',import.meta.url),log=console.log}={}){
 const manifest=JSON.parse(await readFile(dir+'/manifest.json','utf8')),saved=manifest.statutes||={};
 const report=manifest.reports[GA+'/'+synopses],issued=issuedAt(report?.issued),latest=new Map();
 if(report)try{const file=await readFile(dir+'/'+report.file);for(const n of readIndex(file).parts.keys())for(const b of readPart(file,n))if(b.k==='syn')latest.set(b.n,b.b);}catch(e){log('Synopses not read: '+e.message);}
 const name=new RegExp('^'+GA+'-([HS]B\\d{4,})\\.json\\.gz$'),bills=[];let newer=0;
 for(const f of (await readdir(snapshots)).sort()){
  const number=name.exec(f)?.[1];if(!number)continue;
  const record=JSON.parse(gunzipSync(await readFile(new URL(f,snapshots)))),synopsis=Date.parse(record.retrievedAt)<issued?latest.get(number):null;
  bills.push(readBill(number,record,synopsis));if(bills.at(-1).amended)newer++;
 }
 // The feed keeps the previous list when a run finds nothing to read.
 if(!bills.length){log('No saved bills of the '+GA+'th');return manifest;}
 const data={ga:GA,bills:{},acts:{}};
 for(const b of bills.sort(billOrder)){
  if(!b.named.size)continue;data.bills[b.number]=packBill(b);
  for(const c of b.named.values())((data.acts[c.act]||={})[c.section]||=[]).push(b.number+(c.kind?'|'+c.kind:''));
 }
 const body=gzipSync(JSON.stringify(data),{level:9}),file='statutes/'+GA+'-'+createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0,24)+'.json.gz';
 await mkdir(dir+'/statutes',{recursive:true});const had=await readdir(dir+'/statutes'),previous=saved[GA]?.file;
 if(!had.includes(file.slice(9)))await writeFile(dir+'/'+file,body);
 saved[GA]={file,builtAt:new Date().toISOString()};
 // The previous copy stays too: the feed may hold the previous list for a few minutes.
 const keep=new Set([previous,...Object.values(saved).map(s=>s.file)]);for(const f of had)if(!keep.has('statutes/'+f))await rm(dir+'/statutes/'+f);
 await writeFile(dir+'/manifest.json',JSON.stringify(manifest));
 const sections=Object.values(data.acts).flatMap(a=>Object.values(a));
 log(GA+'th: '+Object.keys(data.bills).length+' of '+bills.length+' bills name '+sections.length+' sections, '+newer+' with a newer amendment, '+body.length+' bytes');
 return manifest;
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href)await buildStatuteBills(process.env.REPORT_DATA_DIR||'report-data');
