import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {gzipSync,gunzipSync} from 'node:zlib';
import {snapshotKey} from '../web/classic/snapshot-key.mjs';
const root='http://127.0.0.1:10029',token=randomBytes(32).toString('hex'),pause=ms=>new Promise(r=>setTimeout(r,ms));
const child=spawn(process.execPath,['feed.mjs'],{env:{...process.env,PORT:'10029',ILGA_FEED_TOKEN:token},stdio:['ignore','inherit','inherit']});
const queue=[],seen=new Set(),manifest=[],failures=[];let cursor=0;
function add(params){const p=new URLSearchParams(params),key=snapshotKey(p);if(key&&!seen.has(key)){seen.add(key);queue.push({key,params:p});}}
async function get(path){let error;for(let i=0;i<3;i++){try{const r=await fetch(root+path,{headers:{authorization:'Bearer '+token},signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('HTTP '+r.status);return await r.json();}catch(e){error=e;await pause(1000*(i+1));}}throw error;}
await mkdir('web/classic/snapshots',{recursive:true});
try{
 for(let i=0;i<30;i++){try{if((await fetch(root+'/health')).ok)break;}catch{}if(i===29)throw Error('Feed unavailable');await pause(1000);}
 for(const chamber of ['House','Senate']){const roster=await get('/classic/api/members?chamber='+chamber);for(const member of roster.members){const id=new URL(member.url).pathname.split('/').filter(Boolean).at(-1);add({view:'profile',chamber,id});add({view:'profile',chamber,id,primary:'1'});}}
 add({view:'acts'});add({view:'statutes'});add({view:'constitution'});
 // Four bounded workers, in waves so newly discovered official child pages are visited.
 while(cursor<queue.length){const wave=queue.slice(cursor,cursor+4);cursor+=wave.length;
  await Promise.all(wave.map(async({key,params})=>{
   try{
    const view=params.get('view');const route={profile:'chamber',acts:'acts',statutes:'statutes',constitution:'constitution'}[view];
    let data;try{data=JSON.parse(gunzipSync(await readFile('web/classic/snapshots/'+key+'.json.gz')));}catch{data=await get('/classic/api/'+route+'?'+params);}
    if(!data.retrievedAt||(!data.markup&&!data.ranges))throw Error('No verified content');
    await writeFile('web/classic/snapshots/'+key+'.json.gz',gzipSync(JSON.stringify(data)));
    manifest.push({key,params:Object.fromEntries(params),retrievedAt:data.retrievedAt});
    if(view==='acts'&&!params.has('first'))for(const range of data.ranges)add({view,first:String(range.first)});
    if(view==='statutes'){
     const next={Chapters:'Acts',Acts:'Articles',Articles:'details'}[params.get('part')||'Chapters'];
     if(next)for(const m of data.markup.matchAll(/\bhref=["']([^"']+)["']/gi)){
      const u=new URL(m[1].replaceAll('&amp;','&'),data.officialUrl);
      if(!['ilga.gov','www.ilga.gov','lrb.ilga.gov'].includes(u.hostname)||u.pathname.toLowerCase()!=='/legislation/ilcs/'+next.toLowerCase())continue;
      u.searchParams.set('view','statutes');u.searchParams.set('part',next);add(u.searchParams);
     }
    }
    if(view==='constitution')for(const m of data.markup.matchAll(/\bhref=["']([^"']+)["']/gi)){
     const u=new URL(m[1].replaceAll('&amp;','&'),data.officialUrl),page=u.pathname.split('/').at(-1);
     if(['ilga.gov','www.ilga.gov','lrb.ilga.gov'].includes(u.hostname)&&/^con[a-z0-9]{1,24}\.html?$/i.test(page))add({view,page});
    }
   }catch(e){failures.push({key,params:Object.fromEntries(params),error:e.message});console.log('Failed',key,e.message);}
  }));
  if(cursor%40===0)console.log('Saved',manifest.length,'pages;',queue.length-cursor,'discovered pages remain');
 }
 await writeFile('web/classic/snapshots/manifest.json',JSON.stringify({version:1,pages:manifest,failures}));
 console.log('Complete:',manifest.length,'pages;',failures.length,'failures');
 if(failures.length)throw Error('Snapshot crawl incomplete: '+JSON.stringify(failures));
}finally{child.kill('SIGTERM');}
