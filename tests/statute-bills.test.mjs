import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {gunzipSync,gzipSync} from 'node:zlib';
import {packReport} from '../web/classic/report-store.mjs';
import {createReportSource} from '../web/classic/report-source.mjs';
import {classicAssets} from '../web/classic/asset-list.mjs';
import {namesThis,pageAmendments,pageSteps,readCitation,sectionsNamed,synopsisAmendments,synopsisSteps} from '../web/classic/statute-index.mjs';
import {buildStatuteBills} from '../scripts/build-statute-bills.mjs';

const snapshots=new URL('../web/classic/bill-snapshots/',import.meta.url);
const saved=number=>JSON.parse(gunzipSync(readFileSync(new URL('104-'+number+'.json.gz',snapshots))));
// A bill page in ILGA's markup. Each part is the introduced list, then [amendment, deleted, added].
const row=line=>'<div class="row ml-4 mb-1 p-1"><div class="col-sm">'+(/ new$/.test(line)?line+'<span class="pl-2"></span>':'<span class="content"><a href="/legislation/ilcs/fulltext?DocName=X">'+line.split(' from ')[0]+'</a></span><span class="pl-2">'+(line.includes(' from ')?'from '+line.split(' from ')[1]:'')+'</span>')+'</div></div>';
const page=(introduced,amendments=[],last=['3/05/2027','House','Referred to Rules Committee'])=>'<div id="menuTabs"></div><h2 class="h">Last Action</h2><div class="list-group"><span class="list-group-item content"><span class="fw-bold">'+last[0]+' -\n'+last[1]+':</span> '+last[2]+'</span>\n</div>'+
 '<h2>Statutes Amended In Order of Appearance</h2>'+introduced.map(row).join('')+'<h2>Synopsis As Introduced</h2><span>Amends 99 ILCS 1/1.</span>'+
 amendments.map(([name,out,into])=>'<span class="content"><a href="/legislation/billstatus/fulltext?LegDocId=1">'+name+'</a></span>'+(out.length?'<span>Deletes reference to:</span>'+out.map(row).join(''):'')+(into.length?'<span>Adds reference to:</span>'+into.map(row).join(''):'')).join('')+
 '<h2 class="x">Actions</h2><table><tr><td>Amends 5 ILCS 1/1</td></tr></table>';
const now=markup=>[...sectionsNamed(pageSteps(markup)).keys()];

test('a citation is read whatever follows it',()=>{
 const is=(line,act,section,kind='',was=[])=>{const c=readCitation(line);assert.deepEqual([c.act,c.section,c.kind,c.was],[act,section,kind,was],line);};
 is('5 ILCS 120/2 from Ch. 102, par. 42','5-120','2');is('210 ILCS 125/3.25 new','210-125','3.25','new');is('20 ILCS 3310/75 rep.','20-3310','75','rep');
 is('105 ILCS 5/27-605 was 105 ILCS 5/27-22','105-5','27-605','',['105 ILCS 5/27-22']);is('(50 ILCS 105/2) (from Ch. 102, par. 2)','50-105','2');
 is('5 ILCS100/5-45.65 new','5-100','5-45.65','new');is('65 ILCS 5/ Art. 11 Div. 15.5 heading new','65-5','Art. 11 Div. 15.5 heading','new');is('5 ILCS 845/Act rep.','5-845','Act','rep');
 is('(65 ILCS 5/9-2-48(1))','65-5','9-2-48(1)');is('815 ILCS 505/2MMMM','815-505','2MMMM');
 assert.equal(readCitation('New Act'),null);
 // The page prints the same citation in the same words.
 assert.equal(readCitation('(35 ILCS 200/Art. 10 Div. 22 heading)').section,readCitation('35 ILCS 200/Art. 10 Div. 22 heading new').section);
});

test('adopted amendments add sections to a bill and take them out, in order',()=>{
 const one=page(['5 ILCS 120/2 from Ch. 102, par. 42','5 ILCS 120/9 new'],[['House Committee Amendment No. 1',['5 ILCS 120/2'],['5 ILCS 140/7']],['Senate Floor Amendment No. 2',['5 ILCS 140/7'],['5 ILCS 120/2']]]);
 assert.deepEqual(now(one),['5 ILCS 120/9','5 ILCS 120/2']);
 assert.deepEqual(pageAmendments(one),['House Committee Amendment No. 1','Senate Floor Amendment No. 2']);
 // A real one, now law: its amendment replaced a pool bill with an energy bill.
 const cold=sectionsNamed(pageSteps(saved('SB0025').markup));assert.ok(!cold.has('210 ILCS 125/3')&&cold.has('5 ILCS 120/2')&&cold.get('20 ILCS 3310/75').kind==='rep');
});

