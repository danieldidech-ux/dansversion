// Floor votes by district, for the vote maps on bill Votes pages. ILGA's Member Vote Detail report
// lists each member's votes by name; this turns it into one record per roll call, with a letter for
// every district. It runs on the server only (scripts/build-vote-maps.mjs).
import {readIndex,readPart} from './report-store.mjs';

// The 2021 lines were first used by the 103rd General Assembly. Earlier votes can't go on this map.
export const firstVoteMap=103;
export const seatCount={House:118,Senate:59};
// ILGA writes a member who did not press a button as "No Vote" in the House and "Not Voting" in the Senate.
const letters={Yea:'Y',Nay:'N',Present:'P','Not Voting':'V','No Vote':'V',Excused:'E',Absent:'A'};

// "Harris III, Napoleon" and "Napoleon Harris, III" are the same words in a different order.
export const nameKey=name=>String(name).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
 .replace(/["“”.'’]/g,'').split(/[\s,]+/).filter(w=>w&&w!=='dr').sort().join(' ');
// SB0315 and SB315 are one bill.
export const billKey=value=>{const m=/^([A-Z]+)0*(\d+)/.exec(String(value));return m?m[1]+m[2]:null;};

const list=a=>a.length<3?a.join(' and '):a.slice(0,-1).join(', ')+' and '+a.at(-1);
const sentence=s=>s?s[0].toUpperCase()+s.slice(1).toLowerCase():'';
// What the chamber voted on, in plain words. ILGA's entries mix the calendar heading, the motion
// and the outcome ("HOUSE BILLS / Third Reading / PASSED"); an unfamiliar one keeps ILGA's words.
export function motionName(on,bill,amendments=[]){
 const t=on.toUpperCase(),kinds=[...new Set(amendments.map(a=>a[0]))];
 const numbers=[...new Set(amendments.map(a=>Number(/\d+$/.exec(a)?.[0])).filter(Boolean))].sort((a,b)=>a-b);
 const amended=numbers.length?(kinds.length===1?(kinds[0]==='S'?'Senate ':'House '):'')+(numbers.length>1?'Amendments ':'Amendment ')+list(numbers):'';
 const again=/RECONSIDER/.test(t);
 if(/CONCUR/.test(t)){const what='concurrence'+(amended?' in '+amended:'');return again?'Motion to reconsider '+what:/SUSPEND RULE/.test(t)?'Suspend the rule for '+what:sentence('c')+what.slice(1);}
 if(/CHAIR BE SUSTAINED/.test(t))return 'Shall the chair be sustained';
 if(/NOTE ACTS? INAPPLICABLE|NOTE INAPPLICABLE/.test(t))return /FISCAL/.test(t)?'Motion that the fiscal note act does not apply':'Motion that the note acts do not apply';
 if(/ACCEPT AMENDATORY VETO/.test(t))return 'Motion to accept the amendatory veto';
 if(/RECOMMIT/.test(t))return 'Motion to recommit'+(amended?' '+amended:'');
 if(/TAKE FROM TABLE/.test(t))return 'Motion to take from the table'+(amended?', '+amended:'');
 if(again)return 'Motion to reconsider'+(amended?', '+amended:'');
 if(/SUSPEND RULE/.test(t))return 'Motion to suspend the rule';
 if(/^TABLE\b/.test(t))return 'Motion to table';
 if(amended&&/AMENDMENT/.test(t))return 'Adoption of '+amended;
 if(/THIRD READING/.test(t))return 'Third reading'+(/POSTPONED/.test(t)?', after postponed consideration':'');
 if(/^(AGREED )?RESOLUTIONS?\b/.test(t))return 'Adoption of the resolution';
 if(/^AM\d/.test(bill)&&(!t||/^AMS |EXECUTIVE APPOINTMENTS/.test(t)))return 'Executive appointment';
 const own=on.split('/').map(s=>s.trim()).filter(s=>s&&!/^(PASSED|ADOPTED|PREVAILED|LOST|FAILED|(HOUSE|SENATE) BILLS?)$/i.test(s));
 return own.length?sentence(own.join(', '))+(amended?', '+amended:''):'Floor vote'+(amended?' on '+amended:'');
}

// report: the packed Member Vote Detail report. seats: {House:[[name,district,party,id]],Senate:[…]}.
export function voteRecord(report,seats){
 const index=readIndex(report),rolls=new Map(),doubts=[];
 const members={},byName={};
 for(const chamber of ['House','Senate']){
  members[chamber]=seats[chamber]||[];byName[chamber]=new Map();
  for(const [i,[name]] of members[chamber].entries()){const key=nameKey(name);byName[chamber].set(key,byName[chamber].has(key)?null:i);}
 }
 for(const [n,part] of index.parts.entries()){
  const chamber=part.g,who=byName[chamber]?.get(nameKey(part.l));
  if(who===undefined||who===null)doubts.push(chamber+' '+part.l+' matches no seat');
  const seen=new Map();
  for(const [bill,on,date,vote] of readPart(report,n)[0].rows){
   // Bills of a special session carry its name after the number and are not matched to a page.
   if(!/^[A-Z]+\d+(?: [HS][CF]A\d+)?$/.test(bill))continue;
   // The same motion taken twice in a day is listed twice for each member, in order.
   const base=[chamber,bill,on,date].join('|'),again=seen.get(base)||0;seen.set(base,again+1);
   const key=base+'|'+again;
   if(!rolls.has(key))rolls.set(key,{chamber,bill,on,date,again,votes:[]});
   rolls.get(key).votes.push([who,letters[vote],part.l]);
   if(!letters[vote])doubts.push(bill+' has an unfamiliar vote, '+vote);
  }
 }
 const bills={},seatings={House:[],Senate:[]},known={House:new Map(),Senate:new Map()};
 for(const {chamber,bill,on,date,votes} of rolls.values()){
  const size=seatCount[chamber],row=Array(size).fill('-'),holders=Array(size).fill(-1);let unsure=false;
  for(const [who,letter] of votes){
   const at=members[chamber][who]?.[1]-1;
   if(!letter||!(at>=0&&at<size)){unsure=true;continue;}
   if(holders[at]!==-1){unsure=true;row[at]='?';holders[at]=-1;doubts.push(bill+' '+date+' has two votes for '+chamber+' District '+(at+1));continue;}
   row[at]=letter;holders[at]=who;
  }
  // Never guess: when a vote can't be placed, a district with none is unknown, not vacant.
  if(unsure)for(let i=0;i<size;i++)if(row[i]==='-')row[i]='?';
  const seating=JSON.stringify(holders);
  if(!known[chamber].has(seating)){known[chamber].set(seating,seatings[chamber].length);seatings[chamber].push(holders);}
  const [number,amendment]=bill.split(' '),key=billKey(number),[m,d,y]=date.split('/');
  const vote={c:chamber[0],on,d:y+'-'+m+'-'+d,v:row.join(''),s:known[chamber].get(seating),a:amendment?[amendment]:[]};
  // One roll call on several amendments is listed under each of them, now and then with the next
  // day's date on some when the vote ran past midnight. It keeps the earlier date.
  const same=amendment&&(bills[key]||[]).find(o=>o.c===vote.c&&Math.abs(Date.parse(o.d)-Date.parse(vote.d))<=86400000&&o.v===vote.v&&o.a.length&&!o.a.includes(amendment)&&motionName(o.on,number)===motionName(on,number));
  if(same){same.a.push(amendment);if(vote.d<same.d)same.d=vote.d;}else (bills[key]||=[]).push(vote);
 }
 for(const [key,votes] of Object.entries(bills)){
  for(const v of votes){v.t=motionName(v.on,key,v.a);delete v.on;delete v.a;}
  // Newest first. ILGA gives no time of day, but these motions come before the vote they clear the way for.
  const first=v=>/^(?:Motion that the (?:note acts|fiscal)|Motion to suspend|Suspend)/.test(v.t)?1:0;
  votes.sort((a,b)=>b.d.localeCompare(a.d)||(a.c===b.c?first(a)-first(b):0));
 }
 return {data:{ga:index.ga,issued:index.issued,members,seatings,bills},doubts:[...new Set(doubts)]};
}
// The part of the record one bill's page needs.
export function billVotes(data,bill){
 const votes=data.bills[bill]||[],members={},seatings={};
 for(const v of votes){
  const chamber=v.c==='H'?'House':'Senate',key=v.c+v.s;if(seatings[key])continue;
  seatings[key]=data.seatings[chamber][v.s].map(i=>i<0?null:data.members[chamber][i].filter((_,n)=>n!==1));
 }
 return {ga:data.ga,issued:data.issued,seatings,votes:votes.map(({c,t,d,v,s})=>({chamber:c==='H'?'House':'Senate',motion:t,date:d,votes:v,seating:c+s}))};
}
