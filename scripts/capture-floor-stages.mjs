import {readdir,writeFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createReader} from '../reader.mjs';
const strings=[''],lookup=new Map([['',0]]),records={};
const intern=v=>{v=v||'';if(!lookup.has(v)){lookup.set(v,strings.length);strings.push(v);}return lookup.get(v);};
let checked=0;
for(const file of (await readdir('web/classic/bill-snapshots')).filter(f=>/^104-(?:HB|SB)\d+\.json\.gz$/.test(f)).sort()){
 if(++checked%500===0)console.log('Checked',checked);
 if(process.env.FLOOR_DEBUG)console.log(file);
 const d=JSON.parse(gunzipSync(readFileSync('web/classic/bill-snapshots/'+file)));
 const reader=createReader(async()=>({html:d.markup,officialUrl:d.officialUrl,retrievedAt:d.retrievedAt}));
 const {summary:s}=await reader.summary(d.officialUrl);
 if(!['floor','floor-both'].includes(s.billStatus))continue;
 records[d.number]=[s.senateSponsor,s.houseSponsor,s.senateSponsorId,s.houseSponsorId,s.billStatus,d.retrievedAt].map(intern).concat(!!s.bothChambers);
}
await writeFile('web/classic/floor-index-data.mjs','export default '+JSON.stringify({strings,records})+';\n');
console.log('Saved floor stages:',Object.keys(records).length);
