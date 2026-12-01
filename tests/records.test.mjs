import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
for(const chamber of ['House','Senate'])for(const kind of ['Journals','Transcripts'])test(chamber+' '+kind+' have complete immutable local PDFs',()=>{
 const folder=new URL('../web/classic/records/',import.meta.url),data=JSON.parse(readFileSync(new URL('104-'+chamber+'-'+kind+'.json',folder)));
 assert.equal(data.ga,104);assert.equal(data.chamber,chamber);assert.equal(data.kind,kind);assert.ok(data.documents.length>=90);
 const seen=new Set();
 for(const d of data.documents){assert.ok(!seen.has(d.id));seen.add(d.id);assert.match(d.label,/Legislative Day/);assert.match(d.source,new RegExp('/Documents/'+chamber+'/'+kind.toLowerCase()+'/'));assert.match(d.source,kind==='Journals'?/\/104\//:/trans104\//);
 assert.match(d.file,/^files\/[a-f0-9]{64}\.pdf$/);
 const bytes=readFileSync(new URL(d.file,folder));assert.equal(bytes.length,d.bytes);assert.equal(bytes.subarray(0,5).toString(),'%PDF-');assert.equal(createHash('sha256').update(bytes).digest('hex'),d.sha256);
 }
});
