import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeMedia,createMediaDirectory} from '../web/classic/media-source.mjs';
const room={id:5,entity:'House',linkName:'Room 114',building:'Capitol',city:'Springfield',status:'Online',audioOnly:false,isVirtual:false,vimeoId:'4443382'};
const response=items=>new Response(JSON.stringify(items),{headers:{'content-type':'application/json'}});
test('normalizes only known chambers and safe numeric player identities',()=>{
 assert.equal(normalizeMedia([room],'House')[0].status,'online');
 assert.equal(normalizeMedia([{...room,vimeoId:'https://evil.test'}],'House')[0].vimeoId,null);
 assert.throws(()=>normalizeMedia([room,room],'House'));
 assert.throws(()=>normalizeMedia([room],'Senate'));
 assert.throws(()=>normalizeMedia([],'House'));
});
test('coalesces status checks, expires after 15 seconds and clears stale Live claims',async()=>{
 let calls=0,time=0,fail=false,release;
 const get=createMediaDirectory(async url=>{calls++;assert.equal(url,'https://ilga.gov/API/AudioVideo/GetStatusByEntity?strEntity=House');if(fail)throw Error('offline');await new Promise(r=>release=r);return response([room]);},()=>time);
 const a=get('House'),b=get('House');release();assert.deepEqual(await a,await b);assert.equal(calls,1);
 assert.equal((await get('House')).rooms[0].status,'online');assert.equal(calls,1);
 time=16000;fail=true;const old=await get('House');assert.equal(old.stale,true);assert.equal(old.rooms[0].status,'unknown');assert.equal(old.rooms[0].vimeoId,'4443382');
 await assert.rejects(get('http://evil.test'));assert.equal(calls,2);
});
test('rejects invalid upstream and bounds response size',async()=>{
 for(const fetcher of [async()=>new Response('<html>Error</html>'),async()=>response([{...room,entity:'Senate'}]),async()=>response([{...room,extra:'x'.repeat(130000)}])]){
  await assert.rejects(createMediaDirectory(fetcher)('House'));
 }
});
