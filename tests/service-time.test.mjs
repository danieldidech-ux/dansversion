import {test} from 'node:test';
import assert from 'node:assert/strict';
import {serviceMonths,tenureValue,memberTenure} from '../web/classic/service-time.mjs';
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

test('Senate seniority excludes House years except as a separate tiebreaker',()=>{
 const sara=memberTenure(['1995 - 2020 (House); 2020 - Present (Senate)'],'Senate');
 assert.equal(sara.months,tenureValue(['2020 - Present']).months);
 assert.equal(sara.houseMonths,300);
 assert.ok(memberTenure(['2003 - Present'],'Senate').months>sara.months);
 const sameSenate=memberTenure(['2020 - Present'],'Senate');
 assert.equal(sara.months,sameSenate.months);
 assert.equal(sameSenate.houseMonths,0);
 assert.equal(memberTenure(['2015 - 2021 (House), 2021 -Present (Senate)'],'Senate').houseMonths,72);
 assert.equal(memberTenure(['2006 - 2014 (House) 2016 - Present (Senate)'],'Senate').houseMonths,96);
 assert.equal(memberTenure(['2009-2011, 2019-2024 House; 2024-Present (Senate)'],'Senate').houseMonths,84);
 assert.equal(memberTenure(['Senate 2025 - Present'],'Senate').months,tenureValue(['2025 - Present']).months);
 assert.equal(memberTenure(['2025-'],'Senate').months,tenureValue(['2025 - Present']).months);
 assert.deepEqual(memberTenure(['January 2011 - January 2015','January 2023 - Present'],'House'),
   {...tenureValue(['January 2011 - January 2015','January 2023 - Present']),houseMonths:0});
});
