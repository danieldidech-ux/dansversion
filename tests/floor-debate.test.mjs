import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {transcriptPages,transcriptTurns,debateBlocks,matchAction} from '../scripts/debate-match.mjs';
import {floorActions} from '../web/classic/floor-actions.mjs';
import {debateRows,debateText,pageRange} from '../web/classic/floor-debate.mjs';
const records=new URL('../web/classic/records/',import.meta.url),index=JSON.parse(readFileSync(new URL('104-debates.json',records)));
const text=id=>JSON.parse(gunzipSync(readFileSync(new URL('text/'+id+'.json.gz',records)))).pages;
const page=(n,lines)=>['   STATE OF ILLINOIS','113th Legislative Day     5/27/2026','',...lines,'','   10400113.docx      '+n].join('\n');
const day=pages=>debateBlocks(transcriptTurns(transcriptPages(pages.map((p,i)=>page(i+1,p)).join('\f')),'House'),'House');
const passed=(votes)=>({chamber:'House',date:'2026-05-27',kind:'passage',votes,amendments:[]});

test('floor actions are read once for each chamber, day and kind',()=>{
  assert.deepEqual(floorActions([['5/21/2026','Senate','Senate Floor Amendment No. 3 Adopted; Edly-Allen'],['5/21/2026','Senate','Senate Floor Amendment No. 2 Adopted; Edly-Allen'],['5/21/2026','Senate','Third Reading - Passed; 052-005-000'],['5/27/2026','House','Third Reading - Short Debate - Passed 110-000-000'],['5/27/2026','House','Added Alternate Co-Sponsor Rep. Anne Stava'],['4/11/2025','House','Third Reading Deadline Extended-Rule May 23, 2025']]),[
    {chamber:'Senate',date:'2026-05-21',kind:'amendment',lost:false,votes:null,amendments:[2,3]},{chamber:'Senate',date:'2026-05-21',kind:'passage',lost:false,votes:[52,5,0],amendments:[]},{chamber:'House',date:'2026-05-27',kind:'passage',lost:false,votes:[110,0,0],amendments:[]}]);
  assert.equal(floorActions([['5/31/2025','House','Senate Floor Amendment No. 1 House Concurs 117-000-000'],['5/31/2025','House','House Concurs']])[0].votes[0],117);
  assert.equal(floorActions([['2/26/2026','House','Senate Floor Amendment No. 7 Motion to Concur Lost 056-036-002']])[0].lost,true);
});
const debate=[
  ['Speaker West:   "The question is, \'Shall House Bill 10 pass?\' All in favor','    vote \'aye.\' Mr. Clerk, take the record. On this question, there are','    90 voting \'yes,\' 20 voting \'no,\' 0 voting \'present.\' And this bill is','    hereby declared passed. On page 4 of the calendar appears House Bill 22,','    Representative Didech. Mr. Clerk, please read the bill."','Clerk Bolin:   "House Bill 22, a Bill for an Act concerning schools. Third','    Reading of this House Bill."'],
  ['Didech:   "This bill is like House Bill 99, which we passed last year."','Speaker West:   "The question is, \'Shall House Bill 22 pass?\' Mr. Clerk,','    take the record. On this question, there are 77 voting \'yes,\' 40 voting','    \'no,\' 0 voting \'present.\' And this bill is hereby declared passed.','    House Bill 33, Representative Davis. Mr. Clerk, please read the bill."']];
