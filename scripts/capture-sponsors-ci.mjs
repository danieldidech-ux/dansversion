import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import catalog from '../web/classic/bill-index-data.mjs';
const root='http://127.0.0.1:10019',token=randomBytes(32).toString('hex');
const child=spawn(process.execPath,['feed.mjs'],{env:{...process.env,PORT:'10019',ILGA_FEED_TOKEN:token},stdio:['ignore','inherit','inherit']});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const rows=catalog.ranges.flatMap(r=>r.bills.map(([n,title,source])=>({number:r.type+String(n).padStart(4,'0'),title,url:/^\d+$/.test(source)?'https://ilga.gov/Legislation/BillStatus?'+new URLSearchParams({DocNum:n,GAID:'18',DocTypeID:r.type,LegId:source,SessionID:'114'}):source})));
let next=0,done=0;let results={};const failed=[];
try{results=JSON.parse(await readFile('work-sponsor-capture/records.json','utf8'));}catch{}
await mkdir('work-sponsor-capture',{recursive:true});
try{
 for(let i=0;i<30;i++){try{if((await fetch(root+'/health')).ok)break;}catch{}if(i===29)throw Error('Capture feed did not start');await pause(1000);}
 await Promise.all(Array.from({length:4},async()=>{while(next<rows.length){
   const row=rows[next++];if(results[row.number]){done++;continue;}let error;
   for(let attempt=0;attempt<3;attempt++){
    try{
     const response=await fetch(root+'/summary?'+new URLSearchParams({url:row.url}),{headers:{authorization:'Bearer '+token},signal:AbortSignal.timeout(25000)});
     if(!response.ok)throw Error('Feed HTTP '+response.status);
     const data=await response.json();if(!data.summary?.complete||!data.retrievedAt)throw Error('Incomplete sponsor record');
     results[row.number]={summary:data.summary,retrievedAt:data.retrievedAt};error=null;break;
    }catch(e){error=e.message;await pause(2000*(attempt+1));}
   }
   if(error)failed.push({number:row.number,error});
   done++;if(done%100===0)console.log('Captured',done,'/',rows.length,'records;',failed.length,'failures');
 }}));
 await writeFile('work-sponsor-capture/records.json',JSON.stringify(results));
 if(failed.length){console.log('Unavailable records:',JSON.stringify(failed));await writeFile('work-sponsor-capture/failures.json',JSON.stringify(failed));throw Error(failed.length+' sponsor records unavailable');}
 const strings=[''],positions=new Map([['',0]]),records={};
 const intern=value=>{value=String(value||'');if(!positions.has(value)){positions.set(value,strings.length);strings.push(value);}return positions.get(value);};
 for(const {number} of rows){const {summary:s,retrievedAt}=results[number];records[number]=[intern(s.senateSponsor),intern(s.houseSponsor),intern(s.senateSponsorId),intern(s.houseSponsorId),intern(s.billStatus),!!s.bothChambers,intern(retrievedAt)];}
 await writeFile('web/classic/sponsor-index-data.mjs','export default '+JSON.stringify({version:1,gaId:'18',sessionId:'114',strings,records})+';\n');
 console.log('Complete:',Object.keys(records).length,'verified records');
}finally{child.kill('SIGTERM');}
