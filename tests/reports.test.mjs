import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseReportPage,parseStandingReport,sliceColumns} from '../web/classic/report-parse.mjs';
import {mendTitles} from '../web/classic/report-titles.mjs';
import {partition,packReport,readIndex,readPart} from '../web/classic/report-store.mjs';
import {createReportSource,liveReportUrl} from '../web/classic/report-source.mjs';
import {allReports,archivedReports,reportById,reportGroups,savedInquiries,assemblyYears} from '../web/classic/reports-data.mjs';
import {memberFinder} from '../web/classic/member-finder.mjs';
import {classicAssets} from '../web/classic/asset-list.mjs';

const fixture=name=>readFileSync(new URL('./fixtures/'+name,import.meta.url),'utf8');
const current={number:104,id:18};
const page=(rows,heading='104th')=>'<main><h2 class="h5">X - <span>'+heading+' General Assembly (2025-2026)</span></h2><table>'+rows+'</table><div class="row p-3"><div class="col-sm fw-bold">Report generated from ILGA.gov on 12/28/2026 3:24 PM</div></div></main>';
const billRow=(n,ga=18)=>'<tr><td><a href="/legislation/BillStatus?DocNum='+n+'&GAID='+ga+'&DocTypeID=HB&LegID=1&SessionID=114">HB'+String(n).padStart(4,'0')+'</a></td><td></td><td><a href="/house/members/details/3352">Pat Doe</a></td><td></td></td><td>TITLE '+n+'</td><td>12/16/2026</td><td>House</td><td>Sent to the Governor</td></tr>';

