// "Floor debate" on a bill page: a folded list of the days the bill was taken up on the
// House or Senate floor. Each day unfolds, in place, to what the official transcript records
// about this bill, from where it was called to the result.
// The index is built with the saved transcripts by scripts/build-debates.mjs:
//   transcripts: [chamber, date, record id]
//   bills: {SB315: [[H|S, date of action, kind, transcript, first page, last page,
//     turn and offset where it starts, turn and offset where it ends]]}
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
    const [,,kind,n,first,last,turn,offset,endTurn,endOffset]=hit||[];
    if(!hit){
      // Most resolutions are adopted together by voice vote, and amendments are often adopted
      // without discussion. Say nothing about those unless the transcript shows more.
      if(['resolution','amendment'].includes(action.kind)&&!action.votes)continue;
      const own=index.transcripts.find(t=>t[0]===action.chamber&&t[1]===action.date),later=index.transcripts.some(t=>t[0]===action.chamber&&t[1]>action.date);
      const n=index.transcripts.indexOf(own||later&&index.transcripts.find(t=>t[0]===action.chamber&&t[1]===dayBefore(action.date)));
      rows.push({key:[action.chamber,action.date,own||later?'unplaced':'pending'].join(),chamber:action.chamber,date:action.date,actions:[action],state:own||later?'unplaced':'pending',id:index.transcripts[n]?.[2]});
      continue;
    }
    rows.push({key:[action.chamber,n,first,turn,offset].join(),chamber:action.chamber,date:action.date,actions:[{...action,kind}],state:'placed',id:index.transcripts[n][2],first,last,turn,offset,endTurn,endOffset});
  }
  // An amendment and the vote that follows it are one debate.
  const merged=new Map();
  for(const row of rows){const same=merged.get(row.key);if(same){same.actions.push(...row.actions);if(row.last>same.last||row.last===same.last&&(row.endTurn>same.endTurn||row.endTurn===same.endTurn&&row.endOffset>same.endOffset))Object.assign(same,{last:row.last,endTurn:row.endTurn,endOffset:row.endOffset});}else merged.set(row.key,row);}
  return [...merged.values()].map(r=>{r.actions.sort((a,b)=>order.indexOf(a.kind)-order.indexOf(b.kind));return {...r,label:label(r.actions),agreed:r.actions.some(a=>a.kind==='agreed')};})
    .sort((a,b)=>a.date.localeCompare(b.date)||(a.first||0)-(b.first||0));
}
// The part of a transcript that belongs to one debate: [[page, [[speaker, text], ...]], ...].
export function debateText(pages,row){
  const parts=[];
  for(let n=row.first;n<=Math.min(row.last,pages.length);n++){
    const said=[];
    pages[n-1].forEach(([who,text],i)=>{
      const from=n===row.first?i<row.turn?text.length:i===row.turn?row.offset:0:0;
      const to=n===row.last&&row.endTurn!=null?i>row.endTurn?0:i===row.endTurn?row.endOffset:text.length:text.length;
      const part=text.slice(from,to).trim();if(!part)return;
      if(!who&&!said.length&&!parts.length)who=speaker(pages,n,i);
      // The House transcript puts each speaker's words in quotation marks.
      const quote=row.chamber==='House'?'"':'',before=text.slice(0,from).replace(/["\s]/g,''),after=text.slice(to).replace(/["\s]/g,'');
      said.push([who,(before?quote+'… ':'')+part+(after?' …'+quote:'')]);
    });
    if(said.length)parts.push([n,said]);
  }
  return parts;
}
// Words at the top of a page can continue a speech from the page before.
function speaker(pages,n,i){
  for(let p=n-1;p>=0&&p>n-20;p--)for(let k=p===n-1?i:pages[p].length-1;k>=0;k--)if(pages[p][k][0])return pages[p][k][0];
  return '';
}
const texts=new Map();
function transcript(id){
  if(!texts.has(id))texts.set(id,fetch(new URL('./records/text/'+id+'.json.gz',import.meta.url)).then(async r=>{
    if(!r.ok)throw Error('Unavailable');
    const saved=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json();
    if(saved.id!==id||!Array.isArray(saved.pages))throw Error('Transcript mismatch');return saved.pages;
  }).catch(e=>{texts.delete(id);throw e;}));
  return texts.get(id);
}
const official=(row,text)=>Object.assign(node('a',text),{href:new URL('./records/files/'+row.id+'.pdf',import.meta.url).href+(row.first?'#page='+row.first:''),target:'_blank',rel:'noopener'});
function unavailable(text,again){const p=node('p',text+' '),retry=node('button','Retry');retry.type='button';retry.onclick=again;p.append(retry);return p;}
// One day's debate, folded until asked for and closed from its heading or its end.
function debateDay(row){
  const details=node('details'),summary=node('summary'),holder=node('div');details.className='debate-day';
  summary.append(node('strong',row.chamber+', '+day(row.date)),': '+row.label+', '+pageRange(row.first,row.last));details.append(summary,holder);
  // The heading stays in view while reading, so closing returns to it instead of leaving the
  // reader somewhere further down the bill.
  const close=()=>{const above=details.getBoundingClientRect().top<0;details.open=false;if(above)summary.scrollIntoView();summary.focus({preventScroll:true});};
  summary.addEventListener('click',e=>{if(details.open){e.preventDefault();close();}});
  const show=()=>{
    holder.replaceChildren(node('p','Loading…'));
    transcript(row.id).then(pages=>{
      const article=node('article'),source=node('p'),done=node('button','Close this debate');article.className='debate-text';
      for(const [n,said] of debateText(pages,row)){
        article.append(Object.assign(node('div','Page '+n),{className:'debate-page'}));
        for(const [who,text] of said){const p=node('p');if(who)p.append(node('strong',who+': '));p.append(text);article.append(p);}
      }
      source.append(official(row,'Official transcript (PDF)'));done.type='button';done.className='debate-close';done.onclick=close;
      holder.replaceChildren(source,article,done);
    }).catch(()=>holder.replaceChildren(unavailable('This debate could not be loaded.',show)));
  };
  details.addEventListener('toggle',()=>{if(details.open&&!holder.children.length)show();});
  return details;
}
function fill(holder,index,bill,actions){
  const ul=node('ul');
  for(const row of debateRows(index,bill,actions)){
    const li=node('li'),title=row.chamber+', '+day(row.date);
    if(row.state==='placed'&&!row.agreed)li.append(debateDay(row));
    else{
      const text=row.agreed?'Passed on the agreed bill list, with no separate debate. ':row.state==='pending'?row.label+'. ILGA has not posted this transcript yet.':row.id?row.label+'. This debate could not be found in the transcript for certain. ':'';
      if(!text)continue;
      li.append(node('strong',title),': '+text);
      if(row.agreed)li.append(official(row,'Official transcript, page '+row.first+' (PDF)'));else if(row.id)li.append(official(row,'Official transcript (PDF)'));
    }
    ul.append(li);
  }
  holder.replaceChildren(ul);return ul.children.length;
}
const rowsOf=table=>[...table.rows].map(r=>[...r.cells].map(c=>c.textContent)).filter(r=>r.length>=3);

