// Finds where each bill was taken up in an official floor transcript.
//
// The transcripts carry no index. Two independent records have to agree before a bill page
// links to a transcript page: the transcript has to show the presiding officer putting the
// question on that bill, and ILGA's own action list for the bill has to show the matching
// action in that chamber on that date. Anything less is left out: no link is better than a
// wrong one.
const squash=s=>s.replace(/\s+/g,' ').trim();

// pdftotext -layout output, one entry per PDF page, without the running head and foot.
// The printed page number has to equal the page's place in the file, because the links rely on it.
export function transcriptPages(text){
  const raw=text.split('\f');if(!raw.at(-1).trim())raw.pop();
  return raw.map((page,i)=>{
    const lines=page.split('\n').map(l=>l.trimEnd());
    let first=lines.findIndex(l=>/\bLegislative Day\b/.test(l));
    if(first<0||first>12)throw Error('Transcript page '+(i+1)+' has no heading');
    let last=lines.length-1;while(last>first&&!lines[last].trim())last--;
    const foot=lines[last].trim().match(/^(?:\d+\.docx?\s+)?(\d+)$/i);
    if(!foot||Number(foot[1])!==i+1)throw Error('Transcript page '+(i+1)+' is numbered '+lines[last].trim());
    return lines.slice(first+1,last);
  });
}

// Speaker turns: {page, who, text}. A turn that runs over a page break is continued by an
// entry with an empty name, so that every line stays on its own page.
export function transcriptTurns(pages,chamber){
  const house=/^([A-ZÀ-Ý][^:"“”]{0,70}?):\s*(?=["“])/,senate=/^\s*([A-ZÀ-Ý][A-ZÀ-Ý .,'’()\-]{2,90}):/;
  const pattern=chamber==='Senate'?senate:house,turns=[];
  pages.forEach((lines,i)=>{
    let turn=null;
    for(const line of lines){
      if(!line.trim())continue;
      const m=line.match(pattern);
      if(m){turn={page:i+1,who:squash(m[1]),lines:[line.slice(m[0].length)]};turns.push(turn);continue;}
      if(!turn){turn={page:i+1,who:'',lines:[]};turns.push(turn);}
      // The Senate names the presiding officer on the line after the title.
      turn.lines.push(line);
    }
  });
  return turns.map(({page,who,lines})=>{
    let text=squash(lines.join(' '));
    const officer=who==='PRESIDING OFFICER'&&text.match(/^\((SENATOR [^)]+)\)\s*/);
    if(officer){who+=' ('+officer[1]+')';text=text.slice(officer[0].length);}
    return {page,who,text};
  });
}

const kinds={'House Bill':'HB','Senate Bill':'SB','House Resolution':'HR','Senate Resolution':'SR','House Joint Resolution':'HJR','Senate Joint Resolution':'SJR',
  'House Joint Resolution Constitutional Amendment':'HJRCA','Senate Joint Resolution Constitutional Amendment':'SJRCA'};
const mention=/\b(House|Senate)(?:\s*\{sic\})?\s+(Bill|Resolution|Joint\s+Resolution(?:\s+Constitutional\s+Amendment)?)s?(?:\s*\{sic\})?\s+#?(\d{1,5})(?:(?:…|\.\.\.|\s*--)\s*(?:(?:House|Senate) (?:Bill|Resolution)\s+)?(\d{1,5}))?\b/gi;
const asks=new Set(['question','concur','recede','override']);
const title=s=>squash(s).toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase());
const presiding=(who,chamber)=>chamber==='Senate'?who.startsWith('PRESIDING OFFICER'):/^(?:Speaker|Temporary Speaker|Provisional Speaker)\b/.test(who);
const desk=(who,chamber)=>chamber==='Senate'?/SECRETARY/.test(who):/\bClerk\b/.test(who);

