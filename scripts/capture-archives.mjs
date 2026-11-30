import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {gzipSync,gunzipSync} from 'node:zlib';
import {assemblies} from '../web/classic/assemblies.mjs';
import {archiveTarget,archiveFile} from '../web/classic/archive-source.mjs';
import {sourceLinks} from '../source-links.mjs';
const origin='http://127.0.0.1:10039',pause=ms=>new Promise(r=>setTimeout(r,ms));
const child=spawn(process.execPath,['feed.mjs'],{env:{...process.env,PORT:'10039',ILGA_FEED_TOKEN:randomBytes(32).toString('hex')},stdio:['ignore','inherit','inherit']});
const folder='web/classic/archive-snapshots/',queue=[],seen=new Set(),index={},failures=[];
function add(ga,source){try{const target=archiveTarget(ga,source);if(seen.has(target.key))return;seen.add(target.key);queue.push({ga,source:target.url.pathname+target.url.search,key:target.key,file:archiveFile(target.key)});}catch{}}
async function get(item){let error;for(let attempt=0;attempt<2;attempt++)try{const r=await fetch(origin+'/classic/api/archive?'+new URLSearchParams({ga:item.ga,source:item.source}),{signal:AbortSignal.timeout(40000)});if(!r.ok)throw Error('HTTP '+r.status);return await r.json();}catch(e){error=e;await pause(400);}throw error;}
await mkdir(folder,{recursive:true});
try{
 for(let i=0;i<25;i++){try{if((await fetch(origin+'/health')).ok)break;}catch{}await pause(500);}
 for(const a of assemblies.filter(a=>a.number<104))for(const source of ['/Legislation','/Legislation/PublicActs','/House/Members/List','/Senate/Members/List','/House/Committees','/Senate/Committees','/House/Journals','/Senate/Journals','/House/Transcripts','/Senate/Transcripts'])add(a.number,source);
 for(const source of ['/Legislation/RegularSession/SB?num1=1901&num2=2000&DocTypeID=SB&GaId=17&SessionId=112','/House/Members/Details/3086','/Legislation/BillStatus?DocNum=1999&GAID=17&DocTypeID=SB&SessionID=112&LegID=146862','/Legislation/BillStatus/FullText?GAID=17&DocNum=1999&DocTypeID=SB&LegId=146862&SessionID=112'])add(103,source);
 let cursor=0;
 while(cursor<queue.length){const wave=queue.slice(cursor,cursor+3);cursor+=wave.length;
  await Promise.all(wave.map(async item=>{try{
   let data;try{data=JSON.parse(gunzipSync(await readFile(folder+item.file)));}catch{data=await get(item);}
   if(data.ga!==item.ga||!data.markup)throw Error('Invalid archive snapshot');
   await writeFile(folder+item.file,gzipSync(JSON.stringify(data)));
   index[item.key]={file:item.file,retrievedAt:data.retrievedAt};
   if(item.source==='/Legislation')for(const u of sourceLinks(data.markup,data.officialUrl)){
    if(/\/RegularSession\/(HB|SB)$/i.test(u.pathname)&&Number(u.searchParams.get('num1'))===1)add(item.ga,u.href);
    if(item.ga===103&&/\/RegularSession\/SB$/i.test(u.pathname)&&Number(u.searchParams.get('num1'))===1901)add(item.ga,u.href);
   }
  }catch(e){failures.push({...item,error:e.message});console.log('Unavailable',item.ga,item.source,e.message);}}));
  if(cursor%30===0)console.log('Saved',Object.keys(index).length,'archive snapshots;',queue.length-cursor,'remaining');
 }
 await writeFile('web/classic/archive-index.mjs','export default '+JSON.stringify(index)+';\n');
 await writeFile(folder+'manifest.json',JSON.stringify({pages:Object.keys(index).length,failures}));
 if(!index['103|/Legislation']||!index['103|/House/Members/List'])throw Error('Required recent archives missing');
 console.log('Archive capture complete:',Object.keys(index).length,'snapshots;',failures.length,'unavailable sources');
}finally{child.kill('SIGTERM');}
