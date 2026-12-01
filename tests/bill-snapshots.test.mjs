import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import catalog from '../web/classic/bill-index-data.mjs';
test('every listed current bill has a complete, correctly scoped overview snapshot',()=>{
 let count=0;
 for(const range of catalog.ranges)for(const [n] of range.bills){
  const number=range.type+String(n).padStart(4,'0');
  const data=JSON.parse(gunzipSync(readFileSync(new URL('../web/classic/bill-snapshots/104-'+number+'.json.gz',import.meta.url))));
  assert.equal(data.ga,104);assert.equal(data.number,number);
  assert.ok(data.summary.subject,number+' has a subject');assert.match(data.markup,/menuTabs/);assert.ok(Number.isFinite(Date.parse(data.retrievedAt)));
  const q=new Map([...new URL(data.officialUrl).searchParams].map(([k,v])=>[k.toLowerCase(),v]));
  assert.equal(q.get('gaid'),'18');assert.equal(q.get('sessionid'),'114');assert.equal(q.get('doctypeid'),range.type);assert.equal(Number(q.get('docnum')),n);
  count++;
 }
 assert.ok(count>13000);
});
