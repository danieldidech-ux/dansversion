// Test-branch helper: the text of earlier assemblies' report files.
import {writeFileSync,mkdirSync} from 'node:fs';import {execFileSync} from 'node:child_process';import {gzipSync} from 'node:zlib';
const out=process.env.OUT+'/';mkdirSync(out,{recursive:true});
const base='https://www.ilga.gov/documents/reports/static/',th=n=>n+(n%100>10&&n%100<14?'th':({1:'st',2:'nd',3:'rd'})[n%10]||'th'),jobs=[];
for(let ga=93;ga<=103;ga++)for(const n of ['Sponsor Bill Listing By Name-House','Sponsor Bill Listing By Name-Senate','Committee Status Report - House','Committee Status Report - Senate','Status of Bills-Cumulative','Public Acts by Effective Date'])jobs.push(async()=>{
 const f='/tmp/a'+ga+n.replace(/\W/g,'')+'.pdf',r=await fetch(base+encodeURIComponent(th(ga)+n+'.pdf'),{headers:{'user-agent':'DansVersion-ILGA-Feed/1.0'}});if(!r.ok)throw Error(ga+n+r.status);writeFileSync(f,Buffer.from(await r.arrayBuffer()));
 writeFileSync(out+ga+'_'+n+'.txt.gz',gzipSync(execFileSync('pdftotext',['-layout',f,'-'],{maxBuffer:3e8}),{level:9}));});
let k=0;await Promise.all(Array.from({length:4},async()=>{while(k<jobs.length){const j=jobs[k++];try{await j();}catch(e){console.log(String(e));}}}));
