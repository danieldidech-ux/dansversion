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
// The report forms on ILGA's Reports page, submitted the way its own links submit them.
if(process.env.POSTS!=='0'){
 const posts=JSON.parse(readFileSync('report-probe/posts.json','utf8')),rows=[],base='https://www.ilga.gov/Reports';
 const first=await fetch(base,{headers:{'user-agent':'DansVersion-ILGA-Feed/1.0',cookie:'ILGA.Web.GAId=18; ILGA.Web.GANum=104'}});
 const cookie=['ILGA.Web.GAId=18; ILGA.Web.GANum=104',...first.headers.getSetCookie().map(c=>c.split(';')[0])].join('; ');
 const token=(await first.text()).match(/__RequestVerificationToken" type="hidden" value="([^"]+)"/)?.[1];
 console.log('cookies',first.headers.getSetCookie().map(c=>c.split('=')[0]),'token',!!token);
 let k=0;await Promise.all(Array.from({length:3},async()=>{while(k<posts.length){const i=k++,p=posts[i],row={i,...p};rows[i]=row;const t=Date.now();
  try{
   const body=new URLSearchParams({hdnSubmit:'2',hdnRptType:p.type,hdnRptId:p.id,hdnRptTitle:p.title,cboCRYr:p.year||'2',txtDIRDate:p.date||'12/28/2026',txtStartDate:p.start||'12/28/2026',txtEndDate:p.end||'12/28/2026',...(p.notoken?{}:{__RequestVerificationToken:token})});
   const r=await fetch(base,{method:'POST',redirect:'manual',body,signal:AbortSignal.timeout(60000),headers:{'user-agent':'DansVersion-ILGA-Feed/1.0',...(p.notoken?{}:{cookie}),'content-type':'application/x-www-form-urlencoded'}});
   row.status=r.status;row.ctype=r.headers.get('content-type');row.location=r.headers.get('location');const b=Buffer.from(await r.arrayBuffer());row.bytes=b.length;row.ms=Date.now()-t;
   const text=b.toString();row.script=[...text.matchAll(/(?:window\.open|alert|location(?:\.href)?\s*=)[^\n]{0,300}/g)].map(m=>m[0]).filter(s=>!/MyLegislation/.test(s)).slice(0,6);
   writeFileSync(out+'post-'+i+(/pdf/.test(row.ctype)?'.pdf':'.html'),b.subarray(0,/pdf/.test(row.ctype)?600000:120000));
  }catch(e){row.error=String(e.cause||e);}
 }}));
 writeFileSync(out+'posts.json',JSON.stringify(rows,null,1));
}
