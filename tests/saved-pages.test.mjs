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

test('School Code article links have individual saved pages',()=>{
 const data=JSON.parse(gunzipSync(readFileSync(new URL('statutes-Articles-17-1005.json.gz',folder))));
 const links=[...data.markup.matchAll(/href=["']([^"']+)["']/gi)].map(m=>m[1]).filter(s=>/details/i.test(s));
 console.log('School Code source links',JSON.stringify(links.slice(0,6)));
 assert.ok(links.length>5,'School Code has article pages');
});
