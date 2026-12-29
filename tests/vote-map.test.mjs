import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {gunzipSync} from 'node:zlib';
import {packReport} from '../web/classic/report-store.mjs';
import {billKey,billVotes,motionName,nameKey,seatCount,voteRecord} from '../web/classic/vote-record.mjs';
import {createReportSource} from '../web/classic/report-source.mjs';
import {seats} from '../web/classic/vote-seats.mjs';
import {ANSWERS,floorVotes,memberHref,tally,voteName} from '../web/classic/vote-map.mjs';
import {classicAssets} from '../web/classic/asset-list.mjs';
import {addSeats,buildVoteMaps} from '../scripts/build-vote-maps.mjs';

// A Member Vote Detail report: {chamber: {member: [[bill, motion, date, vote], …]}}.
const report=(chambers,ga=104)=>packReport({ga,id:'member-votes',issued:'12/28/2026 10:45 PM',subtitle:[],empty:false},
 Object.entries(chambers).flatMap(([g,members])=>Object.entries(members).map(([l,rows])=>({l,g,n:rows.length,blocks:[{k:'table',head:['Bill','Vote on','Date','Vote'],rows}]}))));
const small={House:[['Harry Benton',1,'D','10'],['Jessica Dixon Heitman',1,'D','11'],['Lawrence "Larry" Walsh, Jr.',2,'D','12'],['Edgar González, Jr.',3,'D','13']],Senate:[['Napoleon Harris, III',1,'D','20']]};
const third='HOUSE BILLS / Third Reading / PASSED';

test('ILGA’s two ways of writing a name are one member',()=>{
 for(const [a,b] of [['Harris III, Napoleon','Napoleon Harris, III'],['Walsh, Lawrence Larry  Jr.','Lawrence "Larry" Walsh, Jr.'],['González, Edgar  Jr.','Edgar González, Jr.'],['Jacobs, Dr. Paul','Paul Jacobs'],['Gong-Gershowitz, Jennifer','Jennifer Gong-Gershowitz'],['Welch, Emanuel Chris','Emanuel "Chris" Welch']])assert.equal(nameKey(a),nameKey(b));
 assert.notEqual(nameKey('Hernandez, Barbara'),nameKey('Hernandez, Norma'));
 assert.equal(billKey('SB0315'),'SB315');assert.equal(billKey('HJRCA0028'),'HJRCA28');assert.equal(billKey('AM1040182'),'AM1040182');
});

test('every seat of the 103rd and 104th has a holder, and no two members share a name',()=>{
 for(const ga of [103,104])for(const [chamber,count] of Object.entries(seatCount)){
  const list=seats[ga][chamber];assert.deepEqual([...new Set(list.map(m=>m[1]))].sort((a,b)=>a-b),Array.from({length:count},(_,i)=>i+1));
  assert.equal(new Set(list.map(m=>nameKey(m[0]))).size,list.length);
  for(const [name,,party] of list){assert.ok(name);assert.match(party,/^[DR]$/);}
 }
});

test('a district shows whoever cast the vote that day, and an empty seat is vacant',()=>{
 const {data,doubts}=voteRecord(report({House:{
  'Benton, Harry':[['HB0001',third,'03/01/2026','Nay']],
  'Dixon Heitman, Jessica':[['HB0001','RECONSIDER VOTE / PREVAILED','12/01/2026','Yea']],
  'Walsh, Lawrence Larry  Jr.':[['HB0001',third,'03/01/2026','No Vote'],['HB0001','RECONSIDER VOTE / PREVAILED','12/01/2026','Present']]}}),small);
 assert.deepEqual(doubts,[]);
 const {votes,seatings}=billVotes(data,'HB1');assert.deepEqual(votes.map(v=>[v.motion,v.date,v.votes.slice(0,4)]),[['Motion to reconsider','2026-12-01','YP--'],['Third reading','2026-03-01','NV--']]);
 assert.equal(votes[0].votes.length,118);
 assert.deepEqual(seatings[votes[0].seating].slice(0,3),[['Jessica Dixon Heitman','D','11'],['Lawrence "Larry" Walsh, Jr.','D','12'],null]);
 assert.equal(seatings[votes[1].seating][0][0],'Harry Benton');
 assert.deepEqual(billVotes(data,'HB2').votes,[]);
});

