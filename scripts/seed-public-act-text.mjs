import{readFileSync}from'node:fs';import{readFile,writeFile}from'node:fs/promises';import{gzipSync,gunzipSync}from'node:zlib';import{X509Certificate}from'node:crypto';import{rootCertificates,setDefaultCACertificates}from'node:tls';import{decodeHtml}from'../html-decoder.mjs';
const pem = readFileSync(new URL('../sectigo-ovr40.pem', import.meta.url), 'utf8');
const issuer = new X509Certificate(pem);
if (!issuer.ca || Date.now() < Date.parse(issuer.validFrom) || Date.now() > Date.parse(issuer.validTo) || !rootCertificates.some((rootPem) => {
  const root = new X509Certificate(rootPem);
  return root.subject === issuer.issuer && issuer.verify(root.publicKey);
})) throw new Error('Unverified ILGA intermediate');
setDefaultCACertificates([...rootCertificates, pem]);


const id='101-0081',file='web/classic/snapshots/publicact-'+id+'.json.gz';
const data=JSON.parse(gunzipSync(await readFile(file)));if(data.textMarkup){console.log('Complete Public Act snapshot already saved');process.exit(0);}
const url='https://www.ilga.gov/documents/legislation/PublicActs/101/101-0081.htm';
const r=await fetch(url,{signal:AbortSignal.timeout(90000)});if(!r.ok)throw Error('Official full-text HTTP '+r.status);const bytes=await r.arrayBuffer();if(bytes.byteLength>64*1024*1024)throw Error('Act exceeds text budget');
const html=decodeHtml(bytes,r.headers.get('content-type'));const text=html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1];if(!text||!text.includes('Public Act '+id)||!text.includes('Township Code'))throw Error('Full-text identity mismatch');
data.textMarkup=text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'');data.textUrl=url;await writeFile(file,gzipSync(JSON.stringify(data)));console.log('Full act captured',bytes.byteLength,'bytes',data.textMarkup.length,'text characters');
