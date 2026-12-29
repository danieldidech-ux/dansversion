// Turns the saved Member Vote Detail reports into one record per roll call, by district, for the
// vote maps on bill Votes pages. Runs right after scripts/refresh-reports.mjs, on the same
// checkout of the report-data branch (REPORT_DATA_DIR), and writes votes/ there.
//
// ILGA's report names each member but not the district. Seats of the 103rd and 104th are listed in
// web/classic/vote-seats.mjs. For the current assembly every member on ILGA's live roster is also
// kept in the manifest, so a member who leaves early stays matched to the seat they held.
import {createHash} from 'node:crypto';
import {mkdir,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {createReader} from '../reader.mjs';
import {assemblyFor} from '../web/classic/assemblies.mjs';
import {assemblyContext} from '../web/classic/assembly-context.mjs';
import {currentAssembly} from '../web/classic/assembly-lifecycle.mjs';
import {archiveCookie,currentCookie} from '../web/classic/archive-source.mjs';
import {seats} from '../web/classic/vote-seats.mjs';
import {firstVoteMap,nameKey,seatCount,voteRecord} from '../web/classic/vote-record.mjs';

// Adds the members of a roster that a list of seats does not have yet.
export function addSeats(known,members,chamber){
 const names=new Set(known.map(m=>nameKey(m[0])));let added=0;
 for(const m of members){
  const id=/\/Members\/Details\/(\d+)\/?$/i.exec(m.url||'')?.[1];
  if(!id||!(m.district>=1&&m.district<=seatCount[chamber])||names.has(nameKey(m.name)))continue;
  names.add(nameKey(m.name));known.push([m.name,m.district,m.party,id]);added++;
 }
 return added;
}
async function rosterPage(url,ga){
 const cookie=assemblyFor(ga)?archiveCookie(ga):currentCookie();
 const r=await fetch(url,{signal:AbortSignal.timeout(60000),headers:{'user-agent':'DansVersion-ILGA-Feed/1.0',...(cookie?{cookie}:{})}});
 if(!r.ok)throw Error('ILGA HTTP '+r.status);
 return {html:await r.text(),officialUrl:url,retrievedAt:new Date().toISOString()};
}
export async function buildVoteMaps(dir,{GA=currentAssembly(),roster=true,log=console.log}={}){
 const manifest=JSON.parse(await readFile(dir+'/manifest.json','utf8'));manifest.votes||={};manifest.seats||={};
 if(roster)try{
  const context=await assemblyContext(url=>rosterPage(url,GA));if(!context.ready)throw Error('the new assembly is not published yet');
  const reader=createReader(async url=>{
   const page=await rosterPage(url,GA),named=[...page.html.matchAll(/<h[12][^>]*>[^<]*?(\d+)(?:st|nd|rd|th) General Assembly/g)].map(m=>Number(m[1]));
   // The same person can hold another seat in the next assembly, so the page must be this one's.
   if(GA>104&&!named.includes(GA)||named.some(n=>n!==GA))throw Error('the roster is another assembly’s');
   return page;
  });
  const saved=manifest.seats[GA]||={House:[],Senate:[]};
  for(const chamber of ['House','Senate'])addSeats(saved[chamber],(await reader.members(chamber)).members,chamber);
 }catch(e){log('Roster not read: '+e.message);}
 await mkdir(dir+'/votes',{recursive:true});
 const code=createHash('sha256');for(const f of ['vote-record.mjs','vote-seats.mjs'])code.update(await readFile(new URL('../web/classic/'+f,import.meta.url)));
 const reader=code.digest('hex').slice(0,16),had=new Set(await readdir(dir+'/votes')),keep=new Set(Object.values(manifest.votes).map(v=>v.file));
 for(const [key,report] of Object.entries(manifest.reports)){
  const ga=Number(key.split('/')[0]);if(!key.endsWith('/member-votes')||ga<firstVoteMap)continue;
  const list={House:[...(seats[ga]?.House||[])],Senate:[...(seats[ga]?.Senate||[])]};
  for(const chamber of ['House','Senate'])for(const m of manifest.seats[ga]?.[chamber]||[])if(!list[chamber].some(x=>nameKey(x[0])===nameKey(m[0])))list[chamber].push(m);
  const from=[report.file,reader,createHash('sha256').update(JSON.stringify(list)).digest('hex').slice(0,16)].join('|'),old=manifest.votes[ga];
  if(old?.from===from&&had.has(old.file.slice(6)))continue;
  const {data,doubts}=voteRecord(await readFile(dir+'/'+report.file),list),body=gzipSync(JSON.stringify(data),{level:9});
  const file='votes/'+ga+'-'+createHash('sha256').update(body).digest('hex').slice(0,24)+'.json.gz';
  await writeFile(dir+'/'+file,body);keep.add(file);manifest.votes[ga]={file,from,issued:report.issued,doubts:doubts.length};
  log(ga+'th: '+Object.values(data.bills).flat().length+' roll calls on '+Object.keys(data.bills).length+' bills, '+body.length+' bytes');
  for(const d of doubts.slice(0,20))log('  '+d);
 }
 // The previous copy stays too: the feed may hold the previous list for a few minutes.
 for(const f of had)if(!keep.has('votes/'+f))await rm(dir+'/votes/'+f);
 await writeFile(dir+'/manifest.json',JSON.stringify(manifest));
 return manifest;
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href)await buildVoteMaps(process.env.REPORT_DATA_DIR||'report-data');
