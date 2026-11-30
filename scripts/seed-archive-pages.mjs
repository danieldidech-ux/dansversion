import{readFile,writeFile}from'node:fs/promises';import{gunzipSync}from'node:zlib';import{createHash}from'node:crypto';import index from'../web/classic/archive-index.mjs';
const seeds=JSON.parse(await readFile(new URL('./archive-special-seeds.json',import.meta.url)));
for(const item of seeds){const zipped=Buffer.from(item,'base64'),data=JSON.parse(gunzipSync(zipped)),u=new URL(data.officialUrl);u.searchParams.sort();const key=data.ga+'|'+u.pathname+u.search,file=createHash('sha256').update(key).digest('hex')+'.json.gz';await writeFile(new URL('../web/classic/archive-snapshots/'+file,import.meta.url),zipped);index[key]={file,retrievedAt:data.retrievedAt};}
await writeFile(new URL('../web/classic/archive-index.mjs',import.meta.url),'export default '+JSON.stringify(index)+';\n');
