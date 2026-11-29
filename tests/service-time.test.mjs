import {test} from 'node:test';
import assert from 'node:assert/strict';
import {serviceMonths,tenureValue} from '../web/classic/service-time.mjs';
// ILGA /House/Members/Details/3450 and staterepgrasse.com/about-1-1
// both confirm Nicolle Grasse began serving June 5, 2024.
test('Grasse ordinal date retains June instead of falling back to a year-only estimate',()=>{
 assert.equal(serviceMonths(['June 5th 2024 - Present'],new Date('2026-11-29T12:00:00Z')),29);
 assert.equal(tenureValue(['June 5th 2024 - Present']).approximate,false);
 assert.equal(tenureValue(['June 5, 2024 - Present']).approximate,false);
});
test('month, precise-date and year-only ranges keep their precision and merge overlaps',()=>{
 const now=new Date('2026-11-29T12:00:00Z');
 assert.equal(serviceMonths(['June 2024 - Present'],now),29);
 assert.equal(serviceMonths(['January 1st, 2020 - March 2nd, 2021','February 3rd 2021 - June 4th 2022'],now),29);
 assert.equal(tenureValue(['2024 - Present']).approximate,true);
 assert.equal(tenureValue(['January 2020 - 2021']).approximate,true);
 assert.equal(tenureValue(['January 2020 - June 2021']).approximate,false);
 assert.equal(serviceMonths(['January 2011 - January 2015','January 2023 - Present'],now),94);
});
