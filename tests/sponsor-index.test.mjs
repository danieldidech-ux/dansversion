import {test} from 'node:test';
import assert from 'node:assert/strict';
import {savedSponsor,newestSponsor} from '../web/classic/sponsor-index.mjs';
import {savedSponsorRange,createSponsorBatches} from '../web/classic/sponsor-batches.mjs';
import catalog from '../web/classic/bill-index-data.mjs';
test('every published bill has a verified sponsor snapshot, including the reported range',()=>{
  for(const range of catalog.ranges)for(const [n] of range.bills){
    const number=range.type+n,record=savedSponsor(number);
    assert.ok(record,number);assert.ok(Number.isFinite(Date.parse(record.retrievedAt)),number);
    assert.ok(['','both','signed','vetoed','passed','committee','floor','floor-both'].includes(record.summary.billStatus));
    for(const chamber of ['senate','house'])assert.match(record.summary[chamber+'SponsorId'],/^\d*$/);
  }
  assert.equal(savedSponsorRange('HB:1001:1100').length,100);
  assert.equal(savedSponsor('SB315').summary.senateSponsor,'Mary Edly-Allen');
  assert.equal(savedSponsor('SB0315').summary.houseSponsor,'Daniel Didech');
  assert.equal(savedSponsor('HB999999'),null);
});
test('snapshots are independent and older cached responses cannot replace newer verification',()=>{
  const original=savedSponsor('HB1001');const at=original.retrievedAt;
  const older={summary:{houseSponsor:'Old'},retrievedAt:'2020-01-01T00:00:00Z'};
  assert.equal(newestSponsor(original,older),original);
  const newer={summary:{houseSponsor:'Updated'},retrievedAt:'2099-01-01T00:00:00Z'};
  assert.equal(newestSponsor(original,newer),newer);
  assert.equal(newestSponsor(original,{...newer,summary:{complete:false}}),original);
  original.summary.houseSponsor='Changed';
  assert.notEqual(savedSponsor('HB1001').summary.houseSponsor,'Changed');
  assert.equal(savedSponsor('HB1001').retrievedAt,at);
});
test('a cold server immediately returns all saved sponsors while ILGA is unavailable',async()=>{
  let release;const held=new Promise(resolve=>release=resolve);
  const reader={range:async()=>{await held;throw Error('offline');}};
  const batches=createSponsorBatches(reader);
  const result=batches.get('HB:1001:1100','official-index');
  assert.equal(result.pending,true);assert.equal(result.bills.length,100);
  assert.ok(result.bills.every(b=>b.summary.houseSponsor&&b.retrievedAt));
  const at=result.bills[0].retrievedAt;
  release();await new Promise(r=>setImmediate(r));
  assert.equal(batches.get('HB:1001:1100','official-index').bills[0].retrievedAt,at);
});

test('background polls transfer only progress while the saved snapshot remains available',async()=>{
  const {serveClassic}=await import('../web/classic/serve.mjs');
  let release;const held=new Promise(r=>release=r);
  const reader={range:async()=>{await held;throw Error('offline');}};
  async function request(extra=''){
    let status,body;
    await serveClassic({method:'GET'},{writeHead(code){status=code;},end(value){body=value;}},new URL('http://localhost/classic/api/range-sponsors?type=HB&first=1001&last=1100'+extra),reader,null);
    assert.equal(status,200);return JSON.parse(body);
  }
  const progress=await request('&pending=metadata');assert.equal(progress.pending,true);assert.deepEqual(progress.bills,[]);
  assert.equal((await request()).bills.length,100);
  release();await new Promise(r=>setImmediate(r));
  const completed=await request('&pending=metadata');assert.equal(completed.pending,false);assert.equal(completed.bills.length,100);
});

test('Joint Session resolutions retain their actual House chief sponsor',async()=>{
 const {createReader}=await import('../reader.mjs');
 const url='https://ilga.gov/Legislation/BillStatus?DocTypeID=JSR&DocNum=1&GAID=18&SessionID=114';
 const reader=createReader(async()=>({officialUrl:url,retrievedAt:new Date().toISOString(),html:'<div class="tab-content"><h2>Joint Session</h2><div id="sponsorDiv"><a href="/House/Members/Details/3278">Robyn Gabel</a></div></div>'}));
 const data=await reader.summary(url);assert.equal(data.complete,true);assert.equal(data.summary.primarySponsor,'Robyn Gabel');assert.equal(data.summary.otherChamberSponsor,'');
});
