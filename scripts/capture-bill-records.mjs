// Save complete overview records, independently of a visitor's browser cache.
import {readFileSync} from 'node:fs';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {X509Certificate} from 'node:crypto';
import {rootCertificates,setDefaultCACertificates} from 'node:tls';
import {gzipSync,gunzipSync} from 'node:zlib';
import catalog from '../web/classic/bill-index-data.mjs';
import {createReader,officialUrl} from '../reader.mjs';
import {decodeHtml} from '../html-decoder.mjs';
import {billRecord} from '../web/classic/bill-api.mjs';
import {archiveCookie,parseArchivePage} from '../web/classic/archive-source.mjs';
const pem=readFileSync(new URL('../sectigo-ovr40.pem',import.meta.url),'utf8'),issuer=new X509Certificate(pem);
if(!issuer.ca||Date.now()<Date.parse(issuer.validFrom)||Date.now()>Date.parse(issuer.validTo)||!rootCertificates.some(p=>{const root=new X509Certificate(p);return root.subject===issuer.issuer&&issuer.verify(root.publicKey);}))throw Error('Unverified ILGA intermediate');
setDefaultCACertificates([...rootCertificates,pem]);
const folder='web/classic/bill-snapshots';await mkdir(folder,{recursive:true});
const bills=catalog.ranges.flatMap(r=>r.bills.map(([n,title,id])=>({number:r.type+String(n).padStart(4,'0'),title,url:/^\d+$/.test(id)?'https://www.ilga.gov/Legislation/BillStatus?'+new URLSearchParams({DocNum:n,GAID:18,DocTypeID:r.type,LegId:id,SessionID:114}):id})));
// The reported bill is captured first, followed by the complete saved catalog.
bills.sort((a,b)=>Number(b.number==='SB3527')-Number(a.number==='SB3527'));
let cursor=0,saved=0;const failures=[];
async function capture(bill){
 const file=folder+'/104-'+bill.number+'.json.gz';
 try{const d=JSON.parse(gunzipSync(await readFile(file)));if(d.number===bill.number&&d.markup&&d.ga===104)return;}catch{}
 let error;
 for(let attempt=0;attempt<3;attempt++)try{
  let url=officialUrl(bill.url),page;
  for(let redirects=0;redirects<5;redirects++){
   const response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(25000),headers:{cookie:archiveCookie(104),'user-agent':'OGILGA bill snapshot capture'}});
   if([301,302,303,307,308].includes(response.status)){const next=response.headers.get('location');await response.body?.cancel();url=officialUrl(new URL(next,url).href);continue;}
   if(!response.ok)throw Error('HTTP '+response.status);
   if(!response.headers.get('content-type')?.includes('text/html'))throw Error('Invalid content type');
   page={html:decodeHtml(await response.arrayBuffer(),response.headers.get('content-type')),officialUrl:url.href,retrievedAt:new Date().toISOString()};break;
  }
  if(!page)throw Error('Redirect limit');
  parseArchivePage(page,104); // Reject an upstream assembly switch.
  const load=async()=>page,record=await billRecord(bill,new URLSearchParams(),load,createReader(load));
  if(!record.markup.includes('menuTabs')||!record.summary?.subject)throw Error('Incomplete overview');
  await writeFile(file,gzipSync(JSON.stringify({...record,ga:104})));return;
 }catch(e){error=e;await new Promise(r=>setTimeout(r,500*(attempt+1)));}
 throw error;
}
await Promise.all(Array.from({length:4},async()=>{while(cursor<bills.length){const bill=bills[cursor++];try{await capture(bill);saved++;}catch(e){failures.push({number:bill.number,error:e.message});console.log('Unavailable',bill.number,e.message);}if(cursor%250===0)console.log('Saved',saved,'of',bills.length);}}));
await writeFile(folder+'/manifest.json',JSON.stringify({ga:104,capturedAt:new Date().toISOString(),count:saved,expected:bills.length,failures})+'\n');
console.log('Saved',saved,'bill snapshots;',failures.length,'unavailable');
if(failures.length)process.exitCode=1;
