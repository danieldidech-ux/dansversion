import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {classicAssets} from '../web/classic/asset-list.mjs';
import {periodHeading,scheduleIsFromEarlierDay} from '../web/classic/schedule-data.mjs';
import {serveClassic} from '../web/classic/serve.mjs';

test('every browser module reachable from bootstrap is published by both servers', () => {
  const seen=new Set(),queue=['bootstrap.mjs'];
  while(queue.length){
    const file=queue.pop();if(seen.has(file))continue;seen.add(file);
    if(file==='reader-panels.mjs')continue;
    const source=readFileSync(new URL('../web/classic/'+file,import.meta.url),'utf8');
    for(const m of source.matchAll(/(?:from\s*|import\()\s*['"]\.\/([\w-]+\.mjs)['"]/g))queue.push(m[1]);
  }
  for(const file of seen)if(!['api-url.mjs','reader-panels.mjs'].includes(file))assert.ok(classicAssets.includes(file),file+' is imported but not published');
});

test('a schedule read on an earlier Central day is not labeled Today', () => {
  const read='2026-12-12T15:00:00Z', later=Date.parse('2026-12-15T18:00:00Z');
  assert.equal(periodHeading('Today',read,Date.parse('2026-12-12T20:00:00Z')),'Today');
  assert.match(periodHeading('Today',read,later),/Sat, Dec 12 \(day of last check\)/);
  assert.match(periodHeading('Week',read,later),/^Week of last check/);
  assert.equal(scheduleIsFromEarlierDay(read,later),true);
  // 11:30 p.m. Central on Dec 14 is still Dec 14 in Springfield although it is Dec 15 UTC.
  assert.equal(scheduleIsFromEarlierDay('2026-12-15T05:30:00Z',Date.parse('2026-12-14T23:50:00-06:00')),false);
});

function call(path,reader={},loadPage=async()=>{throw Error('offline')}){
  return new Promise(resolve=>{
    const res={status:0,headers:{},writeHead(s,h){this.status=s;this.headers=h;},end(b){resolve({status:this.status,headers:this.headers,body:b?.toString()});}};
    serveClassic({method:'GET'},res,new URL(path,'http://local'),reader,loadPage);
  });
}

test('API errors stay readable cross-origin', async () => {
  const bad=await call('/classic/api/range?type=XX&number=1');
  assert.equal(bad.status,400);
  assert.equal(bad.headers['access-control-allow-origin'],'*');
  const upstream=await call('/classic/api/constitution');
  assert.equal(upstream.status,502);
  assert.equal(upstream.headers['access-control-allow-origin'],'*');
});

test('a catalogued bill is read without first fetching its range index', async () => {
  let ranges=0;
  const reader={range:async()=>{ranges++;throw Error('ILGA asleep');},
    summary:async url=>({summary:{primarySponsor:'Bob Morgan'},officialUrl:url,retrievedAt:new Date().toISOString(),stale:false,complete:true})};
  const result=await call('/classic/api/sponsors?type=HB&number=5840',reader);
  assert.equal(result.status,200);
  assert.equal(JSON.parse(result.body).summary.primarySponsor,'Bob Morgan');
  assert.equal(ranges,0);
});

test('the local feed serves the schedule loader and the API address module', async () => {
  for(const file of ['schedule-data.mjs','api-url.mjs','reader-panels.mjs','bootstrap.mjs']){
    const result=await call('/classic/'+file);
    assert.equal(result.status,200,file);
  }
});
