import {test} from 'node:test';import assert from 'node:assert/strict';
import {archiveTarget,archiveCookie,archiveFile,parseArchivePage} from '../web/classic/archive-source.mjs';
test('historical requests have isolated identities and explicit cookies',()=>{
 const a=archiveTarget(103,'/House/Members/List'),b=archiveTarget(102,'/House/Members/List');
 assert.notEqual(a.key,b.key);assert.notEqual(archiveFile(a.key),archiveFile(b.key));
 assert.match(archiveCookie(103),/GAId=17; ILGA.Web.GANum=103/);
 assert.match(archiveCookie(77),/GAId=-10; ILGA.Web.GANum=77/);
 for(const [ga,path] of [[104,'/House/Members/List'],[999,'/Legislation'],[103,'https://evil.example/Legislation'],[103,'/SignIn'],[103,'/Legislation/BillStatus?GAID=18']])assert.throws(()=>archiveTarget(ga,path));
});
test('a current-assembly fallback cannot become a historical snapshot',()=>{
 const page={html:'<main><h2>104th General Assembly</h2></main>',officialUrl:'https://www.ilga.gov/Legislation',retrievedAt:new Date().toISOString()};
 assert.throws(()=>parseArchivePage(page,103));
 const correct=parseArchivePage({...page,html:'<main><h2>103rd General Assembly</h2><p>Historical text</p><script>alert(1)</script></main>'},103);
 assert.equal(correct.ga,103);assert.match(correct.markup,/Historical text/);assert.doesNotMatch(correct.markup,/<script/);
});

test('a fallback to the first bill range is rejected',()=>{assert.throws(()=>parseArchivePage({html:'<main><h2>103rd General Assembly</h2><a href="/Legislation/BillStatus?DocNum=1">SB0001</a></main>',officialUrl:'https://www.ilga.gov/Legislation/RegularSession/SB?num1=1902&num2=2001',retrievedAt:new Date().toISOString()},103),/range mismatch/);});
