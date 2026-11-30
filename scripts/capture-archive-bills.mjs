import{currentAssembly}from'../web/classic/assembly-lifecycle.mjs';
import{readFileSync}from'node:fs';import{X509Certificate}from'node:crypto';import{rootCertificates,setDefaultCACertificates}from'node:tls';
import{mkdir,readFile,writeFile}from'node:fs/promises';import{gzipSync,gunzipSync}from'node:zlib';
import{parseArchiveXML,billPackName}from'../web/classic/archive-bill-data.mjs';
const pem = readFileSync(new URL('../sectigo-ovr40.pem', import.meta.url), 'utf8');
const issuer = new X509Certificate(pem);
if (!issuer.ca || Date.now() < Date.parse(issuer.validFrom) || Date.now() > Date.parse(issuer.validTo) || !rootCertificates.some((rootPem) => {
  const root = new X509Certificate(rootPem);
  return root.subject === issuer.issuer && issuer.verify(root.publicKey);
})) throw new Error('Unverified ILGA intermediate');
setDefaultCACertificates([...rootCertificates, pem]);

const root='https://ftp.ilga.gov',folder='web/classic/archive-bills';await mkdir(folder,{recursive:true});
const failures=[],manifest={};
async function fetchText(url){let error;for(let i=0;i<3;i++)try{const r=await fetch(url,{headers:{'user-agent':'OGILGA historical archive capture'},signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error('HTTP '+r.status);return new TextDecoder('windows-1252').decode(await r.arrayBuffer());}catch(e){error=e;await new Promise(r=>setTimeout(r,300*(i+1)));}throw error;}
const directory=await fetchText(root+'/Legislation/');const gas=[...directory.matchAll(/HREF="\/Legislation\/(\d+)\/"/g)].map(m=>Number(m[1])).filter(n=>n<currentAssembly()&&(!process.env.ARCHIVE_GAS||process.env.ARCHIVE_GAS.split(',').map(Number).includes(n))).sort((a,b)=>b-a);
for(const ga of gas){
 const listing=await fetchText(`${root}/Legislation/${ga}/BillStatus/XML/`),files=[...listing.matchAll(/HREF="([^"]+\.xml)"/gi)].map(m=>m[1]);
 const packs=new Map(),statuses={},index=[];let next=0,done=0;
 try{const old=JSON.parse(gunzipSync(await readFile(`${folder}/${ga}-status.json.gz`)));if(old.count===files.length){manifest[ga]=old.count;console.log('Already saved',ga,old.count);continue;}}catch{}
 const start=Date.now();
 await Promise.all(Array.from({length:8},async()=>{while(next<files.length){const file=files[next++];try{const data=parseArchiveXML(await fetchText(root+file),file),name=billPackName(data.ga,data.session,data.type,data.number);if(!packs.has(name))packs.set(name,{});packs.get(name)[data.number]=data;statuses[`${data.session}|${data.type}|${data.number}`]=data.status;index.push([data.session,data.type,data.number,data.title]);}catch(e){failures.push({file,error:e.message});}if(++done%1000===0)console.log(ga,done+'/'+files.length,Math.round((Date.now()-start)/1000)+'s');}}));
 for(const [name,data]of packs)await writeFile(folder+'/'+name,gzipSync(JSON.stringify(data)));
 await writeFile(`${folder}/${ga}-status.json.gz`,gzipSync(JSON.stringify({ga,count:Object.keys(statuses).length,statuses,index})));
 manifest[ga]=Object.keys(statuses).length;console.log('Saved',ga,manifest[ga]);
}
await writeFile(folder+'/manifest.json',JSON.stringify({assemblies:manifest,failures}));
if(failures.length)throw Error(failures.length+' missing archive records');