test('a vote that cannot be placed is marked unknown and never guessed or called vacant',()=>{
 const stranger=voteRecord(report({House:{'Walsh, Lawrence Larry  Jr.':[['HB0001',third,'03/01/2026','Yea']],'Newcomer, Pat':[['HB0001',third,'03/01/2026','Nay']]}}),small);
 assert.match(stranger.doubts.join(),/Newcomer, Pat matches no seat/);assert.equal(billVotes(stranger.data,'HB1').votes[0].votes.slice(0,3),'?Y?');
 const twice=voteRecord(report({House:{'Benton, Harry':[['HB0001',third,'03/01/2026','Yea']],'Dixon Heitman, Jessica':[['HB0001',third,'03/01/2026','Nay']]}}),small);
 assert.match(twice.doubts.join(),/two votes for House District 1/);assert.equal(billVotes(twice.data,'HB1').votes[0].votes[0],'?');
 const odd=voteRecord(report({House:{'Benton, Harry':[['HB0001',third,'03/01/2026','Maybe']]}}),small);
 assert.match(odd.doubts.join(),/unfamiliar vote, Maybe/);assert.equal(billVotes(odd.data,'HB1').votes[0].votes[0],'?');
});

test('a motion that clears the way is listed after the vote it led to',()=>{
 const {data}=voteRecord(report({House:{'Benton, Harry':[['HB0001','NOTE ACTS INAPPLICABLE / prevailed','04/10/2025','Yea'],['HB0001',third,'04/10/2025','Nay']]}}),small);
 assert.deepEqual(billVotes(data,'HB1').votes.map(v=>v.motion),['Third reading','Motion that the note acts do not apply']);
});

test('one roll call on several amendments is one vote, and a repeated motion is two',()=>{
 const on='CONCUR IN SENATE AMENDMENTS NO. 1 AND 2 / CONCURRED',rows=vote=>[['HB0001 SCA1',on,'05/31/2025',vote],['HB0001 SFA2',on,'06/01/2025',vote]];
 const one=voteRecord(report({House:{'Benton, Harry':rows('Yea'),'Walsh, Lawrence Larry  Jr.':rows('Nay')}}),small);
 assert.deepEqual(billVotes(one.data,'HB1').votes.map(v=>[v.motion,v.date]),[['Concurrence in Senate Amendments 1 and 2','2025-05-31']]);
 const again=voteRecord(report({House:{'Benton, Harry':[['HB0001',third,'05/31/2025','Yea'],['HB0001',third,'05/31/2025','Nay']]}}),small);
 assert.deepEqual(billVotes(again.data,'HB1').votes.map(v=>v.votes[0]),['Y','N']);
});

test('motions read in plain words and an unfamiliar one keeps ILGA’s',()=>{
 for(const [on,bill,amendments,words] of [
  [third,'HB1',[],'Third reading'],['THIRD READING','SB1',[],'Third reading'],['CONSIDERATION POSTPONED / Third Reading / lost','HB1',[],'Third reading, after postponed consideration'],
  ['CONCUR IN HOUSE AMENDMENT / CONCURRENCE','SB1',['HFA2'],'Concurrence in House Amendment 2'],['CONCUR IN SENATE AMENDMENTS / RECONSIDER VOTE / CONCURRENCE','HB1',['SCA1'],'Motion to reconsider concurrence in Senate Amendment 1'],
  ['NOTE ACTS INAPPLICABLE / prevailed','HB1',[],'Motion that the note acts do not apply'],['RESOLUTIONS /  / ADOPTED','HR1',[],'Adoption of the resolution'],
  ['SHALL THE CHAIR BE SUSTAINED / SENATE BILLS / Third Reading','SB1',[],'Shall the chair be sustained'],['House Amendment No. 3 /  / ADOPTED','SB1',['HFA3'],'Adoption of House Amendment 3'],
  ['EXECUTIVE APPOINTMENTS','AM1040182',[],'Executive appointment'],['','AM1030480',[],'Executive appointment'],['MOTION IN WRITING','HB1',[],'Motion in writing'],['','SR1',[],'Floor vote'],['SOMETHING NEW / PASSED','HB1',[],'Something new']])
  assert.equal(motionName(on,bill,amendments),words);
});

