// Test-branch helper: reads the public ILGA pages listed in urls.json so their format can be studied.
import {readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
const list=JSON.parse(readFileSync('report-probe/urls.json','utf8')),out='report-probe/out/';
rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true});
const index=[];
async function one(item,i){
 const {url,method='GET',body,headers={},max=400000,cookie}=typeof item==='string'?{url:item}:item;
 const row={i,url,method,body};index[i]=row;const t=Date.now();
 try{
  const r=await fetch(url,{method,body,redirect:'manual',signal:AbortSignal.timeout(40000),headers:{'user-agent':'DansVersion-ILGA-Feed/1.0',cookie:cookie??'ILGA.Web.GAId=18; ILGA.Web.GANum=104',...headers}});
  row.status=r.status;row.type=r.headers.get('content-type');row.modified=r.headers.get('last-modified');row.location=r.headers.get('location');row.disposition=r.headers.get('content-disposition');row.length=r.headers.get('content-length');
  if(method!=='HEAD'){const b=Buffer.from(await r.arrayBuffer());row.bytes=b.length;row.ms=Date.now()-t;
   const ext=/html/.test(row.type)?'html':/pdf/.test(row.type)?'pdf':/json/.test(row.type)?'json':/javascript/.test(row.type)?'js':/csv/.test(row.type)?'csv':'txt';
   row.file=i+'.'+ext;writeFileSync(out+row.file,b.subarray(0,max));}
 }catch(e){row.error=String(e.cause||e);}
}
let n=0;await Promise.all(Array.from({length:3},async()=>{while(n<list.length){const i=n++;await one(list[i],i);}}));
writeFileSync(out+'index.json',JSON.stringify(index,null,1));
