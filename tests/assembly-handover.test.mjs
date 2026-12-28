// Rehearses the January 13, 2027 handover with the clock set after noon Central.
// ILGA identifiers below (GA 19, session 117) are fixtures, not predictions.
import test from 'node:test';
import assert from 'node:assert/strict';
const realNow=Date.now;
Date.now=()=>Date.parse('2027-01-14T15:00:00Z');
const {currentAssembly}=await import('../web/classic/assembly-lifecycle.mjs');
const {currentCookie}=await import('../web/classic/archive-source.mjs');
const {savedSponsor}=await import('../web/classic/sponsor-index.mjs');
const {savedSponsorRange}=await import('../web/classic/sponsor-batches.mjs');
const {createReader}=await import('../reader.mjs');
const {serveClassic}=await import('../web/classic/serve.mjs');
const {snapshotKey}=await import('../web/classic/snapshot-key.mjs');

const ga=(published)=>`<select>${published?'<option value="19|105">105th General Assembly (2027-2028)</option>':''}<option value="18|104">104th General Assembly (2025-2026)</option></select>`;
const legislation='<main><h2>Senate Bills - 105th General Assembly</h2><a href="/Legislation/RegularSession/HB?num1=0001&amp;num2=0100&amp;DocTypeID=HB&amp;GaId=19&amp;SessionId=117">0001-0100</a></main>';
function call(path,reader,loadPage){
  return new Promise(resolve=>{
    const res={writeHead(s,h){this.status=s;this.headers=h;},end(b){resolve({status:this.status,headers:this.headers,body:b?.toString()});}};
    serveClassic({method:'GET'},res,new URL(path,'http://local'),reader,loadPage);
  });
}

test('the clock is past the handover', () => assert.equal(currentAssembly(),105));

test('saved 104th sponsors and catalog never describe a 105th bill', async () => {
  // Once the 105th's own bills are saved, HB1 is the 105th's HB1 and nothing else.
  const {default:sponsors105}=await import('../web/classic/sponsor-index-data-105.mjs');
  const {default:catalog105}=await import('../web/classic/bill-index-data-105.mjs');
  for(const number of ['HB0001','SB0001']){
    const record=sponsors105.records[number],found=savedSponsor(number);
    if(!record)assert.equal(found,null);
    else assert.equal(found.retrievedAt,sponsors105.strings[record[6]]);
  }
  const range=savedSponsorRange('HB:1:100'),saved=catalog105.ranges.find(r=>r.type==='HB'&&r.first===1);
  assert.deepEqual(range.map(b=>b.number),(saved?.bills||[]).map(([n])=>'HB'+String(n).padStart(4,'0')));
  for(const bill of range)assert.equal(new URL(bill.url).searchParams.get('GAID'),catalog105.gaId);
});

test('profile, committee and Public Act lists are keyed to the new assembly; statutes are not', () => {
  assert.equal(snapshotKey(new URLSearchParams('view=committees&chamber=House')),'105-committees-House');
  assert.equal(snapshotKey(new URLSearchParams('view=profile&chamber=House&id=3347')),'105-profile-House-3347');
  assert.equal(snapshotKey(new URLSearchParams('view=statutes')),'statutes-Chapters');
});

test('before ILGA publishes the 105th, current records wait instead of reading the 104th', async () => {
  let ranges=0;
  const result=await call('/classic/api/range?type=HB&number=1',{range:async()=>{ranges++;}},async url=>({html:ga(false),officialUrl:url,retrievedAt:new Date().toISOString()}));
  assert.equal(result.status,503);
  assert.equal(result.headers['access-control-allow-origin'],'*');
  assert.equal(ranges,0);
  assert.equal(currentCookie(),null,'no 104th cookie is sent for current pages');
});

test('before ILGA publishes the 105th, its reports wait and the 104th keeps its own', async () => {
  const asked=[],row='<tr><td><a href="/legislation/BillStatus?DocNum=1&GAID=18&DocTypeID=HB&SessionID=114">HB0001</a></td><td></td><td>A</td><td></td><td>T</td><td>1/12/2027</td><td>House</td><td>Session Sine Die</td></tr>';
  const loadPage=async(url,fresh,assembly)=>{asked.push([url,assembly]);return {html:/Preview/.test(url)?'<main><h2>X - 105th General Assembly</h2><table>'+row+'</table><p>Report generated from ILGA.gov on 1/14/2027 9:00 AM</p></main>':ga(false),officialUrl:url,retrievedAt:new Date().toISOString()};};
  assert.equal((await call('/classic/api/report?report=cr-6&year=1',{},loadPage)).status,503);
  const kept=await call('/classic/api/report?ga=104&report=cr-6&year=2',{},loadPage);
  assert.equal(kept.status,200);assert.equal(JSON.parse(kept.body).ga,104);
  assert.match(asked.at(-1)[0],/[?&]ga=18&/);
});

test('once published, bill ranges use the identifiers ILGA reports for the 105th', async () => {
  await new Promise(r=>setTimeout(r,10)); // let the unpublished answer's short cache lapse
  Date.now=()=>Date.parse('2027-01-14T15:05:00Z');
  const seen=[];
  const loadPage=async(url,fresh,assembly)=>{seen.push([new URL(url).pathname,assembly]);return {html:new URL(url).pathname==='/ga'?ga(true):legislation,officialUrl:url,retrievedAt:new Date().toISOString()};};
  let rangeUrl;
  const reader={range:async url=>{rangeUrl=new URL(url);return {bills:[],retrievedAt:new Date().toISOString()};}};
  const result=await call('/classic/api/range?type=HB&number=1',reader,loadPage);
  assert.equal(result.status,200);
  assert.equal(rangeUrl.searchParams.get('GaId'),'19');
  assert.equal(rangeUrl.searchParams.get('SessionId'),'117');
  assert.deepEqual(seen.find(([p])=>p==='/Legislation'),['/Legislation',105]);
  assert.match(currentCookie(),/ILGA\.Web\.GAId=19; ILGA\.Web\.GANum=105/);
});

test('a Public Acts page that lists only the 104th gives an empty 105th list, not an error', async () => {
  const reader=createReader(async url=>({html:'<table><tr><td><a href="/Legislation/PublicActs/View/104-1200">104-1200</a></td><td>HB 1</td></tr></table>',officialUrl:url,retrievedAt:new Date().toISOString()}));
  const acts=await reader.publicActs();
  assert.deepEqual(acts.ranges,[]);
});

test.after(()=>{Date.now=realNow;});

import {inSession, savedBillsAssembly} from '../web/classic/assembly-lifecycle.mjs';
test('the quick new-bill check is hourly now and every 15 minutes in session, past the handover', () => {
  assert.equal(inSession(new Date('2026-12-21T03:00:00Z')), false);
  assert.equal(inSession(new Date('2027-01-13T17:59:00Z')), false);
  assert.equal(inSession(new Date('2027-01-13T18:00:00Z')), true);
  assert.equal(inSession(new Date('2027-05-31T23:00:00Z')), true);
  assert.equal(inSession(new Date('2027-07-15T12:00:00Z')), false);
  assert.equal(inSession(new Date('2027-10-20T12:00:00Z')), true);
  assert.equal(savedBillsAssembly(new Date('2026-12-21T03:00:00Z')), true);
  assert.equal(savedBillsAssembly(new Date('2027-01-14T00:00:00Z')), true, 'the 105th is saved from the handover');
});
