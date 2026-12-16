import {test} from 'node:test';
import assert from 'node:assert/strict';
import {savedRange,rememberRange} from '../web/classic/bill-range-cache.mjs';
import catalog from '../web/classic/bill-index-data.mjs';
test('every published range has a verified snapshot and bill URLs round-trip',()=>{
 // The daily refresh adds ranges as bills are filed.
 assert.ok(catalog.ranges.length>=143);
 for(const range of catalog.ranges){const saved=savedRange(range.type,range.first,range.last);assert.ok(saved,range.type+':'+range.first);assert.equal(saved.bills.length,range.bills.length);for(const b of saved.bills){const u=new URL(b.url);assert.equal(u.searchParams.get('DocTypeID'),range.type);assert.equal(Number(u.searchParams.get('DocNum')),Number(b.number.slice(range.type.length)));}}
 assert.equal(savedRange('HB',101,200).bills.length,100);
 assert.equal(savedRange('SB',301,400).bills.length,100);
});
test('confirmed updates replace a saved range without mutating other callers',()=>{
 const data=savedRange('HB',101,200);const title=data.bills[0].title;
 data.retrievedAt=new Date(Date.now()+1000).toISOString();data.bills[0].title='Updated title';rememberRange('HB',101,200,data);
 const next=savedRange('HB',101,200);assert.equal(next.bills[0].title,'Updated title');next.bills.pop();assert.equal(savedRange('HB',101,200).bills.length,100);
 rememberRange('HB',101,200,{...data,bills:[{number:'HB0101',title,url:'https://evil.example/Legislation/BillStatus?DocTypeID=HB&DocNum=101'}]});
 assert.equal(savedRange('HB',101,200).bills.length,100);
});
