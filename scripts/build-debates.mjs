// Saves the text of every preserved floor transcript, page by page, and the index that tells
// a bill page where its debates are. Run by .github/workflows/preserve-records.yml after new
// transcripts are captured; needs pdftotext (poppler-utils) for transcripts not read before.
//
// web/classic/records/text/<id>.json.gz   the transcript's pages, as speaker turns
// web/classic/records/<assembly>-debates.json   the index (see floor-debate.mjs)
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {gzipSync,gunzipSync} from 'node:zlib';
import {transcriptPages,transcriptTurns,debateBlocks,matchAction} from './debate-match.mjs';
import {floorActions,isoDate} from '../web/classic/floor-actions.mjs';
import {savedBillAssemblies} from '../web/classic/assembly-lifecycle.mjs';
const root=new URL('../web/classic/',import.meta.url),records=new URL('records/',root),snapshots=new URL('bill-snapshots/',root);
await mkdir(new URL('text/',records),{recursive:true});
const json=async url=>{try{return JSON.parse(await readFile(url));}catch(e){if(e.code==='ENOENT')return null;throw e;}};
async function writeIfChanged(url,bytes){try{if((await readFile(url)).equals(bytes))return false;}catch{}await writeFile(url,bytes);return true;}
const decode=s=>s.replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ').replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/&#x([\da-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16))).replace(/&quot;/gi,'"').replace(/&amp;/gi,'&').replace(/\s+/g,' ').trim();
function actionRows(markup){
  const table=(markup.match(/<table\b[\s\S]*?<\/table>/gi)||[]).find(t=>/Date[\s\S]*Chamber[\s\S]*Action/.test(t))||'';
  return (table.match(/<tr\b[\s\S]*?<\/tr>/gi)||[]).map(r=>[...r.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m=>decode(m[1]))).filter(r=>r.length>=3);
}
const dayBefore=iso=>new Date(Date.parse(iso)-864e5).toISOString().slice(0,10);
let failed=0;
for(const ga of savedBillAssemblies){
  const transcripts=[],days=new Map();
  for(const chamber of ['House','Senate']){
    const manifest=await json(new URL(ga+'-'+chamber+'-Transcripts.json',records));
    for(const d of manifest?.documents||[]){
      const date=isoDate(d.label.match(/\b\d{1,2}\/\d{1,2}\/\d{4}\b/)?.[0]);
      if(!date||!/^files\/[a-f0-9]{64}\.pdf$/.test(d.file||''))continue;
      // One transcript that cannot be read must not hold up the others: its bills show no page.
      try{
        const saved=new URL('text/'+d.id+'.json.gz',records);let turns;
        try{turns=JSON.parse(gunzipSync(await readFile(saved))).pages.flatMap((page,i)=>page.map(([who,text])=>({page:i+1,who,text})));}
        catch{
          const pages=transcriptPages(execFileSync('pdftotext',['-layout',new URL(d.file,records).pathname,'-'],{maxBuffer:64*1024*1024}).toString('utf8'));
          turns=transcriptTurns(pages,chamber);
          const byPage=pages.map(()=>[]);for(const t of turns)byPage[t.page-1].push([t.who,t.text]);
          await writeFile(saved,gzipSync(JSON.stringify({id:d.id,chamber,ga,pages:byPage}),{level:9}));
        }
        const key=chamber+date;if(!days.has(key))days.set(key,[]);
        days.get(key).push({n:transcripts.length,blocks:debateBlocks(turns,chamber)});
        transcripts.push([chamber,date,d.id]);
      }catch(e){failed++;console.error('Transcript not read:',ga,chamber,d.label,e.message);}
    }
  }
  const bills={},totals={};
  if(transcripts.length)for(const file of (await readdir(snapshots)).sort()){
    const m=file.match(/^(\d+)-(SB|HB|SR|HR|SJR|HJR|SJRCA|HJRCA)(\d+)\.json\.gz$/);if(!m||Number(m[1])!==ga)continue;
    const bill=m[2]+Number(m[3]),entries=[];
    for(const action of floorActions(actionRows(JSON.parse(gunzipSync(await readFile(new URL(file,snapshots)))).markup))){
      // A session that runs past midnight stays in the transcript of the day it began.
      const day=days.get(action.chamber+action.date)||days.get(action.chamber+dayBefore(action.date));if(!day)continue;
      const hits=day.map(d=>[d.n,matchAction(d.blocks,bill,action)]).filter(([,hit])=>hit);
      const key=action.chamber+' '+action.kind;totals[key]??=[0,0];totals[key][1]++;
      if(hits.length!==1)continue;
      const [[n,hit]]=hits;totals[key][0]++;
      entries.push([action.chamber[0],action.date,hit.kind==='agreed'?'agreed':action.kind,n,hit.page,hit.lastPage,hit.turn,hit.offset,hit.lastTurn,hit.lastOffset]);
    }
    if(entries.length)bills[bill]=entries;
  }
  await writeIfChanged(new URL(ga+'-debates.json',records),Buffer.from(JSON.stringify({ga,transcripts,bills})+'\n'));
  console.log('Floor debates',ga+'th:',transcripts.length,'transcripts,',Object.keys(bills).length,'bills;',Object.entries(totals).map(([k,[a,b]])=>k+' '+a+'/'+b).join(', '));
}
if(failed)process.exitCode=1;
