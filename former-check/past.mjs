// Test only (never on main): every past assembly's former members against ILGA's page today, and each member's page.
import {gunzipSync} from 'node:zlib';import {readFileSync} from 'node:fs';
import index from '../web/classic/archive-index.mjs';import {archiveCookie} from '../web/classic/archive-source.mjs';
const agent={'user-agent':'Mozilla/5.0 (compatible; OGILGA check)'},pause=ms=>new Promise(r=>setTimeout(r,ms));
const api='http://127.0.0.1:10009/classic/api/archive?';
const names=h=>{const f=h.split('Former Members').slice(1).join('');return new Map([...f.matchAll(/<a\b[^>]*href="[^"]*\/Members\/Details\/(\d+)[^"]*"[^>]*>([^<]+)<\/a>/gi)].map(m=>[m[1],m[2].replace(/\s+/g,' ').trim()]));};
const jobs=[];let lists=0,bad=0;
for(let ga=103;ga>=93;ga--)for(const chamber of ['House','Senate']){
 const saved=names(JSON.parse(gunzipSync(readFileSync('web/classic/archive-snapshots/'+index[ga+'|/'+chamber+'/Members/List'].file))).markup);
 let now;try{const r=await fetch('https://www.ilga.gov/'+chamber+'/Members/List',{headers:{...agent,cookie:archiveCookie(ga)},signal:AbortSignal.timeout(20000)});const h=await r.text();if(!new RegExp(ga+'(?:st|nd|rd|th) General Assembly').test(h.match(/<main[\s\S]*<\/main>/)?.[0]||''))throw Error('another assembly');now=names(h);}catch(e){console.log(ga,chamber,'ILGA check failed',e.message);bad++;}
 if(now){const same=JSON.stringify([...saved].sort())===JSON.stringify([...now].sort());lists++;console.log(ga,chamber,saved.size,same?'same as ILGA':'DIFFERENT '+JSON.stringify([...now].filter(([k,v])=>saved.get(k)!==v))+' / '+JSON.stringify([...saved].filter(([k,v])=>now.get(k)!==v)));}
 for(const [id,name] of saved)jobs.push({ga,chamber,id,name});
}
let opened=0;const failed=[];
await Promise.all(Array.from({length:4},async()=>{while(jobs.length){const j=jobs.shift();for(let i=0;;i++)try{const r=await fetch(api+new URLSearchParams({ga:j.ga,source:'/'+j.chamber+'/Members/Details/'+j.id}),{signal:AbortSignal.timeout(40000)});if(!r.ok)throw Error('HTTP '+r.status);const d=await r.json(),text=d.markup.replace(/<[^>]*>/g,' ').replace(/&#x27;|&#39;|&#x2019;/g,"'").replace(/\s+/g,' ');const last=j.name.replace(/,.*$/,'').split(' ').at(-1);if(!text.includes(last))throw Error('page does not name '+last);opened++;break;}catch(e){if(i>1){failed.push(j.ga+' '+j.chamber+' '+j.name+' '+j.id+': '+e.message);break;}await pause(1500);}}}));
console.log('lists compared',lists,'not compared',bad,'| member pages opened',opened,'failed',failed.length);for(const f of failed)console.log('  ',f);