test('the statewide shapes hold every district, its number and the closer views',()=>{
 for(const [chamber,count] of Object.entries(seatCount)){
  const map=JSON.parse(readFileSync(new URL('../web/classic/district-maps/state-'+chamber+'.json',import.meta.url),'utf8')),[,,w,h]=map.views.state;
  assert.deepEqual(map.districts.map(d=>d.n),Array.from({length:count},(_,i)=>i+1));
  for(const d of map.districts){assert.match(d.d,/^M[\d Mlz-]+z$/);assert.ok(d.at[0]>0&&d.at[0]<w&&d.at[1]>0&&d.at[1]<h&&d.r>0);}
  for(const v of ['metro','city']){const [x,y,vw,vh]=map.views[v];assert.ok(x>=0&&y>=0&&vw<w&&vh<h);}
 }
 assert.ok(classicAssets.includes('vote-map.mjs'));
});

test('the page’s own roll calls are recognized, and committee votes are not',()=>{
 const at='https://ilga.gov/Documents/legislation/votehistory/104/';
 assert.deepEqual(floorVotes([at+'house/10400SB0315_05272026_007000T.pdf',at+'senate/committeevotes/10400SB0315_42687.pdf',at+'senate/10400SB0315_05212026_015000T.pdf']),[{chamber:'House',date:'2026-05-27'},{chamber:'Senate',date:'2026-05-21'}]);
 assert.equal(floorVotes(['https://ogilga.net/?view=archive&ga=103&source=%2FDocuments%2Flegislation%2Fvotehistory%2F103%2Fhouse%2F10300HB4951_04182024_049000T.pdf']).length,1);
 assert.equal(voteName({chamber:'House',motion:'Third reading',date:'2026-05-27',votes:'YYNPV-'}),'House · Third reading · May 27, 2026 · 2 to 1');
 assert.equal(tally('YYNPVEA-?')['?'],1);assert.equal(new Set(ANSWERS.map(a=>a[2])).size,ANSWERS.length);
 assert.equal(memberHref(103,'House','3137'),'?view=archive&ga=103&source=%2FHouse%2FMembers%2FDetails%2F3137');assert.equal(memberHref(104,'House',''),null);
});

test('a roster adds only members a seat list does not have',()=>{
 const known=[['Harry Benton',97,'D','3432']],url=id=>'https://www.ilga.gov/House/Members/Details/'+id;
 assert.equal(addSeats(known,[{name:'Harry Benton',district:97,party:'D',url:url(3432)},{name:'Jessica Dixon Heitman',district:97,party:'D',url:url(3465)},{name:'Nobody',district:0,party:'D',url:url(1)}],'House'),1);
 assert.deepEqual(known.at(-1),['Jessica Dixon Heitman',97,'D','3465']);
});

test('vote records are built once, served by bill, and kept apart from special sessions',async()=>{
 const dir=mkdtempSync(tmpdir()+'/votes-');
 try{
  mkdirSync(dir+'/files');writeFileSync(dir+'/files/a.bin',report({House:{'Didech, Daniel':[['SB0315','SENATE BILLS / Third Reading / PASSED','05/27/2026','Yea']]}}));
  writeFileSync(dir+'/manifest.json',JSON.stringify({version:1,reports:{'104/member-votes':{file:'files/a.bin',issued:'12/28/2026 10:45 PM'},'102/member-votes':{file:'files/none.bin'}},assemblies:{104:{id:18,session:'114'}},updatedAt:new Date().toISOString()}));
  const said=[],build=()=>buildVoteMaps(dir,{roster:false,log:s=>said.push(s)});
  const manifest=await build();assert.match(manifest.votes[104].file,/^votes\/104-[a-f0-9]{24}\.json\.gz$/);assert.equal(manifest.votes[102],undefined);assert.equal(said.length,1);
  await build();assert.equal(said.length,1);assert.equal(readdirSync(dir+'/votes').length,1);
  assert.equal(JSON.parse(gunzipSync(readFileSync(dir+'/'+manifest.votes[104].file))).bills.SB315.length,1);
  const source=createReportSource({read:async name=>readFileSync(dir+'/'+name)});
  const found=await source.votes(104,'SB315','114');assert.equal(found.votes[0].votes[58],'Y');assert.equal(found.seatings[found.votes[0].seating][58][0],'Daniel Didech');
  assert.deepEqual((await source.votes(104,'SB315','115')).votes,[]);assert.deepEqual((await source.votes(102,'SB315')).votes,[]);assert.deepEqual((await source.votes(104,'SB316')).votes,[]);
 }finally{rmSync(dir,{recursive:true});}
});
