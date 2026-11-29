import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSponsorBatches} from '../web/classic/sponsor-batches.mjs';
const tick=()=>new Promise(r=>setImmediate(r));
test('one shared batch publishes all sponsors together and retains a snapshot during refresh',async()=>{
 let now=100000,requests=0,active=0,max=0,releases=[];
 const rows=Array.from({length:6},(_,i)=>({number:'SB'+(i+1),url:'bill'+i}));
 const reader={range:async()=>({bills:rows}),summary:async url=>{requests++;active++;max=Math.max(max,active);await new Promise(r=>releases.push(r));active--;return {summary:{senateSponsor:url}};}};
 const batches=createSponsorBatches(reader,()=>now);
 assert.equal(batches.get('SB:1','index').pending,true);
 await tick();assert.equal(requests,2);
 for(let i=0;i<3;i++){assert.deepEqual(batches.get('SB:1','index').bills,[]);releases.splice(0).forEach(r=>r());await tick();}
 const done=batches.get('SB:1','index');assert.equal(done.pending,false);assert.equal(done.bills.length,6);assert.ok(done.bills.every(b=>b.summary));assert.equal(requests,6);assert.equal(max,2);
 now+=61000;assert.equal(batches.get('SB:1','index').bills.length,6);assert.equal(batches.get('SB:1','index').pending,true);
 for(let i=0;i<4;i++){await tick();releases.splice(0).forEach(r=>r());}await tick();
});
test('failures retain previous sponsors, and unrelated batches share the two-request limit',async()=>{
 let now=100000,active=0,max=0,fail=false;
 const reader={range:async url=>({bills:[{number:url,url}]}),summary:async url=>{active++;max=Math.max(max,active);await tick();active--;if(fail)throw Error('offline');return {summary:{houseSponsor:url}};}};
 const batches=createSponsorBatches(reader,()=>now);
 for(let i=0;i<8;i++)batches.get('HB:'+i,'HB'+i);
 for(let i=0;i<12;i++)await tick();assert.equal(max,2);
 assert.equal(batches.get('HB:0','HB0').bills[0].summary.houseSponsor,'HB0');
 fail=true;now+=61000;batches.get('HB:0','HB0');for(let i=0;i<5;i++)await tick();
 assert.equal(batches.get('HB:0','HB0').bills[0].summary.houseSponsor,'HB0');
});
