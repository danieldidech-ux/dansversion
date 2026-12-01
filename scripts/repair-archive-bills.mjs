// Supports explicit special-session prefixes in official XML titles.
import{readFileSync}from'node:fs';import{X509Certificate}from'node:crypto';import{rootCertificates,setDefaultCACertificates}from'node:tls';
import{readFile,writeFile,readdir,unlink}from'node:fs/promises';import{gzipSync,gunzipSync}from'node:zlib';
import{parseArchiveXML,billPackName,canonicalBillType,actionStatus}from'../web/classic/archive-bill-data.mjs';
const pem = readFileSync(new URL('../sectigo-ovr40.pem', import.meta.url), 'utf8');
const issuer = new X509Certificate(pem);
if (!issuer.ca || Date.now() < Date.parse(issuer.validFrom) || Date.now() > Date.parse(issuer.validTo) || !rootCertificates.some((rootPem) => {
  const root = new X509Certificate(rootPem);
  return root.subject === issuer.issuer && issuer.verify(root.publicKey);
})) throw new Error('Unverified ILGA intermediate');
setDefaultCACertificates([...rootCertificates, pem]);

const root='https://ftp.ilga.gov',folder='web/classic/archive-bills';
async function fetchText(url){let error;for(let i=0;i<3;i++)try{const r=await fetch(url,{headers:{'user-agent':'OGILGA historical archive capture'},signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error('HTTP '+r.status);return new TextDecoder('windows-1252').decode(await r.arrayBuffer());}catch(e){error=e;await new Promise(r=>setTimeout(r,300*(i+1)));}throw error;}

const manifest=JSON.parse(await readFile(folder+'/manifest.json','utf8')),packs=new Map(),failures=[];
for(const file of await readdir(folder))if(/^\d+-\d+-[A-Z]+-\d+\.json\.gz$/.test(file)){
 const records=JSON.parse(gunzipSync(await readFile(folder+'/'+file)));
 for(const data of Object.values(records)){
  data.type=canonicalBillType(data.type);data.status=actionStatus(data.actions,data.type,!!data.alternate);
  const name=billPackName(data.ga,data.session,data.type,data.number);if(!packs.has(name))packs.set(name,{});packs.get(name)[data.number]=data;
 }
}
let next=0;await Promise.all(Array.from({length:8},async()=>{while(next<manifest.failures.length){const {file}=manifest.failures[next++];try{
 const data=parseArchiveXML(await fetchText(root+file),file),name=billPackName(data.ga,data.session,data.type,data.number);
 if(!packs.has(name))packs.set(name,{});packs.get(name)[data.number]=data;
}catch(e){failures.push({file,error:e.message});}}}));
const assemblies=new Map();
for(const[name,records]of packs){await writeFile(folder+'/'+name,gzipSync(JSON.stringify(records)));for(const d of Object.values(records)){
 if(!assemblies.has(d.ga))assemblies.set(d.ga,{ga:d.ga,count:0,statuses:{},index:[]});const a=assemblies.get(d.ga);a.count++;a.statuses[`${d.session}|${d.type}|${d.number}`]=d.status;a.index.push([d.session,d.type,d.number,d.title]);
}}
for(const file of await readdir(folder))if(/^\d+-\d+-(?:HJ|SJ|JS|HC|SC|SP)-\d+\.json\.gz$/.test(file))await unlink(folder+'/'+file);
for(const[ga,data]of assemblies){await writeFile(`${folder}/${ga}-status.json.gz`,gzipSync(JSON.stringify(data)));console.log('Saved',ga,data.count);}
await writeFile(folder+'/manifest.json',JSON.stringify({assemblies:Object.fromEntries([...assemblies].map(([ga,d])=>[ga,d.count])),failures}));
if(failures.length)console.log('Unresolved official source records:',JSON.stringify(failures));
