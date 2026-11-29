import {sourceLinks} from '../source-links.mjs';
import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {gunzipSync} from 'node:zlib';
import {snapshotKey} from '../web/classic/snapshot-key.mjs';
const folder=new URL('../web/classic/snapshots/',import.meta.url);
test('every published reader snapshot is complete and keyed independently of display labels',()=>{
 const manifest=JSON.parse(readFileSync(new URL('manifest.json',folder)));assert.deepEqual(manifest.failures,[]);
 const keys=new Set();const counts={};
 for(const entry of manifest.pages){assert.equal(snapshotKey(entry.params),entry.key);assert.ok(!keys.has(entry.key));keys.add(entry.key);counts[entry.params.view]=(counts[entry.params.view]||0)+1;
  const data=JSON.parse(gunzipSync(readFileSync(new URL(entry.key+'.json.gz',folder))));assert.ok(Number.isFinite(Date.parse(data.retrievedAt)),entry.key);assert.ok(data.markup||data.ranges?.length,entry.key);
 }
 assert.equal(counts.profile,354);assert.ok(counts.statutes>3500);assert.ok(counts.acts>5);assert.ok(counts.constitution>=19);
 for(const key of ['profile-House-3400','profile-House-3347-primary','statutes-Chapters','statutes-Acts-2','constitution-conmain','constitution-con1','constitution-conent','acts','acts-1'])assert.ok(keys.has(key),key);
 assert.equal(snapshotKey({view:'statutes',part:'Articles',ChapterID:'2',ActID:'84',ActName:'Any label'}),'statutes-Articles-2-84');
 assert.equal(snapshotKey({view:'constitution',page:'../../feed.mjs'}),null);
});

test('every linked statute child has its own saved page, including encoded article URLs',()=>{
 const manifest=JSON.parse(readFileSync(new URL('manifest.json',folder))),keys=new Set(manifest.pages.map(p=>p.key));let articles=0;
 for(const entry of manifest.pages.filter(p=>p.params.view==='statutes')){
  const next={Chapters:'Acts',Acts:'Articles',Articles:'details'}[entry.params.part||'Chapters'];if(!next)continue;
  const data=JSON.parse(gunzipSync(readFileSync(new URL(entry.key+'.json.gz',folder))));
  for(const u of sourceLinks(data.markup,data.officialUrl)){
   if(u.pathname.toLowerCase()!=='/legislation/ilcs/'+next.toLowerCase())continue;
   u.searchParams.set('view','statutes');u.searchParams.set('part',next);const key=snapshotKey(u.searchParams);assert.ok(key&&keys.has(key),u.href);if(next==='details')articles++;
  }
 }
 assert.ok(articles>500);assert.ok(keys.has('statutes-details-17-1005-100000-700000'));
});
test('numeric HTML references are decoded before parsing a URL',()=>{
 const [u]=sourceLinks('<a href="/Legislation/ILCS/details?ChapAct=105&#x2B;ILCS&#x2B;5%2F&SeqStart=100000&SeqEnd=700000">Article</a>','https://www.ilga.gov');
 assert.equal(u.searchParams.get('SeqStart'),'100000');assert.equal(u.searchParams.get('ChapAct'),'105 ILCS 5/');
});

test('both committee directories have saved pages keyed separately',()=>{
 for(const chamber of ['House','Senate']){
  const key=snapshotKey({view:'committees',chamber});assert.equal(key,'committees-'+chamber);
  const data=JSON.parse(gunzipSync(readFileSync(new URL(key+'.json.gz',folder))));
  assert.ok(Number.isFinite(Date.parse(data.retrievedAt)));
  assert.match(data.markup,/<table/);
  assert.ok(data.markup.includes('/'+chamber+'/')||data.markup.includes('/'+chamber.toLowerCase()+'/'));
 }
 assert.equal(snapshotKey({view:'committees',chamber:'House',id:'3123'}),null);
});