// One running text of the day, with a page and a speaker for every position.
function runningText(turns,chamber){
  let text='',who='';const marks=[];
  for(const t of turns){
    if(t.who)who=t.who;
    if(text)text+=' ';
    marks.push({at:text.length,page:t.page,chair:presiding(who,chamber),desk:desk(who,chamber)});
    text+=t.text;
  }
  const at=(position)=>{let lo=0,hi=marks.length-1;while(lo<hi){const mid=(lo+hi+1)>>1;if(marks[mid].at<=position)lo=mid;else hi=mid-1;}return lo;};
  const find=position=>marks[at(position)];
  // Where a bill is called: its page, the turn on that page, and the start of the sentence.
  const place=position=>{
    const i=at(position),{page}=marks[i];let turn=0;while(marks[i-turn-1]?.page===page)turn++;
    const before=text.slice(marks[i].at,position),stop=[...before.matchAll(/[.?!]['"’”]*\s+(?=[A-ZÀ-Ý])/g)].filter(m=>!/\b(?:Mr|Ms|Mrs|Dr|Rep|Sen|No|St)\.\s$/.test(before.slice(0,m.index+m[0].length))).at(-1);
    return {page,turn,offset:stop?stop.index+stop[0].length:0};
  };
  return {text,find,place};
}

// Everything the day's record says was done with a bill, in order: each block starts where
// the bill is called and ends with the last thing the chair or the desk says about it before
// another bill is taken up.
export function debateBlocks(turns,chamber){
  const {text,find,place}=runningText(turns,chamber),events=[];
  for(const m of text.matchAll(mention)){
    const by=find(m.index);if(!by.chair&&!by.desk)continue;
    const bill=kinds[title(m[1]+' '+m[2])]+Number(m[4]||m[3]),before=text.slice(Math.max(0,m.index-170),m.index),after=text.slice(m.index+m[0].length,m.index+m[0].length+230);
    const asked=[...before.matchAll(/\b(?:question is|question, is|shall)\b/gi)].at(-1),clause=asked?before.slice(asked.index):'';
    let act='';
    if(by.chair&&asked&&!/[.?!]['"’”]?\s+[A-Z]/.test(clause.replace(/\bNo\. ?\d/gi,'No')))
      act=/\b(?:concur|consent to)\b/i.test(clause)&&/amendment/i.test(clause)?(/non-?concur|not concur/i.test(clause)?'':'concur')
        :/\brecede\b/i.test(clause)?'recede'
        :/^['’”"]?,?\s*(?:pass|be adopted|be passed|passed)\b/i.test(after)||/^['’”"]/.test(after)?(/^[^.?]{0,40}(?:notwithstanding|veto)/i.test(after)?'override':'question'):'';
    if(!act&&by.chair&&/\bmoves? (?:for |to )?(?:the )?(?:immediate )?(?:consideration and )?(?:adoption|adopt)(?: of)?\s*$/i.test(before))act='question';
    if(!act&&/^[^.]{0,60}?,?\s*an? (?:Bill for an )?Act\b/i.test(after)&&by.desk){
      const own=after.split(/\b(?:House|Senate) (?:Bill|Resolution) \d/)[0];
      act=/\b(?:Third|3rd) Reading\b/i.test(own)?'third':/\b(?:Second|2nd) Reading\b/i.test(own)?'second':/\b(?:First|1st) Reading\b/i.test(own)?'first':'read';
    }
    if(!act&&by.desk&&/^,? offered by\b/i.test(after))act='offered';
    if(!act&&by.chair&&/^,?\s*(?:Representative|Rep\.|Leader|Senator|Speaker|President|Mr\. Clerk|Madam Clerk|Mr\. Secretary|Madam Secretary|out of the record)\b/i.test(after.replace(/^[.,]?/,'')))act='call';
    if(!act&&by.chair&&/\b(?:appears?|we have|proceed to|move to|go to|returning to|return to|take up|calls?|with|to|is|on|Reading[.,]?|Resolutions?[.,]?|Concurrence[.,]?)\s*$/i.test(before))act='call';
    if(!act&&by.chair&&/^[^.]{0,40},? having received\b|^[^.]{0,60}\b(?:is|are) (?:hereby )?(?:declared )?(?:passed|adopted|lost)\b/i.test(after))act='result';
    events.push({at:m.index,end:m.index+m[0].length,bill,act:act||'mention',chair:by.chair});
  }
  const blocks=[];let block=null;
  for(const e of events){
    if(block&&e.bill===block.bill){block.events.push(e);continue;}
    // A passing mention of another bill does not end the one being debated.
    if(e.act==='mention')continue;
    block={bill:e.bill,events:[e]};blocks.push(block);
  }
  const ending=[];
  blocks.forEach((b,i)=>{
    const start=b.events[0].at,next=blocks[i+1]?.events[0].at??text.length;
    ending.push({bill:b.bill,start,next,last:b.events.at(-1).end,acts:new Set(b.events.map(e=>e.act)),votes:rollCalls(text,start,next)});
  });
  // The Senate passes its agreed bill list with one reading of the titles and no debate.
  for(let i=0;i<ending.length;){
    let j=i;while(j<ending.length&&ending[j].acts.has('read')&&ending[j].acts.size===1&&(j===i||ending[j].start-ending[j-1].start<400))j++;
    // The words "3rd Reading of the above bills" follow the last title.
    if(j>i&&j<ending.length&&ending[j].acts.has('third')&&ending[j].start-ending[j-1].start<400&&!ending[j].acts.has('call'))j++;
    if(j-i>=3&&/\bagreed\b[^.]{0,30}\blist\b/i.test(text.slice(Math.max(0,ending[i].start-500),ending[i].start)))for(let k=i;k<j;k++)ending[k].agreed=true;
    i=Math.max(j,i+1);
  }
  // A bill called, set aside while the chair looks for the next sponsor, and called again is
  // one debate, as long as nothing was read or voted on in between.
  const merged=[],idle=b=>!b.votes.length&&!b.agreed&&[...b.acts].every(a=>['call','mention'].includes(a));
  for(const b of ending){
    let k=merged.length-1;while(k>=0&&merged[k].bill!==b.bill&&idle(merged[k]))k--;
    const earlier=merged[k];
    if(earlier&&earlier.bill===b.bill&&!earlier.votes.length&&![...earlier.acts].some(a=>asks.has(a)||a==='result')){
      earlier.next=b.next;earlier.last=b.last;earlier.votes=b.votes;for(const a of b.acts)earlier.acts.add(a);
      merged.splice(k+1);
    }else merged.push(b);
  }
  return merged.map(b=>{const end=Math.max(b.last,b.votes.at(-1)?.end||0);return {...b,end,...place(b.start),lastPage:find(end-1).page,text:text.slice(b.start,b.next)};});
}

// The totals the chair announces: "there are 110 voting 'yes,' 0 voting 'no,' 0 voting
// 'present'" in the House, "there are 52 voting Aye, 5 voting Nay" in the Senate.
export function rollCalls(text,from=0,to=text.length){
  const part=text.slice(from,to),found=[];
  for(const m of part.matchAll(/\bOn (?:this|that) (?:question|motion|bill|measure|vote)\b[^]{0,20}?\bthere (?:are|were|being|is)\b([^]{0,260})/gi)){
    const said=m[1].split(/\b(?:having|has received|and this|and the|is hereby)\b/i)[0],n=[...said.matchAll(/\b(\d{1,3}|no|none|zero)\b(?=[^\d]{0,40}?\b(?:yes|yeas?|ayes?|favor|nays?|noe?s?|against|opposed|present)\b)/gi)].map(x=>/^\d/.test(x[1])?Number(x[1]):0);
    found.push({at:from+m.index,end:from+m.index+m[0].length-m[1].length+said.length,yes:n[0]??null,no:n[1]??null,present:n[2]??null});
  }
  return found;
}

// The chair's announcement of a vote, checked against the totals ILGA recorded.
function announces(text,votes){
  if(!votes)return false;
  const [yes,no]=votes;
  for(const m of text.matchAll(/\bOn (?:this|that) (?:question|motion|bill|measure|vote|resolution)\b([^]{0,330})/gi)){
    const said=m[1].split(/\b(?:having|declared|is hereby)\b/i)[0].replace(/\b(?:none|zero|no)(?= (?:voting|senators|members|nays?|present))/gi,'0'),n=[...said.matchAll(/\b\d{1,3}\b/g)].map(x=>Number(x[0]));
    // Either in order, or corrected as the chair spoke ("112 voting... 112 voting 'yes'").
    const at=n.indexOf(yes);if(at>=0&&n.slice(at+1).includes(no))return true;
  }
  return false;
}
const words=['zero','one','two','three','four','five','six','seven','eight','nine','ten'];
const namesAmendment=(text,n)=>new RegExp('\\bAmendments?\\b[^.?]{0,40}?(?:#|\\bNo\\. ?|\\bNumbers? |\\b)(?:'+n+(words[n]?'|'+words[n]:'')+')\\b','i').test(text);

// Matches one bill's floor actions (floor-actions.mjs) to one day's blocks.
// Returns {kind,page,lastPage,turn,offset} or null when the two records do not clearly agree.
export function matchAction(blocks,bill,action){
  const mine=[];
  blocks.forEach((b,i)=>{
    if(b.bill!==bill)return;
    const next=blocks[i+1],put=[...asks].some(a=>b.acts.has(a));
    // The chair sometimes misreads the number when putting the question. The vote belongs to
    // the bill just debated only if that bill had none and the totals are its own.
    const misread=!put&&next&&next.bill!==bill&&[...next.acts].every(a=>asks.has(a)||a==='result'||a==='mention')&&[...next.acts].some(a=>asks.has(a))&&announces(next.text,action.votes);
    mine.push(misread?{...b,lastPage:next.lastPage,text:b.text+' '+next.text,acts:new Set([...b.acts,...next.acts]),misread:true}:b);
  });
  const has=(b,...a)=>a.some(x=>b.acts.has(x)),span=(b,kind=action.kind)=>({kind,page:b.page,lastPage:b.lastPage,turn:b.turn,offset:b.offset});
  const one=list=>list.length===1?span(list[0]):null;
  if(action.kind==='amendment'){
    const list=mine.filter(b=>has(b,'call','second','third','read')&&action.amendments.some(n=>namesAmendment(b.text,n))&&/\b(?:amendment|amendments)\b[^.]{0,60}\b(?:is|are|be) adopted\b|\badoption of\b[^.]{0,60}\bamendment/i.test(b.text));
    return one(list);
  }
  if(action.kind==='passage'){
    const counted=mine.filter(b=>has(b,'question','third','read')&&!b.agreed&&announces(b.text,action.votes));
    if(counted.length)return one(counted);
    const asked=mine.filter(b=>has(b,'question')&&has(b,'third'));
    if(asked.length)return one(asked);
    const listed=mine.filter(b=>b.agreed);
    return listed.length===1?{...span(listed[0],'agreed'),lastPage:listed[0].page}:null;
  }
  if(action.kind==='concurrence'){
    const counted=mine.filter(b=>/\bconcur/i.test(b.text)&&announces(b.text,action.votes));
    return counted.length?one(counted):one(mine.filter(b=>has(b,'concur')&&has(b,'call')));
  }
  if(action.kind==='veto')return one(mine.filter(b=>/\bveto/i.test(b.text)&&announces(b.text,action.votes)));
  if(action.kind==='resolution'){
    if(!action.votes)return one(mine.filter(b=>has(b,'question')&&has(b,'call','offered')));
    const counted=mine.filter(b=>announces(b.text,action.votes));
    return counted.length?one(counted):one(mine.filter(b=>has(b,'question')&&has(b,'call','offered')));
  }
  return null;
}
