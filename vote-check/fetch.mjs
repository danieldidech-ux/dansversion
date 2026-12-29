// Test only (never on main): saves the text of ILGA's own roll-call PDFs for a sample of bills,
// so the vote map can be checked against them.
import {readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {archiveCookie} from '../web/classic/archive-source.mjs';
import {assemblyFor} from '../web/classic/assemblies.mjs';
const sample=JSON.parse(readFileSync(new URL('./sample.json',import.meta.url))),session={104:114,103:Number(process.env.SESSION_103)||112};
const ask=async(url,ga)=>{for(let i=0;;i++)try{const r=await fetch(url,{signal:AbortSignal.timeout(60000),headers:{'user-agent':'DansVersion-ILGA-Feed/1.0',cookie:archiveCookie(ga)}});if(!r.ok)throw Error('HTTP '+r.status);return r;}catch(e){if(i>1)throw e;await new Promise(d=>setTimeout(d,1500));}};
const clean=s=>s.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
const pages=new Map(),ranges=(u,ga)=>{if(!pages.has(u))pages.set(u,ask(u,ga).then(r=>r.text()));return pages.get(u);};
const out=[];let next=0;
await Promise.all([0,1,2].map(async()=>{while(next<sample.length){const s=sample[next++],[,type,n]=s.bill.match(/^([A-Z]+)(\d+)$/);
 const first=Math.floor((Number(n)-1)/100)*100+1,pad=x=>String(x).padStart(4,'0');
 const range='https://www.ilga.gov/Legislation/RegularSession/'+type+'?'+new URLSearchParams({DocTypeID:type,GaId:assemblyFor(s.ga).id,SessionId:session[s.ga],num1:pad(first),num2:pad(first+99)});
 const rec={...s,votes:[]};out.push(rec);
 try{const html0=await ranges(range,s.ga),link=[...html0.matchAll(/href="([^"]*\/BillStatus\?[^"]*)"/gi)].map(m=>new URL(m[1].replace(/&amp;/g,'&'),range)).find(u=>Number(u.searchParams.get('DocNum'))===Number(n)&&u.searchParams.get('DocTypeID')===type);
  if(!link){rec.error='not in range list';continue;}link.pathname+='/VoteHistory';
  const url=rec.url=link.href,html=await(await ask(url,s.ga)).text();rec.heading=clean(html.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i)?.[1]||'');
  for(const row of html.matchAll(/<tr\b[\s\S]*?<\/tr>/gi)){const a=row[0].match(/href="([^"]+\.pdf)"[^>]*>([\s\S]*?)<\/a>/i);if(!a||/committeevotes/i.test(a[1]))continue;
   const cells=[...row[0].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m=>clean(m[1])),v={pdf:new URL(a[1],url).href,label:clean(a[2]),cells};rec.votes.push(v);
   try{const f='/tmp/roll-'+Math.random().toString(36).slice(2)+'.pdf';writeFileSync(f,Buffer.from(await(await ask(v.pdf,s.ga)).arrayBuffer()));v.text=execFileSync('pdftotext',['-layout',f,'-'],{encoding:'utf8'});rmSync(f);}catch(e){v.error=e.message;}
  }}catch(e){rec.error=e.message;}
}}));
mkdirSync('vote-check/out',{recursive:true});writeFileSync('vote-check/out/rolls.json',JSON.stringify(out,null,1));
console.log(out.length,'bills',out.reduce((n,r)=>n+r.votes.length,0),'roll calls',out.filter(r=>r.error).length,'errors');
