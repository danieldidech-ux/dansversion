// Saved standing reports. Each report is one file: a gzipped index, then its parts, each
// gzipped on its own, so the feed can hand out one member's bills or one hundred bills
// from a report thousands of pages long. scripts/refresh-reports.mjs writes these files to
// the report-data branch, which keeps only the latest copy; the feed reads them from there.
import {gzipSync,gunzipSync} from 'node:zlib';
import {billPattern} from './report-parse.mjs';

const SMALL=160_000,ROWS=400,ACTS=50;
const typeNames={HB:'House Bills',SB:'Senate Bills',HR:'House Resolutions',SR:'Senate Resolutions',HJR:'House Joint Resolutions',SJR:'Senate Joint Resolutions',HJRCA:'House Joint Resolution Constitutional Amendments',SJRCA:'Senate Joint Resolution Constitutional Amendments',EO:'Executive Orders',JSR:'Joint Session Resolutions',AM:'Appointment Messages'};
const typeOf=n=>String(n).match(/^[A-Z]+/)?.[0]||'';
const billOf=v=>{const m=String(v||'').replace(/ [a-z]$/,'').match(billPattern);return m?[m[1],Number(m[2])]:null;};
const count=blocks=>blocks.reduce((n,b)=>n+(b.k==='syn'?1:b.rows?.length||0),0);

export function partition(blocks){
 const whole=[{l:'',n:count(blocks),blocks}];
 if(JSON.stringify(blocks).length<=SMALL)return whole;
 if(blocks[0].k==='head'){
  const parts=[];
  for(const b of blocks){if(b.k==='head'){parts.push({l:b.text.replace(/^(?:House|Senate) - /,''),n:0,blocks:[]});continue;}const p=parts.at(-1);p.blocks.push(b);p.n+=count([b]);}
  return parts;
 }
 const parts=new Map(),into=(key,part,add)=>{if(!parts.has(key))parts.set(key,{...part,n:0,blocks:[]});const p=parts.get(key);add(p);p.n++;};
 const act=blocks.some(b=>b.x);let seen=0;
 for(const b of blocks){
  if(b.k==='syn'){
   const [type,n]=billOf(b.n),page=act?Math.floor(seen++/ACTS):Math.floor((n-1)/100);
   into((act?'':type)+page,act?{g:'Public Acts'}:{g:typeNames[type],r:[type,page*100+1,page*100+100]},p=>{
    p.blocks.push(b);if(act)p.l=p.blocks[0].x+' – '+b.x;else p.l=p.blocks[0].n+(p.blocks[1]?' – '+b.n:'');});
   continue;
  }
  if(!b.rows){const last=[...parts.values()].at(-1);if(last)last.blocks.push(b);continue;}
  const column=b.head?.indexOf('Bill')??-1,bill=column>=0;
  for(const [i,row] of b.rows.entries()){
   const at=bill?billOf(row[column]):null,type=at?.[0]||'';
   const table=[...parts.values()].findLast(p=>p.type===type);
   const p=table&&table.n<ROWS?table:null,key=p?p.key:type+'#'+parts.size;
   into(key,{g:typeNames[type]||'',type,key},q=>{
    const last=q.blocks.at(-1);if(last?.k==='table'&&JSON.stringify(last.head)===JSON.stringify(b.head))last.rows.push(row);else q.blocks.push({...b,rows:[row]});
    const first=q.first||=row[column]||row[0];q.l=first===row[column]?first:first.replace(/ [a-z]$/,'')+' – '+String(row[column]||row[0]).replace(/ [a-z]$/,'');
    if(at){q.r||=[at[0],at[1],at[1]];q.r[1]=Math.min(q.r[1],at[1]);q.r[2]=Math.max(q.r[2],at[1]);}
   });
  }
 }
 const out=[...parts.values()];
 for(const p of out){delete p.type;delete p.key;delete p.first;}
 // Bills come before the governor's appointments, which some reports list first.
 const later=p=>p.g===typeNames.AM?1:0;out.sort((a,b)=>later(a)-later(b));
 return out.length>1?out:whole;
}
export function packReport(info,parts){
 const bodies=parts.map(p=>gzipSync(JSON.stringify(p.blocks),{level:9}));let at=0;
 const index={...info,parts:parts.map(({blocks,...p},i)=>{const entry={...p,at,z:bodies[i].length};at+=bodies[i].length;return entry;})};
 const head=gzipSync(JSON.stringify(index),{level:9}),size=Buffer.alloc(4);size.writeUInt32BE(head.length);
 return Buffer.concat([size,head,...bodies]);
}
export function readIndex(file){return JSON.parse(gunzipSync(file.subarray(4,4+file.readUInt32BE(0))));}
export function readPart(file,number){
 const index=readIndex(file),part=index.parts[number];if(!part)return null;
 const start=4+file.readUInt32BE(0)+part.at;
 return JSON.parse(gunzipSync(file.subarray(start,start+part.z)));
}
