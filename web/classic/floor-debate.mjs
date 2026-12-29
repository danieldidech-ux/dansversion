// "Floor debate" on a bill page: a folded list of the days the bill was taken up on the
// House or Senate floor, each opening the official transcript at the page where it was called.
// The index is built with the saved transcripts by scripts/build-debates.mjs:
//   transcripts: [chamber, date, record id]
//   bills: {SB315: [[H|S, date of action, kind, transcript, first page, last page, turn, offset]]}
import {floorActions} from './floor-actions.mjs';
const node=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const loaded=new Map(),loading=new Map();
function load(ga){
  if(!loading.has(ga))loading.set(ga,fetch(new URL('./records/'+ga+'-debates.json',import.meta.url)).then(async r=>{
    if(!r.ok)throw Error('Unavailable');const data=await r.json();if(data.ga!==ga)throw Error('Assembly mismatch');loaded.set(ga,data);return data;
  }).catch(e=>{loading.delete(ga);throw e;}));
  return loading.get(ga);
}
const day=iso=>new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'long',day:'numeric',year:'numeric'}).format(new Date(iso+'T00:00:00Z'));
const dayBefore=iso=>new Date(Date.parse(iso)-864e5).toISOString().slice(0,10);
const list=items=>items.length<3?items.join(' and '):items.slice(0,-1).join(', ')+' and '+items.at(-1);
const names={passage:'passage',agreed:'passage',concurrence:'concurrence',veto:'veto motion',resolution:'resolution'};
const order=['amendment','resolution','passage','agreed','concurrence','veto'];
function label(actions){
  const said=a=>(a.kind==='amendment'?'floor amendment'+(a.amendments.length>1?'s ':' ')+list(a.amendments.map(String)):names[a.kind])+(a.lost?' (lost)':'');
  const added=actions.find(a=>a.kind==='amendment'),rest=actions.filter(a=>a!==added).map(said);
  const text=rest.length?list(rest)+(added?', with '+said(added):''):said(added);return text[0].toUpperCase()+text.slice(1);
}
export const pageRange=(first,last)=>last>first?'pages '+first+' to '+last:'page '+first;

// What the section says, without the page around it (tested in tests/floor-debate.test.mjs).
export function debateRows(index,bill,actions){
  const entries=index.bills[bill]||[],rows=[];
  for(const action of actions){
    const hit=entries.find(e=>e[0]===action.chamber[0]&&e[1]===action.date&&(e[2]===action.kind||e[2]==='agreed'&&action.kind==='passage'));
    const [,,kind,n,first,last,turn,offset]=hit||[];
    if(!hit){
      // Most resolutions are adopted together by voice vote, and amendments are often adopted
      // without discussion. Say nothing about those unless the transcript shows more.
      if(['resolution','amendment'].includes(action.kind)&&!action.votes)continue;
      const own=index.transcripts.find(t=>t[0]===action.chamber&&t[1]===action.date),later=index.transcripts.some(t=>t[0]===action.chamber&&t[1]>action.date);
      const n=index.transcripts.indexOf(own||later&&index.transcripts.find(t=>t[0]===action.chamber&&t[1]===dayBefore(action.date)));
      rows.push({key:[action.chamber,action.date,own||later?'unplaced':'pending'].join(),chamber:action.chamber,date:action.date,actions:[action],state:own||later?'unplaced':'pending',id:index.transcripts[n]?.[2]});
      continue;
    }
    rows.push({key:[action.chamber,n,first,turn,offset].join(),chamber:action.chamber,date:action.date,actions:[{...action,kind}],state:'placed',id:index.transcripts[n][2],first,last,turn,offset});
  }
  // An amendment and the vote that follows it are one debate.
  const merged=new Map();
  for(const row of rows){const same=merged.get(row.key);if(same){same.actions.push(...row.actions);if(row.last>same.last)same.last=row.last;}else merged.set(row.key,row);}
  return [...merged.values()].map(r=>{r.actions.sort((a,b)=>order.indexOf(a.kind)-order.indexOf(b.kind));return {...r,label:label(r.actions),agreed:r.actions.some(a=>a.kind==='agreed')};})
    .sort((a,b)=>a.date.localeCompare(b.date)||(a.first||0)-(b.first||0));
}
export function transcriptHref(ga,bill,row){
  return '?'+new URLSearchParams({view:'transcripts',ga,chamber:row.chamber,id:row.id,...(row.first?{page:row.first,to:row.last,at:row.turn+'.'+row.offset,bill}:{})});
}
function fill(holder,index,ga,bill,actions){
  const rows=debateRows(index,bill,actions),ul=node('ul');
  for(const row of rows){
    const li=node('li'),title=row.chamber+', '+day(row.date);
    if(row.state==='placed'){
      li.append(Object.assign(node('a',title),{href:transcriptHref(ga,bill,row)}),': '+(row.agreed?'passed on the agreed bill list, with no separate debate, '+pageRange(row.first,row.last):row.label+', '+pageRange(row.first,row.last)));
    }else if(row.state==='pending')li.append(node('span',title+': '+row.label+'. ILGA has not posted this transcript yet.'));
    else if(row.id)li.append(Object.assign(node('a',title),{href:transcriptHref(ga,bill,row)}),': '+row.label+'. The page could not be confirmed, so this opens the whole transcript.');
    else continue;
    ul.append(li);
  }
  holder.replaceChildren(ul);return ul.children.length;
}
const rowsOf=table=>[...table.rows].map(r=>[...r.cells].map(c=>c.textContent)).filter(r=>r.length>=3);

// Returns the folded section, or null for a bill that has not been voted on on the floor.
// Nothing is downloaded until the section is opened.
export function debateSection(actionTable,ga,bill){
  const actions=floorActions(rowsOf(actionTable));if(!actions.length)return null;
  const details=node('details'),holder=node('div');details.className='bill-debate';details.append(node('summary','Floor debate'),holder);
  const draw=index=>{if(!fill(holder,index,ga,bill,actions))details.remove();};
  if(loaded.has(ga)){draw(loaded.get(ga));if(!holder.querySelector('li'))return null;return details;}
  const open=()=>{
    if(!holder.children.length)holder.replaceChildren(node('p','Loading…'));
    load(ga).then(draw,()=>{const retry=node('button','Retry');retry.type='button';retry.onclick=open;const p=node('p','The list of debates could not be loaded. ');p.append(retry);holder.replaceChildren(p);});
  };
  details.addEventListener('toggle',()=>{if(details.open&&!holder.querySelector('li'))open();});
  // Whether a voice vote was discussed is known only from the index, so ask before showing it.
  if(!actions.some(a=>a.votes||['passage','concurrence','veto'].includes(a.kind))){details.hidden=true;load(ga).then(index=>{draw(index);details.hidden=false;}).catch(()=>{});}
  return details;
}
