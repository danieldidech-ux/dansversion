import {test} from 'node:test';
import assert from 'node:assert/strict';
import {billRecord} from '../web/classic/bill-api.mjs';
const bill={url:'https://ilga.gov/Legislation/BillStatus?DocNum=315',number:'SB0315',title:'Test'};
const index='https://ilga.gov/Legislation/BillStatus/FullText?DocNum=315';
const text='https://ilga.gov/Legislation/BillStatus/FullText?DocNum=315&LegDocId=22';
const pages=new Map([[bill.url,`<main><a href="${index}">Full Text</a><script>alert(1)</script></main>`],[index,`<main><a href="${text}">Enrolled</a></main>`],[text,'<main>Native bill text</main>']]);
const reader={summary:async()=>({summary:{subject:'Test'}})};
const load=async url=>{assert.ok(pages.has(url),'Unexpected upstream URL '+url);return {html:pages.get(url),officialUrl:url,retrievedAt:'2026-11-28'};};
test('bill overview and linked document remain data with no scripts',async()=>{
 const overview=await billRecord(bill,new URLSearchParams(),load,reader);assert.equal(overview.summary.subject,'Test');assert.doesNotMatch(overview.markup,/<script/);
 const document=await billRecord(bill,new URLSearchParams({document:text,parent:index}),load,reader);assert.equal(document.markup,'Native bill text');
});
test('unlinked documents, external hosts and invalid parent chains never fetch',async()=>{
 for(const query of [{document:'https://evil.example/Legislation/BillStatus/FullText?DocNum=315'},{document:text},{document:text,parent:'https://evil.example/'},{document:'https://ilga.gov/private',parent:index}]) await assert.rejects(billRecord(bill,new URLSearchParams(query),load,reader));
});
