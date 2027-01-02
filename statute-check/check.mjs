// Test branch only. Compares the lists with the newest text of a sample of bills, read from ILGA.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {pageSteps,readCitation,sectionsNamed} from '../web/classic/statute-index.mjs';
const api='http://127.0.0.1:10009/classic/api/',D='web/classic/bill-snapshots/104-';
const data=JSON.parse(gunzipSync(readFileSync('/tmp/report-data/'+JSON.parse(readFileSync('/tmp/report-data/manifest.json')).statutes[104].file)));
const key=n=>createHash('sha1').update('s'+n).digest('hex'),all=Object.keys(data.bills).sort((a,b)=>key(a)<key(b)?-1:1);
const take=(n,f)=>all.filter(x=>f(data.bills[x][5])).slice(0,n);
const open=data.acts['5-120']['2'].map(e=>e.split('|')[0]);
const sample=[...new Set([...open,...take(110,s=>s==='signed'),...take(60,s=>['both','passed','floor-both','vetoed'].includes(s)),...take(90,s=>!s||s==='committee'||s==='floor')])];
const out=[],counts={};let at=0;
const index=new Map();for(const [act,sections] of Object.entries(data.acts))for(const [s,list] of Object.entries(sections))for(const e of list){const [n]=e.split('|');if(!index.has(n))index.set(n,new Set());index.get(n).add(act.replace('-',' ILCS ')+'/'+s);}
await Promise.all([1,2,3].map(async()=>{while(at<sample.length){const n=sample[at++];
 try{
  const [,type,number]=/^([A-Z]+)0*(\d+)$/.exec(n),record=JSON.parse(gunzipSync(readFileSync(D+n+'.json.gz')));
  const tab=record.markup.match(/href=["']([^"']*\/FullText(?:\?[^"']*)?)["']/i)[1].replace(/&amp;/gi,'&'),document=new URL(tab,record.officialUrl).href;
  let r;for(let i=0;i<4;i++){r=await fetch(api+'bill?'+new URLSearchParams({type,number,document}),{signal:AbortSignal.timeout(90000)}).catch(e=>({ok:false,status:e.message}));if(r.ok)break;await new Promise(d=>setTimeout(d,2000*(i+1)));}
  if(!r.ok)throw Error('HTTP '+r.status);
  let text=(await r.json()).markup,body=text.slice(text.indexOf('billtextanchor'));
  if(/too large for display/.test(body)){const at=text.match(/href="(\/documents\/legislation\/[^"]+\.html?)"/i)[1],big=await fetch('https://www.ilga.gov'+at,{signal:AbortSignal.timeout(120000)});if(!big.ok)throw Error('large text HTTP '+big.status);body=await big.text();counts.large=(counts.large||0)+1;}
  const version=/Enrolled/.test(body.slice(0,9000))?'Enrolled':/Engrossed/.test(body.slice(0,9000))?'Engrossed':/Public Act/.test(body.slice(0,9000))?'Public Act':'Introduced';
  const cites=new Map();for(const c of body.matchAll(/<td class="xsl"[^>]*>([\s\S]*?)<\/td>/g)){const l=c[1].replace(/<[^>]+>/g,'').replace(/&nbsp;/g,' ').trim();if(/^\(\d+ ILCS ?[\d.]+\/[^)]*\)/.test(l)){const q=readCitation(l);if(q)cites.set(q.cite,q);}}
  // An engrossed or introduced text stops short of later amendments, so it is compared with the list as of then.
  let mine=index.get(n);if(version==='Engrossed'||version==='Introduced'){const stop=new RegExp('<a\\b[^>]*/billstatus/fulltext\\?[^>]*>'+(version==='Introduced'?'(?:Senate|House)':n[0]==='H'?'Senate':'House')+' ','i'),i=record.markup.search(stop);mine=new Set(sectionsNamed(pageSteps(i<0?record.markup:record.markup.slice(0,i))).keys());}
  const extra=[...mine].filter(c=>!cites.has(c)&&!/\/Act/.test(c)),missed=[...cites.keys()].filter(c=>!mine.has(c)&&!/\/Act/.test(c));
  const k=version+(extra.length||missed.length?' differs':' same');counts[k]=(counts[k]||0)+1;counts.sections=(counts.sections||0)+cites.size;
  if(extra.length||missed.length)out.push(n+' '+version+' | listed, not in the text: '+extra.slice(0,12).join('; ')+' | in the text, not listed: '+missed.slice(0,12).join('; '));
 }catch(e){counts.failed=(counts.failed||0)+1;out.push(n+' not read: '+e.message);}
}}));
mkdirSync('statute-check/out',{recursive:true});writeFileSync('statute-check/out/check.txt',JSON.stringify({sample:sample.length,...counts},null,1)+'\n'+out.sort().join('\n')+'\n');console.log(counts);
