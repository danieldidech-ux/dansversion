import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadSchedule,validSchedule} from '../web/classic/schedule-data.mjs';
import {currentAssembly} from '../web/classic/assembly-lifecycle.mjs';
const record=(at='2026-12-15T17:00:00Z')=>({ga:currentAssembly(),retrievedAt:at,officialUrl:'https://www.ilga.gov/House/Schedules',markup:'<h2>Session Schedule</h2><p>Saved calendar</p>'});
const storage={getItem:()=>null,setItem:()=>{}};
const tick=()=>new Promise(r=>setImmediate(r));
test('first visitor sees the saved schedule before a slow live response, then receives newer data',async()=>{
 const seen=[];let finish;
 const live=new Promise(r=>finish=r);
 const task=loadSchedule({chamber:'House',url:'https://feed.test/chamber',storage,render:d=>seen.push(d),onError:()=>assert.fail(),
 fetcher:async url=>String(url).includes('feed.test')?live:new Response(JSON.stringify(record()))});
 await tick();assert.equal(seen.length,1);
 finish(new Response(JSON.stringify(record('2026-12-15T17:01:00Z'))));
 await task;assert.equal(seen.length,2);assert.equal(seen[1].retrievedAt,'2026-12-15T17:01:00Z');
});
test('failed live request retains the available schedule',async()=>{
 let displayed,error;
 await loadSchedule({chamber:'House',url:'https://feed.test/chamber',storage,render:d=>displayed=d,onError:d=>error=d,
 fetcher:async url=>{if(String(url).includes('feed.test'))throw Error('offline');return new Response(JSON.stringify(record()));}});
 assert.equal(displayed.markup,record().markup);assert.equal(error.markup,record().markup);
});
test('reject wrong assembly, chamber and schedule tab',()=>{
 assert.equal(validSchedule({...record(),ga:currentAssembly()-1},'House'),false);
 assert.equal(validSchedule(record(),'Senate'),false);
 assert.equal(validSchedule(record(),'House','legislation'),false);
 assert.equal(validSchedule(record(),'House'),true);
});