test('every report ILGA lists has a page here, and none of them is an outside link',()=>{
 assert.equal(allReports().length,123);
 assert.equal(new Set(allReports().map(r=>r.id)).size,123);
 assert.equal(allReports().filter(r=>r.file).length,55);
 for(const id of savedInquiries)assert.ok(reportById(id)?.inquiry);
 assert.equal(archivedReports.length,7);
 for(const group of reportGroups)for(const [,items] of group.sections)for(const item of items)assert.ok(item.id&&item.label&&item.title);
 const home=readFileSync(new URL('../web/classic/index.html',import.meta.url),'utf8');
 assert.match(home,/<a href="\?view=reports">Legislative Reports<\/a>/);
 assert.doesNotMatch(home,/href="https:\/\/www\.ilga\.gov\/Reports/i);
 for(const f of ['reports.mjs','reports-data.mjs'])assert.ok(classicAssets.includes(f));
});

test('an on-request report becomes bills with both sponsors, dates and totals',()=>{
 const report=parseReportPage(fixture('report-pending-governor.html'),{id:'cr-8'});
 assert.equal(report.ga,104);assert.deepEqual(report.gaIds,['18']);assert.equal(report.session,'114');
 assert.equal(report.totals,'Totals: 14 - (House Bills: 13) (Senate Bills: 1) (Other Bills: 0)');
 const rows=report.blocks.flatMap(b=>b.rows);assert.equal(rows.length,14);
 assert.deepEqual(rows[0],['HB0226','b',['Jennifer Gong-Gershowitz','H','3352'],['Michael E. Hastings','S','3293'],'BUSINESS-TECH','12/16/2026','House','Sent to the Governor']);
});

test('an empty report is empty, and an unknown page is an error rather than empty',()=>{
 assert.equal(parseReportPage(page('<tr><td>No bills returned.</td></tr>'),{id:'cr-3'}).empty,true);
 assert.throws(()=>parseReportPage(page('<tr><td>Something else</td></tr>'),{id:'cr-3'}));
 assert.throws(()=>parseReportPage('<main>Service unavailable</main>'));
});

test('report addresses take only dates and years of the assembly asked for',()=>{
 const url=(id,q)=>liveReportUrl(reportById(id),new URLSearchParams(q),current);
 assert.equal(url('cr-8','year=2'),'https://www.ilga.gov/Reports/Preview?t=cr&k=8&ga=18&y=2&h=Bills+Pending+Governor+Action');
 assert.match(url('dir-3','date=2026-02-06'),/&d=02%2F06%2F2026&/);
 for(const [id,q] of [['cr-8','year=3'],['cr-8',''],['dir-3','date=2024-02-06'],['dir-3','date=2026-02-30'],['dir-3','date=2026-02-06%26x'],['dir-28','date=2026-02-06'],['dir-28','date=2026-02-06&end=2026-02-01']])assert.equal(url(id,q),null,id+' '+q);
 assert.equal(liveReportUrl(null,new URLSearchParams(),current),null);
 assert.deepEqual(assemblyYears(105),[2027,2028]);
});

test('columns are cut only between words',()=>{
 const line='01872h        Pat Doe                      DCFS-YOUTH IN CARE-MENTAL HLTH           06/02/2025         S';
 const {cells,split}=sliceColumns(line,[0,14,43,73,98]);
 assert.deepEqual([cells[2],cells[3],split],['DCFS-YOUTH IN CARE-MENTAL HLTH','06/02/2025',0]);
});

test('standing reports read cleanly in both the current and the older layout',()=>{
 const opposite=parseStandingReport(fixture('report-opposite.txt'),'Bills In Opposite Chamber-with Description.pdf');
 assert.equal(opposite.ga,104);assert.ok(!opposite.layout&&!opposite.problems);
 assert.deepEqual(opposite.blocks[0].rows[0],['HB0035 h','Bob Morgan','AI USE IN HEALTH INSURANCE ACT','06/02/2025','S','Rule 3-9(a) / Re-referred to Assignments']);
 const status=parseStandingReport(fixture('report-93-status.txt'),'Status of Bills-Cumulative.pdf');
 assert.equal(status.ga,93);assert.equal(status.issued,'01/24/2007 08:32 AM');assert.ok(!status.layout&&!status.problems);
 const rows=status.blocks.flatMap(b=>b.rows||[]);
 assert.deepEqual(rows[0],['HB0001','John A. Fritchey','ELEC CD-STRAIGHT PARTY VOTE','01/11/2005','H','Session Sine Die']);
 // The first special session's SJR 1 is not the regular session's.
 assert.ok(rows.some(r=>r[0]==='SJR0001 · 1st Special Session'&&r[1]==='Don Harmon'));
 const sponsor=parseStandingReport(fixture('report-103-sponsor.txt'),'Sponsor Bill Listing By Name-House.pdf');
 assert.equal(sponsor.ga,103);assert.ok(!sponsor.layout&&!sponsor.problems);
 assert.deepEqual(sponsor.blocks[0],{k:'head',text:'Carol Ammons'});
 assert.deepEqual(sponsor.blocks[1].rows[0],['HB0003','REPRODUCTIVE HEALTH','Co-Sponsor','H','Session Sine Die','01/07/2025']);
 assert.throws(()=>parseStandingReport('<html>Not found</html>','Public Acts by Number.pdf'));
});

test('a synopsis that runs onto the next page stays one bill',()=>{
 const report=parseStandingReport(fixture('report-by-sponsor.txt'),'Bills by Sponsor-House-R.pdf');
 assert.ok(!report.layout&&!report.problems);
 assert.deepEqual(report.blocks[0],{k:'head',text:'Jason R. Bunting'});
 const bill=report.blocks.filter(b=>b.n==='HB3205');assert.equal(bill.length,1);
 assert.deepEqual(bill[0].s,['Rep. Jason R. Bunting']);
 assert.equal(bill[0].b.filter(x=>x[0]==='p').length,1);
 assert.match(bill[0].b.find(x=>x[0]==='p')[1],/^Amends the Illinois Vehicle Code\..*suspended for 2 years\.$/);
 assert.deepEqual(bill[0].b.find(x=>x[0]==='a'),['a','Feb 06 25','H','Filed with the Clerk by Rep. Jason R. Bunting']);
});

test('titles cut short in one closing report are completed from another',()=>{
 const table=(head,...rows)=>({blocks:[{k:'table',head,rows}]});
 const reports={
  'status-of-bills-cumulative':table(['Bill','Sponsor','Description'],['HB0003 h','Pat Doe','VITAL RECORDS-CERTIFICATES'],['HB0001','Pat Doe','ELECTION CODE']),
  'committee-status-report-house':table(['Sponsor','Bill','Description'],['Doe','HB0003','VITAL RECORDS-CERTIFICATE'],['Doe','HB0001','$DHS-EXPENSES']),
  'sponsor-bill-listing-by-name-house':table(['Bill','Short Title'],['HB0003','VITAL RECORDS-CERTIFICA TES'])
 };
 assert.equal(mendTitles(reports),1);
 assert.equal(reports['committee-status-report-house'].blocks[0].rows[0][2],'VITAL RECORDS-CERTIFICATES');
 assert.equal(reports['sponsor-bill-listing-by-name-house'].blocks[0].rows[0][1],'VITAL RECORDS-CERTIFICATES');
 // Not the regular session's House Bill 1, so it must not open that bill.
 assert.equal(reports['committee-status-report-house'].blocks[0].rows[1][1],'HB0001 · Special Session');
});

test('a saved report gives back exactly what went in, one part at a time',()=>{
 const rows=Array.from({length:3000},(_,i)=>['HB'+String(i+1).padStart(4,'0'),'Pat Doe','A TITLE '+i,'01/11/2026','H','Session Sine Die '+'x'.repeat(40)]);
 const blocks=[{k:'table',head:['Bill','Sponsor','Description','Date','Chamber','Last Action'],rows}],parts=partition(blocks);
 assert.ok(parts.length>5);
 const file=packReport({ga:104,id:'x'},parts),index=readIndex(file);
 assert.deepEqual(index.parts.flatMap((p,i)=>readPart(file,i).flatMap(b=>b.rows)),rows);
 assert.equal(index.parts.reduce((n,p)=>n+p.n,0),3000);
 assert.equal(readPart(file,parts.length),null);
});

test('the feed serves each assembly its own reports and never mixes them',async()=>{
 const file=packReport({ga:104,id:'public-acts',issued:'x',subtitle:[],empty:false},[{l:'',n:1,blocks:[{k:'table',head:null,rows:[['a']]}]}]);
 const name='files/'+'a'.repeat(24)+'.bin',manifest={version:1,updatedAt:'2026-12-28T00:00:00Z',reports:{'104/public-acts':{file:name,issued:'x',empty:false,source:'https://www.ilga.gov/x'},'103/status-of-bills-cumulative':{file:'files/'+'b'.repeat(24)+'.bin'}},assemblies:{103:{id:17,session:'112'}}};
 const source=createReportSource({read:async n=>{if(n==='manifest.json')return Buffer.from(JSON.stringify(manifest));if(n===name)return file;throw Error('missing');}});
 const ask=(ga,q,html)=>source.report(ga,new URLSearchParams(q),async url=>({html,officialUrl:url,retrievedAt:'2026-12-28T00:00:00Z'}));
 assert.deepEqual((await ask(104,'report=public-acts')).blocks[0].rows,[['a']]);
 assert.deepEqual(await ask(105,'report=public-acts'),{missing:true});
 assert.equal(await ask(104,'report=nothing'),null);assert.equal(await ask(92,'report=status-of-bills-cumulative'),null);assert.equal(await ask(103,'report=cr-8&year=1'),null);
 assert.equal((await ask(104,'report=cr-6&year=1',page(billRow(1)))).blocks[0].rows.length,1);
 await assert.rejects(ask(104,'report=cr-6&year=1',page(billRow(1,19))),/mismatch/);
 assert.deepEqual(Object.keys((await source.list(104)).reports),['public-acts']);
});

test('the list of bills in the opposite chamber names both sponsors',async()=>{
 const pack=(id,head,rows)=>packReport({ga:104,id,issued:'x',subtitle:[],empty:false},partition([{k:'table',head,rows}]));
 const files={'files/aaaaaaaaaaaaaaaaaaaaaaaa.bin':pack('bills-in-opposite-chamber-with-description',['Bill','Sponsor','Description'],[['HB0001 h','Pat Doe','ONE'],['HB0002','Pat Doe','TWO'],['SB0003','Lee Roe','THREE'],['HB0004','Pat Doe','FOUR']]),
  'files/bbbbbbbbbbbbbbbbbbbbbbbb.bin':pack('house-bills-in-senate',['Bill','Sponsors','Description','Last Action'],[['HB0001 h','Pat Doe\nLee Roe','ONE\nLONG','A'],['HB0002','Pat Doe','TWO\nLONG','A']]),
  'files/cccccccccccccccccccccccc.bin':pack('senate-bills-in-house',['Bill','Sponsors','Description','Last Action'],[['SB0003','Lee Roe\nPat Doe','THREE\nLONG','A']])};
 const [list,house,senate]=Object.keys(files),entry=file=>({file,issued:'x',source:'https://www.ilga.gov/x'});
 const ask=async(reports,read=files)=>(await createReportSource({read:async n=>{if(n==='manifest.json')return Buffer.from(JSON.stringify({version:1,updatedAt:'2026-12-28T00:00:00Z',assemblies:{},reports}));if(read[n])return read[n];throw Error('missing');}}).report(104,new URLSearchParams('report=bills-in-opposite-chamber-with-description'))).blocks.find(b=>b.head);
 const main={'104/bills-in-opposite-chamber-with-description':entry(list)};
 const both=await ask({...main,'104/house-bills-in-senate':entry(house),'104/senate-bills-in-house':entry(senate)});
 assert.deepEqual(both.head,['Bill','Sponsors','Description']);
 // A bill the longer lists leave out keeps its one sponsor, with nothing claimed about the other.
 assert.deepEqual(both.rows.map(r=>r[1]),['Pat Doe\nLee Roe','Pat Doe\nNo Senate sponsor','Lee Roe\nPat Doe','Pat Doe']);
 assert.deepEqual((await ask(main)).head,['Bill','Sponsor','Description']);
 assert.deepEqual((await ask({...main,'104/house-bills-in-senate':entry(house)},{[list]:files[list]})).rows[0],['HB0001 h','Pat Doe','ONE']);
});

test('synopses of bills in the opposite chamber are one list, and each bill is asked for alone',async()=>{
 const syn=n=>({k:'syn',n,s:['Sen. A'],b:[['p','Text of '+n+' '+'x'.repeat(9000)]]});
 const files={'files/aaaaaaaaaaaaaaaaaaaaaaaa.bin':packReport({ga:104,id:'x',issued:'x',empty:false},partition(['SB0040','SB0142','SB0250'].map(syn))),
  'files/cccccccccccccccccccccccc.bin':packReport({ga:104,id:'y'},partition([{k:'table',head:['Bill','Sponsors','Description','Last Action'],rows:[['SB0040','Lee Roe\nPat Doe','ONE\nLONG','A'],['SB0142','Lee Roe','TWO\nLONG','A']]}])),
  'files/dddddddddddddddddddddddd.bin':packReport({ga:104,id:'z'},partition([{...syn('SB0142'),s:['Sen. A. Smith']},{...syn('SB0250'),s:['Sen. B']}]))};
 const [long,list,whole]=Object.keys(files),id='bills-in-opposite-chamber-with-synopsis-senate',source=createReportSource({read:async n=>n==='manifest.json'?Buffer.from(JSON.stringify({version:1,updatedAt:'2026-12-28T00:00:00Z',reports:{['104/'+id]:{file:long,source:'https://www.ilga.gov/x'},'104/senate-bills-in-house':{file:list},'104/bill-synopsis-all-introduced-bills-with-last-action-cumulative':{file:whole}}})):files[n]});
 const ask=q=>source.report(104,new URLSearchParams('report='+id+q));
 // An old link to one section still opens the whole list.
 for(const q of ['','&part=2']){const all=await ask(q);assert.deepEqual(all.parts,[]);assert.deepEqual(all.blocks,[{k:'open',rows:[['SB0040','ONE','Lee Roe\nPat Doe'],['SB0142','TWO','Lee Roe\nNo House sponsor'],['SB0250','','']]}]);}
 assert.deepEqual((await ask('&bill=SB0142')).blocks.map(b=>b.n),['SB0142']);
 // ILGA cuts long lines of sponsors in this file. A different line is left as ILGA has it.
 assert.deepEqual((await ask('&bill=SB0142')).blocks[0].s,['Sen. A. Smith']);assert.deepEqual((await ask('&bill=SB0250')).blocks[0].s,['Sen. A']);assert.deepEqual((await ask('&bill=SB0040')).blocks[0].s,['Sen. A']);
 assert.deepEqual(await ask('&bill=SB9999'),{missing:true});assert.equal(await ask('&bill=%3Cb%3E'),null);
});

test('a sponsor who has left the chamber still has a page, and a later seat is not mistaken for it',()=>{
 const find=memberFinder([['Paul Jacobs','Senate','3463'],['Dr. Paul Jacobs','House','3394'],['Martin J. Moylan','House','3300'],['Maurice A. West, II','House','1'],['Ann Lee','House','2'],['Ann Q. Lee','House','3']]);
 assert.equal(find('Dr. Paul Jacobs','House').id,'3394');assert.equal(find('Paul Jacobs','Senate').id,'3463');assert.equal(find('Paul Jacobs','House').id,'3394');
 assert.equal(find('Moylan, Martin').id,'3300');assert.equal(find('Maurice West').id,'1');assert.equal(find('Ann Lee').id,'2');assert.equal(find('Ann X. Lee'),null);
 assert.equal(find('Moylan'),null);assert.equal(find('Martin J. Moylan','Senate'),null);
});