// Returns the folded section, or null for a bill that has not been voted on on the floor.
// Nothing is downloaded until the section is opened. When the bill page redraws itself with
// newer information, the same section goes back in, so an open debate stays open.
let shown=null;
export function debateSection(actionTable,ga,bill){
  const actions=floorActions(rowsOf(actionTable));if(!actions.length)return null;
  const key=JSON.stringify([ga,bill,actions]);if(shown?.key===key&&shown.details.isConnected)return shown.details;
  const details=node('details'),holder=node('div');details.className='bill-debate';details.append(node('summary','Floor debate'),holder);shown={key,details};
  const draw=index=>{if(!fill(holder,index,bill,actions))details.remove();};
  if(loaded.has(ga)){draw(loaded.get(ga));if(!holder.querySelector('li'))return null;return details;}
  const open=()=>{
    if(!holder.children.length)holder.replaceChildren(node('p','Loading…'));
    load(ga).then(draw,()=>{holder.replaceChildren(unavailable('The list of debates could not be loaded.',open));});
  };
  details.addEventListener('toggle',()=>{if(details.open&&!holder.querySelector('li'))open();});
  // Whether a voice vote was discussed is known only from the index, so ask before showing it.
  if(!actions.some(a=>a.votes||['passage','concurrence','veto'].includes(a.kind))){details.hidden=true;load(ga).then(index=>{draw(index);details.hidden=false;}).catch(()=>{});}
  return details;
}
