import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scheduledHearings,createLiveHearings} from '../web/classic/hearing-live-source.mjs';
const now=Date.parse('2026-12-01T23:00:00Z');
const row=(id,hearing,date='12/1/2026')=>`<tr><td>${date}</td><td><script>fetch('/api/audiovideo/GetStatusByKeyword?strkeyword=Room 114')</script><a href="https://ilga.gov/House/hearings/details/${id}/${hearing}">Details</a></td></tr>`;
const html='<h2>House Schedules</h2>'+row(3222,23238)+row(100,23239)+row(101,23240,'12/2/2026')+row(3222,23238);
test('uses only today in Springfield and deduplicates repeated week/month tables',()=>{
 assert.deepEqual(scheduledHearings(html,'House',now).map(h=>h.committeeId),['3222','100']);
 assert.equal(scheduledHearings(html,'House',Date.parse('2026-12-02T05:59:00Z')).length,2);
 assert.equal(scheduledHearings(html,'House',Date.parse('2026-12-02T06:01:00Z')).length,1);
 assert.equal(scheduledHearings(html,'Senate',now).length,0);
});
test('only an OPEN hearing with an Online feed lights up; cached and failed checks clear safely',async()=>{
 let clock=now,fail=false,online=true,calls=0;
 const fetcher=async url=>{
  calls++;if(fail)throw Error('down');assert.ok(url.startsWith('https://ilga.gov/'));
  if(url.endsWith('/Schedules'))return new Response(html,{headers:{'content-type':'text/html'}});
  const value=url.includes('GetHearingStatus')?{name:url.endsWith('23238')?'OPEN':'REC'}:[{entity:'House',status:online?'Online':'Offline',vimeoId:'4443382'}];
  return new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
 };
 const get=createLiveHearings(fetcher,()=>clock);
 const [a,b]=await Promise.all([get('House'),get('House')]);assert.deepEqual(a,b);assert.equal(a.hearings.length,1);assert.equal(a.hearings[0].committeeId,'3222');
 const before=calls;await get('House');assert.equal(calls,before);
 clock+=21000;online=false;assert.equal((await get('House')).hearings.length,0);
 clock+=21000;fail=true;const unavailable=await get('House');assert.equal(unavailable.stale,true);assert.deepEqual(unavailable.hearings,[]);
 await assert.rejects(get('external'));
});
