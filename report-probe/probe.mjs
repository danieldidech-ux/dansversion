// Test-branch helper: the text of current report files.
import {writeFileSync,mkdirSync} from 'node:fs';import {execFileSync} from 'node:child_process';import {gzipSync} from 'node:zlib';
const out=process.env.OUT+'/';mkdirSync(out,{recursive:true});
const base='https://www.ilga.gov/documents/reports/static/',jobs=[];
for(const n of ['Committee Status Report - House','Committee Status Report-House','Committee Status Report - Senate','Bills In Opposite Chamber-with Synopsis-House','Bills In Opposite Chamber-with Synopsis-Senate','Bill Synopsis-All Bills Passed Both Houses-with Last Action-Cumulative','Bill Synopsis-All Bills Passed Both Houses-with Last Action-Cumulative1styear','Public Acts Syn','Bills by Sponsor-House-D','Bill Synopsis-All Introduced Bills-with Last Action-Cumulative'])jobs.push(async()=>{const f='/tmp/c'+n.replace(/\W/g,'')+'.pdf',r=await fetch(base+encodeURIComponent(n+'.pdf'),{headers:{'user-agent':'DansVersion-ILGA-Feed/1.0'}});if(!r.ok)throw Error(n+r.status);writeFileSync(f,Buffer.from(await r.arrayBuffer()));
 for(const [mode,ext] of [['-layout','txt'],['-raw','raw']])writeFileSync(out+'104_'+n+'.'+ext+'.gz',gzipSync(execFileSync('pdftotext',[mode,f,'-'],{maxBuffer:5e8}),{level:9}));});
let k=0;await Promise.all(Array.from({length:4},async()=>{while(k<jobs.length){const j=jobs[k++];try{await j();}catch(e){console.log(String(e));}}}));
