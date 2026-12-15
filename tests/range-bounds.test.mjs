import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createReader} from '../reader.mjs';
test('unfinished ranges use the current bounds advertised by ILGA and retain new bills',async()=>{
 const requests=[];
 const reader=createReader(async url=>{
  requests.push(url);
  const end=new URL(url).searchParams.get('num2');
  return {officialUrl:url,retrievedAt:'2026-12-15T04:00:00Z',html:end==='5848'
   ? '<a href="/Legislation/BillStatus?DocNum=5842&GAID=18&DocTypeID=HB&LegId=169267&SessionID=114">HB5842</a>'
   : '<select><option value="1|100">First range</option><option value="5801|5848">Latest range</option></select><a href="/Legislation/BillStatus?DocNum=1&GAID=18&DocTypeID=HB&LegId=1&SessionID=114">HB0001</a>'};
 });
 const result=await reader.range('https://www.ilga.gov/Legislation/RegularSession/HB?GaId=18&SessionId=114&num1=5801&num2=5900');
 assert.deepEqual(result.bills.map(b=>b.number),['HB5842']);
 assert.equal(requests.length,2);
 assert.equal(new URL(requests[1]).searchParams.get('num2'),'5848');
});
