// The floor debates to expect on a bill, read from the action list on its bill page.
// Shared by the bill page and by scripts/build-debates.mjs, so both use the same names.
const clean=s=>(s||'').replace(/\s+/g,' ').trim();
export const isoDate=s=>{const m=clean(s).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);return m?m[3]+'-'+m[1].padStart(2,'0')+'-'+m[2].padStart(2,'0'):null;};
const votes=t=>{const m=t.match(/\b(\d{3})-(\d{3})-(\d{3})\b/);return m?m.slice(1).map(Number):null;};
function read(text){
  let m;
  if(m=text.match(/^(?:Third|3rd) Reading\b.*\b(Passed|Lost)\b/i))return {kind:'passage',lost:/lost/i.test(m[1])};
  if(/\bVeto\b/i.test(text)&&/\b(?:Passed|Prevailed|Lost|Failed)\b/i.test(text)&&votes(text))return {kind:'veto',lost:/\b(?:Lost|Failed)\b/i.test(text)};
  // "House Concurs" alone repeats the numbered entries that carry the vote.
  if(m=text.match(/^(?:House|Senate) (?:Floor |Committee )?Amendment No\. ?(\d+) (?:.*\b(Motion to Concur Lost)\b|(?:House|Senate) Concurs\b)/i))return {kind:'concurrence',lost:!!m[2],amendment:Number(m[1])};
  if(/^(?:House|Senate) Concurs\b/i.test(text))return {kind:'concurrence',lost:false};
  if(m=text.match(/^(?:House|Senate) Floor Amendment No\. ?(\d+) (Adopted|Lost|Motion Prevailed|Motion Lost)\b/i))return {kind:'amendment',lost:/lost/i.test(m[2]),amendment:Number(m[1])};
  if(m=text.match(/^Resolution (Adopted|Lost)\b/i))return {kind:'resolution',lost:/lost/i.test(m[1])};
  return null;
}
// rows: [date, chamber, action text]. One entry for each chamber, day and kind of action.
export function floorActions(rows){
  const found=new Map();
  for(const [date,chamber,action] of rows){
    const day=isoDate(date),where=clean(chamber),text=clean(action);
    if(!day||!['House','Senate'].includes(where))continue;
    const what=read(text);if(!what)continue;
    const key=[where,day,what.kind].join('|'),entry=found.get(key)||{chamber:where,date:day,kind:what.kind,lost:false,votes:null,amendments:[]};
    found.set(key,entry);entry.lost=what.lost;entry.votes=votes(text)||entry.votes;
    if(what.amendment&&!entry.amendments.includes(what.amendment))entry.amendments.push(what.amendment);
  }
  return [...found.values()].map(e=>({...e,amendments:e.amendments.sort((a,b)=>a-b)}));
}
