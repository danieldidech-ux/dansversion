import test from 'node:test';
import assert from 'node:assert/strict';
import {serveClassic} from '../web/classic/serve.mjs';
const url=(chamber,id)=>'https://www.ilga.gov/'+chamber+'/Members/Details/'+id;
const person=(name,id)=>({name,district:1,party:'D',url:url('House',id)});
const call=(path,reader)=>new Promise(resolve=>{
  const res={writeHead(s){this.status=s;},end(b){resolve({status:this.status,body:b?.toString()});}};
  serveClassic({method:'GET'},res,new URL(path,'http://local'),reader,async()=>{throw Error('unused');});
});
test('service history opens for a former member, and for no one ILGA does not list',async()=>{
  const reader={members:async()=>({members:[person('Current',1)],former:[person('Former',2)]}),service:async u=>({periods:['January 2013 - December 2025'],officialUrl:u})};
  const found=await call('/classic/api/service?chamber=House&id=2',reader);
  assert.equal(found.status,200);assert.deepEqual(JSON.parse(found.body).periods,['January 2013 - December 2025']);
  assert.equal((await call('/classic/api/service?chamber=House&id=3',reader)).status,404);
});
test('the saved roster lists former members apart from the members serving now',async()=>{
  const {savedRoster,rememberRoster}=await import('../web/classic/member-roster.mjs');
  for(const [chamber,seats] of [['House',118],['Senate',59]]){
    const {members,former}=savedRoster(chamber);
    assert.ok(members.length<=seats);assert.ok(former.length>0);
    assert.ok(former.every(m=>!members.some(now=>now.url===m.url)));
  }
  // A feed deployed before this list existed must not erase it; a later answer replaces it.
  const old=savedRoster('House'),later=Date.parse(old.retrievedAt);
  assert.deepEqual(rememberRoster('House',{members:old.members,retrievedAt:new Date(later+1000).toISOString()}).former,old.former);
  assert.deepEqual(rememberRoster('House',{members:old.members,former:[],retrievedAt:new Date(later+2000).toISOString()}).former,[]);
});
test('an assembly that has just begun starts with no former members',async()=>{
  const real=Date.now;Date.now=()=>Date.parse('2027-01-14T15:00:00Z');
  try{const {savedRoster}=await import('../web/classic/member-roster.mjs?new-assembly');assert.deepEqual(savedRoster('House').former,[]);}finally{Date.now=real;}
});
