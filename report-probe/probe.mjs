// Test-branch helper: samples each public ILGA report so its layout can be studied.
import {readFileSync,writeFileSync,mkdirSync,rmSync,statSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';
const {previews,pdfs}=JSON.parse(readFileSync('report-probe/list.json','utf8')),out='report-probe/out/',base='https://www.ilga.gov';
rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true});
const get=(u,ms=60000)=>fetch(u,{signal:AbortSignal.timeout(ms),headers:{'user-agent':'DansVersion-ILGA-Feed/1.0',cookie:'ILGA.Web.GAId=18; ILGA.Web.GANum=104'}});
const pool=async(list,n,work)=>{let k=0;await Promise.all(Array.from({length:n},async()=>{while(k<list.length){const i=k++;try{await work(list[i],i);}catch(e){console.log('fail',JSON.stringify(list[i]),String(e.cause||e));}}}));};
const rows=[];
const dates=['04/11/2025','05/31/2025','08/15/2025','05/31/2026','04/16/2026','02/06/2026'];
await pool(previews,3,async([t,k])=>{
 const tries=t==='cr'?['y=2','y=1']:dates.map(d=>'d='+d+(Number(k)>=22&&![24,25,26,27,31,32,33,34,37,38].includes(Number(k))?'&d2='+d:''));
 let best=null;
 for(const q of tries){const u=base+'/Reports/Preview?t='+t+'&k='+k+'&ga=18&'+q+'&h=X',s=Date.now(),r=await get(u),x=await r.text(),main=x.match(/<main[\s\S]*?<\/main>/i)?.[0]||x;
  rows.push({t,k,q,status:r.status,bytes:x.length,links:(main.match(/BillStatus/gi)||[]).length,ms:Date.now()-s});
  if(!best||main.length>best.length)best=main;}
 writeFileSync(out+t+'-'+k+'.html',best.slice(0,60000));
});
const info=[];
await pool(pdfs,2,async(p,i)=>{
 const r=await get(base+encodeURI(p),240000),f='/tmp/r'+i+'.pdf';writeFileSync(f,Buffer.from(await r.arrayBuffer()));const s=Date.now();
 execFileSync('pdftotext',['-layout',f,f+'.txt']);const text=readFileSync(f+'.txt','utf8'),pages=text.split('\f');
 info.push({p,bytes:statSync(f).size,pages:pages.length-1,text:text.length,gz:gzipSync(text).length,ms:Date.now()-s});
 const mid=Math.floor(pages.length/2);writeFileSync(out+'pdf-'+i+'.txt',p+'\n'+pages.slice(0,3).join('\f')+'\n=====MIDDLE\n'+pages.slice(mid,mid+2).join('\f')+'\n=====END\n'+pages.slice(-3).join('\f'));
});
writeFileSync(out+'previews.json',JSON.stringify(rows));writeFileSync(out+'pdfs.json',JSON.stringify(info));