test('a debate starts where the bill is called and ends with its vote',()=>{
  const blocks=day(debate);
  const hit=matchAction(blocks,'HB22',passed([77,40,0])),turns=transcriptTurns(transcriptPages(debate.map((p,i)=>page(i+1,p)).join('\f')),'House');
  assert.deepEqual([hit.kind,hit.page,hit.turn,hit.lastPage],['passage',1,0,2]);
  assert.match(turns[0].text.slice(hit.offset),/^On page 4 of the calendar appears House Bill 22/);
  const pages=[1,2].map(n=>turns.filter(t=>t.page===n).map(t=>[t.who,t.text])),shown=debateText(pages,{chamber:'House',first:hit.page,last:hit.lastPage,turn:hit.turn,offset:hit.offset,endTurn:hit.lastTurn,endOffset:hit.lastOffset});
  assert.match(shown[0][1][0].join(': '),/^Speaker West: "… On page 4 of the calendar/);
  assert.match(shown.at(-1)[1].at(-1)[1],/hereby declared passed\."?( …")?$/);assert.doesNotMatch(JSON.stringify(shown),/House Bill 33/);
  assert.equal(matchAction(blocks,'HB99',passed([77,40,0])),null,'a bill only mentioned in debate is not linked');
});
test('a misread bill number is accepted only when the vote is the bill’s own',()=>{
  const misread=day([debate[0],[debate[1][0],debate[1][1].replace('22','222'),...debate[1].slice(2)]]);
  assert.equal(matchAction(misread,'HB22',passed([77,40,0])).lastPage,2);
  assert.equal(matchAction(misread,'HB22',passed([100,3,0])),null);
});
test('a page out of place stops the transcript from being used',()=>{
  assert.throws(()=>transcriptPages([page(1,['A']),page(3,['B'])].join('\f')),/numbered/);
});
test('every saved debate opens where its bill is called',()=>{
  const kinds={HB:'House Bill',SB:'Senate Bill',HR:'House Resolution',SR:'Senate Resolution',HJR:'House Joint Resolution',SJR:'Senate Joint Resolution',HJRCA:'House Joint Resolution Constitutional Amendment',SJRCA:'Senate Joint Resolution Constitutional Amendment'};
  assert.ok(index.transcripts.length>=237&&Object.keys(index.bills).length>=1500);
  const cache=new Map(),pages=id=>cache.get(id)||cache.set(id,text(id)).get(id);let checked=0;
  for(const [bill,entries] of Object.entries(index.bills))for(const [,date,kind,n,first,last,turn,offset] of entries){
    const [,type,number]=bill.match(/^([A-Z]+)(\d+)$/),all=pages(index.transcripts[n][2]);
    assert.ok(first>=1&&last>=first&&last<=all.length&&index.transcripts[n][1]<=date,bill);
    // Two agreed-list titles were corrected as they were read ("House Bill 54 -- 5411").
    const said=all[first-1].slice(turn).map(([,t],i)=>i?t:t.slice(offset)).join(' ')+' '+(all[first]||[]).map(t=>t[1]).join(' ');
    assert.match(said.slice(0,700),new RegExp(kinds[type]+'(?:\\W|sic|\\d{1,5} -- )+'+number+'\\b','i'),bill+' '+date+' '+kind);checked++;
  }
  assert.ok(checked>3000);
});
test('every saved debate ends with its result',()=>{
  const cache=new Map(),pages=id=>cache.get(id)||cache.set(id,text(id)).get(id);let checked=0,odd=[];
  for(const [bill,entries] of Object.entries(index.bills))for(const [side,date,kind,n,first,last,turn,offset,endTurn,endOffset] of entries){
    if(kind==='agreed')continue;
    const said=debateText(pages(index.transcripts[n][2]),{chamber:side==='H'?'House':'Senate',first,last,turn,offset,endTurn,endOffset}).flatMap(([,p])=>p.map(x=>x[1])).join(' ');
    checked++;if(said.length<100||!/\b(?:pass(?:ed)?|past|adopted|concurs?|lost|failed|fails|accepted|ratified|Reading|amendments?|motions?|filed|approved)\b[^]{0,300}$/i.test(said))odd.push(bill+' '+date+' '+kind+': '+said.slice(-160));
  }
  assert.ok(checked>3000);assert.ok(odd.length<checked/200,odd.join('\n'));
});
test('SB 315 opens the Senate and House debates, and unposted days say so',()=>{
  const actions=floorActions([['5/21/2026','Senate','Senate Floor Amendment No. 2 Adopted; Edly-Allen'],['5/21/2026','Senate','Third Reading - Passed; 052-005-000'],['5/27/2026','House','Third Reading - Short Debate - Passed 110-000-000']]);
  const rows=debateRows(index,'SB315',actions);
  assert.deepEqual(rows.map(r=>[r.chamber,r.label,pageRange(r.first,r.last)]),[['Senate','Passage, with floor amendment 2','pages 32 to 41'],['House','Passage','pages 49 to 54']]);
  const said=debateText(text(rows[1].id),rows[1]).flatMap(([,p])=>p.map(x=>x.join(': ')));
  assert.match(said[0],/Senate Bill 315, Representative Didech/);assert.match(said.at(-1),/110 voting[^]*hereby declared passed\.( …")?"?$/);
  const late=debateRows({transcripts:[['House','2026-05-30','a']],bills:{}},'HB1',floorActions([['6/01/2026','House','House Concurs 060-040-000'],['5/30/2026','House','Third Reading - Short Debate - Passed 060-040-000'],['6/01/2026','House','Resolution Adopted']]));
  assert.deepEqual(late.map(r=>r.state),['unplaced','pending']);
});