test('a synopsis gives the same sections, and only adopted amendments count as amendments',()=>{
 const lines=[['c','5 ILCS 120/2 from Ch. 102, par. 42'],['p','Amends 5 ILCS 120/3.'],['h','Fiscal Note, House Floor Amendment No. 1 (State Board)'],['h','House Floor Amendment No. 3'],['r','Deletes reference to:'],['c','5 ILCS 120/2'],['r','Adds reference to:'],['p','(50 ILCS 105/2) (from Ch. 102, par. 2)'],['a','Jan 02 27','H','Passed']];
 assert.deepEqual([...sectionsNamed(synopsisSteps(lines)).keys()],['50 ILCS 105/2']);assert.deepEqual(synopsisAmendments(lines),['House Floor Amendment No. 3']);
});

test('a bill adding a section is listed only under the section it became',()=>{
 const text='(Source: P.A. 104-458, eff. 6-1-26; 103-1, eff. 1-1-24.)';
 assert.ok(namesThis(['HB0001','',''],text));assert.ok(namesThis(['HB0001','rep',''],text));
 assert.ok(!namesThis(['HB0001','new',''],text));assert.ok(namesThis(['SB0025','new','104-0458'],text));
 assert.ok(!namesThis(['SB0025','new','104-0045'],text));assert.ok(!namesThis(['SB0025','new','104-0001'],text));
});

test('the lists follow the bills: filed, amended, then a new assembly',async()=>{
 const dir=mkdtempSync(tmpdir()+'/statutes-');
 try{
  mkdirSync(dir+'/files');mkdirSync(dir+'/bills');
  const bill=(name,markup,summary,at)=>writeFileSync(dir+'/bills/'+name+'.json.gz',gzipSync(JSON.stringify({markup,retrievedAt:at,summary:{subject:'A BILL',houseSponsor:'Daniel Didech',houseSponsorId:'3347',...summary}})));
  const report=(issued,rows)=>{writeFileSync(dir+'/files/a.bin',packReport({ga:105,id:'x',issued},[{l:'',n:rows.length,blocks:rows}]));writeFileSync(dir+'/manifest.json',JSON.stringify({version:1,reports:{'105/bill-synopsis-all-introduced-bills-with-last-action-cumulative':{file:'files/a.bin',issued}},updatedAt:new Date().toISOString()}));};
  bill('105-HB0001',page(['5 ILCS 120/2']),{},'2027-03-05T12:00:00.000Z');bill('105-SB0002',page(['5 ILCS 120/2'],[],['3/06/2027','Senate','Public Act . . . . . . . . . <a>105-0001</a>']),{},'2027-03-07T12:00:00.000Z');
  bill('105-HB0001-text',page(['5 ILCS 120/3']),{},'2027-03-05T12:00:00.000Z');bill('105-HR0001',page(['5 ILCS 120/3']),{},'2027-03-05T12:00:00.000Z');bill('104-HB0009',page(['5 ILCS 120/2']),{},'2026-03-05T12:00:00.000Z');
  // The synopsis is newer than HB1's saved page and has an amendment the page lacks; for SB2 it is older.
  const synopsis=n=>({k:'syn',n,s:[],b:[['c','5 ILCS 120/2'],['h','House Floor Amendment No. 1'],['r','Deletes reference to:'],['c','5 ILCS 120/2'],['r','Adds reference to:'],['c','5 ILCS 140/7'],['a','Mar 06 27','H','House Floor Amendment No. 1 Adopted']]});
  report('03/06/2027 03:21 AM',[synopsis('HB0001'),synopsis('SB0002')]);
  const said=[],build=GA=>buildStatuteBills(dir,{GA,snapshots:pathToFileURL(dir+'/bills/'),log:s=>said.push(s)});
  await build(105);assert.match(said.at(-1),/^105th: 2 of 2 bills name 2 sections, 1 with a newer amendment/);
  const source=()=>createReportSource({read:async name=>readFileSync(dir+'/'+name)});
  assert.deepEqual(await source().statutes(105,'5-120',null),{ga:105,sections:{2:[['SB0002','','105-0001']]}});
  const [moved]=(await source().statutes(105,'5-140','7')).bills;assert.equal(moved.number,'HB0001');assert.equal(moved.date,'2027-03-06');assert.equal(moved.action,'House Floor Amendment No. 1 Adopted');assert.equal(moved.summary.houseSponsor,'Daniel Didech');
  const [law]=(await source().statutes(105,'5-120','2')).bills;assert.deepEqual([law.summary.billStatus,law.action,law.date],['signed','Public Act 105-0001','2027-03-06']);
  // Nothing of another assembly, no surprises from odd names, and the same file when nothing changed.
  assert.deepEqual(await source().statutes(104,'5-120',null),{ga:104,sections:{}});assert.deepEqual((await source().statutes(105,'constructor','toString')).bills,[]);assert.deepEqual(await source().statutes(105,'constructor',null),{ga:105,sections:{}});
  const kept=readdirSync(dir+'/statutes');await build(105);assert.deepEqual(readdirSync(dir+'/statutes'),kept);
  // An assembly with no saved bills yet leaves everything as it was.
  await build(106);assert.match(said.at(-1),/No saved bills/);assert.deepEqual(readdirSync(dir+'/statutes'),kept);
 }finally{rmSync(dir,{recursive:true});}
});

test('the page’s modules are published',()=>{for(const f of ['statute-bills.mjs','statute-index.mjs'])assert.ok(classicAssets.includes(f));});
