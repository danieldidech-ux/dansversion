// Turns ILGA's Legislative Reports into plain data that reports.mjs draws in this site's
// style. Two sources: report pages ILGA builds on request (parseReportPage), and the
// standing reports it issues as PDF files, whose text scripts/refresh-reports.mjs
// extracts with "pdftotext -layout" (parseStandingReport).
//
// A block is one of
//   {k:'bills',rows:[[bill,mark,sponsor,opposite sponsor,description,date,chamber,action]]}
//   {k:'table',head:[...]|null,rows:[[cell,...]]}
//   {k:'syn',n:bill,x:Public Act number,s:[sponsor lines],b:[[kind,text,...]]}
//   {k:'head',text}   {k:'note',text}   {k:'pre',text}
const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
const decode=s=>s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi,(all,dec,hex,name)=>{
 if(name)return entities[name.toLowerCase()]??all;
 const n=dec?Number(dec):parseInt(hex,16);return n>0&&n<=0x10ffff?String.fromCodePoint(n):'';
});
const clean=s=>s.replace(/\s+/g,' ').trim();
const TYPES='SJRCA|HJRCA|SJR|HJR|JSR|HB|SB|HR|SR|EO|AM';
export const billPattern=new RegExp('^('+TYPES+')\\s*0*(\\d{1,7})$');
const billNumber=(type,n)=>type.toUpperCase()+String(Number(n)).padStart(4,'0');

// ---- Report pages built on request ----

// ILGA's markup leaves rows and cells unclosed, so cells are read in order of their tags.
function tableRows(html){
 const rows=[];let row=null,cell=null;
 const open=()=>{row={cells:[]};rows.push(row);cell=null;};
 for(const m of html.matchAll(/<(\/?)(tr|td|th|a|table)\b([^>]*)>|<br\s*\/?>|<[^>]*>|([^<]+)/gi)){
  const [,slash,tag,attributes,text]=m,name=(tag||'').toLowerCase();
  if(text!==undefined){if(cell)cell.text+=decode(text);continue;}
  if(!name){if(cell&&/^<br/i.test(m[0]))cell.text+=' ';continue;}
  if(slash){if(name!=='a'&&name!=='table')cell=null;continue;}
  if(name==='tr'){open();continue;}
  if(name==='td'||name==='th'){if(!row)open();cell={text:'',head:name==='th',links:[]};row.cells.push(cell);continue;}
  if(name==='a'&&cell){const href=attributes.match(/\bhref\s*=\s*["']([^"']*)["']/i)?.[1];if(href)cell.links.push(decode(href));}
 }
 for(const r of rows)for(const c of r.cells)c.text=clean(c.text);
 return rows.filter(r=>r.cells.some(c=>c.text));
}
function billLink(cell){
 const href=cell?.links.find(h=>/\/Legislation\/BillStatus\?/i.test(h));if(!href)return null;
 const p=new Map([...new URL(href,'https://www.ilga.gov').searchParams].map(([k,v])=>[k.toLowerCase(),v]));
 const type=(p.get('doctypeid')||'').trim().toUpperCase(),n=Number(p.get('docnum'));
 if(!new RegExp('^(?:'+TYPES+')$').test(type)||!Number.isInteger(n)||n<1)return null;
 return {n:billNumber(type,n),ga:p.get('gaid'),session:p.get('sessionid')};
}
function person(cell){
 const m=cell?.links[0]?.match(/\/(House|Senate)\/Members\/Details\/(\d+)/i),name=(cell?.text||'').replace(/^\(\s*|\s*\)$/g,'');
 return !name?'':m?[name,m[1][0].toUpperCase(),m[2]]:name;
}
export function parseReportPage(html,{id=''}={}){
 const main=html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1];
 if(!main||!/Report generated from ILGA\.gov/i.test(main))throw Error('Not an ILGA report');
 const heading=main.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i)?.[1]||'';
 const ga=Number(decode(heading).match(/(\d+)(?:st|nd|rd|th) General Assembly/i)?.[1])||null;
 const issued=clean(decode(main)).match(/Report generated from ILGA\.gov on (\d{1,2}\/\d{1,2}\/\d{4}\s+\d{1,2}:\d{2}\s*[AP]M)/i)?.[1]||'';
 const body=main.slice(main.indexOf('</h2>')).replace(/<div class="row p-3">\s*<div class="col-sm fw-bold">\s*Report generated[\s\S]*$/i,'');
 const plain=clean(decode(body.replace(/<[^>]*>/g,' ')));
 const totals=plain.match(/Totals:\s*\d+\s*-\s*(?:\([^)]*\)\s*)+/)?.[0].trim()||'';
 const report={ga,issued,totals,sessions:{},blocks:[]};
 const add=(k,extra={})=>{const last=report.blocks.at(-1);if(last?.k===k&&JSON.stringify(last.head||null)===JSON.stringify(extra.head||null))return last;const b={k,...extra,rows:[]};report.blocks.push(b);return b;};
 const gaIds=new Set(),seen=bill=>{if(bill.ga)gaIds.add(bill.ga);if(bill.session){(report.sessions[bill.session]||=[]).push(bill.n);}return bill.n;};
 const notes=/^dir-(?:32|33)$/.test(id);
 let current='';
 for(const {cells} of tableRows(body)){
  const texts=cells.map(c=>c.text),bill=billLink(cells[0]);
  if(/^Totals:/.test(texts.find(Boolean)||''))continue;
  if(bill&&cells.length>=8&&billPattern.test(texts[0])){
   add('bills').rows.push([seen(bill),texts[1],person(cells[2]),person(cells[3]),...texts.slice(4,8)]);continue;
  }
  if(notes){
   if(bill&&cells.length===1){current=seen(bill);continue;}
   const [amendment,...rest]=texts.length>2?texts:['',...texts];
   if(rest.some(Boolean))add('table',{head:['Bill','Amendment','Note','Request']}).rows.push([current,amendment,...rest]);continue;
  }
  if(bill){
   seen(bill);
   if(cells.length===1){add('table',{head:/^dir-(?:28|29|36)$/.test(id)?['Amendment','Synopsis']:null}).rows.push([texts[0]]);continue;}
   if(id==='dir-34'){current=bill.n;texts[0]=bill.n;}
   if(cells.length>=5&&report.blocks.at(-1)?.members){report.blocks.at(-1).rows.push([texts[0],...texts.slice(1)]);continue;}
   add('table',{head:id==='dir-34'?['Bill','Motion']:['Bill','Description']}).rows.push(texts);continue;
  }
  if(cells.length===2&&!texts[0]&&report.blocks.at(-1)?.k==='table'&&id!=='dir-34'){
   // The synopsis of the amendment on the previous row.
   const last=report.blocks.at(-1),row=last.rows.at(-1);last.head||=['Amendment','Synopsis'];row[1]=clean((row[1]||'')+' '+texts[1]);continue;
  }
  if(id==='dir-34'&&!texts[0]){add('table',{head:['Bill','Motion']}).rows.push([current,texts[1]]);continue;}
  if(cells.some(c=>c.head)){report.blocks.push({k:'table',head:texts,members:true,rows:[]});continue;}
  if(texts[0]==='Document'&&texts[1]==='ABR')continue;
  const act=cells[0].links.some(h=>/\/publicacts\//i.test(h))&&texts[0].match(/^(\d{1,2}\/\d{1,2}\/\d{4})\s+(\d+-\d+)\s+([A-Z]+ \d+)\s+(.*)$/);
  if(act){add('table',{head:['Effective','Public Act','Bill','Description']}).rows.push(act.slice(1));continue;}
  if(cells.length===1||texts.filter(Boolean).length===1){
   const text=texts.find(Boolean);
   if(/^No (?:bills|legislation|public acts)/i.test(text))continue;
   report.blocks.push({k:/^Totals\b/.test(text)?'note':'head',text});continue;
  }
  add('table',{head:null}).rows.push(texts);
 }
 for(const b of report.blocks){delete b.members;if(b.k==='table')b.rows=b.rows.map(r=>r.map(plainBill));}
 const sessions=Object.entries(report.sessions).sort((a,b)=>b[1].length-a[1].length);
 // Almost every bill belongs to the regular session; list only the others one by one.
 report.session=sessions[0]?.[0]||null;report.otherSessions={};
 for(const [session,bills] of sessions.slice(1))for(const n of bills)report.otherSessions[n]=session;
 delete report.sessions;report.gaIds=[...gaIds];
 report.empty=!report.blocks.some(b=>b.rows?.length);
 if(report.empty&&!/No (?:bills returned|legislation found|\w+ amendments filed|amendments filed|data found|public acts for the effective date|[\w ]+(?:found|filed|requested|returned))/i.test(plain))throw Error('Unrecognized ILGA report');
 return report;
}

// ---- Standing reports ----

const MONTHS='Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec';
const bill5=new RegExp('^\\s{0,3}('+TYPES+')\\s*(\\d{5,7})(?=\\s|$)');
const actionDate=new RegExp('^\\s+((?:'+MONTHS+') \\d{2} \\d{2})\\s+(.*)$');
const subhead=/^(?:(?:House|Senate) (?:Committee |Floor )?Amendment No\. ?\d+|(?:Deletes|Adds) reference to:|Fiscal Note\b.*|.{0,60}\bNote\b(?: \([^)]*\)|, .*)?|Governor .{0,40}Message|(?:First|Second|Corrected )?\s*Conference Committee Report.*)$/;
const actionStart=/^(?:\d\/\d |House|Senate|Added?|Placed|Recommend|Removed|Alternate|Chief|Co-Sponsor|Sponsor|Assigned|Referred|Re-|Rule|Motion|Do |Be |First|Second|Third|Held|Arrived?|Passed|Public|Sent|Effective|Governor|To |Total|Amendatory|Committee|Conference|Session|Resolution|Adopted|Approved|Postponed|Waive|Suspend|Tabled|Verified|Consideration|Final|Fiscal|Correctional|Judicial|Pension|State|Balanced|Home|Housing|Racial|Land|Bill|Remains?|Reported|Returned|Override|Veto|Item|Prefiled|Filed|Both|Concurrence|Order|Moved|Secretary)/;
const citation=/^(?:\d+ ILCS [\d.]+\/|\d+ ILCS \d|New Act\b|ILCON\b|(?:SENATE|HOUSE) JOINT|.{0,60}\bAct rep\.)/;

// Splits the text into pages and takes off the running head of each.
export function reportPages(text){
 const pages=[];let issued='',ga=null;
 for(const [index,raw] of text.split('\f').entries()){
  const lines=raw.replace(/\s+$/,'').split('\n');
  const at=lines.findIndex(l=>/Legislative Information System\s+\d{1,2}:\d{2}:\d{2} [AP]M/.test(l));
  if(at<0||at>6){if(lines.some(l=>l.trim())&&!/STATE OF ILLINOIS/.test(raw))pages.push({number:index+1,title:[],lines});continue;}
  const m=lines[at].match(/(\d{2}\/\d{2}\/\d{4})\s+Legislative Information System\s+(\d{1,2}:\d{2}):\d{2} ([AP]M)/);
  issued||=m?m[1]+' '+m[2]+' '+m[3]:'';
  const number=lines.findIndex((l,i)=>i>=at&&/^\s*Page:/.test(l));
  ga||=Number(lines.slice(at,number+2).join(' ').match(/(\d+)(?:st|nd|rd|th) General Assembly/)?.[1])||null;
  // Title lines are centered; the body starts at the first line near the left margin.
  let i=number+1;const title=[];
  while(i<lines.length&&title.length<3&&(!lines[i].trim()||lines[i].search(/\S/)>=12)){if(lines[i].trim())title.push(clean(lines[i]));else if(title.length)break;i++;}
  pages.push({number:index+1,title,lines:lines.slice(i)});
 }
 return {pages,issued,ga};
}

// Cuts a line at each column's left edge, moving a cut to the nearest gap so that no
// word is ever split. Every character of the line ends up in exactly one cell.
export function sliceColumns(line,starts){
 const cells=[];let from=0,split=0;
 for(let i=1;i<=starts.length;i++){
  let to=line.length;
  if(i<starts.length){
   to=starts[i];
   if(to<line.length){
    // The next column's value is the word near its heading with the widest gap before it.
    let best=-1,widest=1;
    for(let p=Math.max(from+1,to-9);p<=to+6&&p<line.length;p++)if(/\S/.test(line[p])&&line[p-1]===' '){const gap=p-line.slice(0,p).trimEnd().length;if(gap>widest||gap===widest&&gap>1&&Math.abs(p-to)<Math.abs(best-to)){best=p;widest=gap;}}
    // Two columns that touch: a name in small letters, then a title in capitals.
    if(best<0)for(let p=Math.max(from+1,to-9);p<=to+6;p++)if(/^[a-z.]$/.test(line[p-1])&&/^[A-Z$]{2}/.test(line.slice(p,p+2)))best=p;
    if(best<0&&(/\s/.test(line[to-1])||/\s/.test(line[to])))best=to;
    if(best<0)for(let d=0;d<=6&&best<0;d++)for(const p of [to-d,to+d])if(p>from&&p<line.length&&/\S/.test(line[p])&&line[p-1]===' '){best=p;break;}
    if(best<0)split++;else to=best;
   }else to=line.length;
  }
  cells.push(line.slice(from,Math.max(from,to)).trim());from=Math.max(from,to);
 }
 return {cells,split};
}

// Column headings, and what starts a new row, for each kind of table.
const N5=/^\d{5,7}[a-z]?$/i,BILL=new RegExp('^(?:'+TYPES+')\\s*\\d{5,7}[a-z]?$','i');
const tables={
 status:{find:/^\s*Sponsor\s+Description\s+.*Last Action|^\s*(?:Bills?\s+)?Sponsor\s+Description/,head:['Bill','Sponsor','Description','Date','Chamber','Last Action']},
 committee:{find:/^\s*Sponsor\s+Bill Number\s+Description/,labels:['Sponsor','Bill Number','Description','Date In','Date Out','Recommendation','Vote','Last Action','Chamber']},
 sponsor:{find:/^\s*Bill Number\s+Short Title\s+Type\s+Location\s+Last Action/,head:['Bill','Short Title','Type','Chamber','Last Action','Date']},
 amended:{find:/^\s*Bill Number\s+Description\s+Amendment Date/,labels:['Bill Number','Description','Amendment Date','Amendment No.'],start:c=>BILL.test(c[0])},
 opposite:{find:/^\s*Bill Number\s+Primary Sponsor/,labels:['Bill Number','Primary Sponsor','Description / Title','Last Action'],start:c=>BILL.test(c[0])},
 described:{find:/^\s*(?:House|Senate) Bills\s+Sponsor\s+Description/,labels:['Bills','Sponsor','Description','Last Act. Date','Chamber','Last Action'],start:c=>N5.test(c[0])},
 acts:{find:/^\s*(?:Public Act Number|Effective Date)\s+/,start:null},
};
const committeeRow=new RegExp('^\\s*(.*?)\\s+((?:'+TYPES+'|SLP)\\s*\\d{5,7})\\s+(.*?)\\s+(\\d{1,2}/\\d{1,2}/\\d{2,4})\\s.*?\\s([HSB])\\s*$');
// 'HB 00045' and '00035h' become this site's 'HB0045' and 'HB0035 h'.
const committeeStart=new RegExp('^\\s*.*?\\s+(?:'+TYPES+'|SLP)\\s*\\d{5,7}\\s+.*?\\s+\\d{1,2}/\\d{1,2}/\\d{2,4}\\s');
const committeeColumns=['Sponsor','Bill','Description','Date In','Date Out','Recommendation','Vote','Last Action','Chamber'];
const plainBill=c=>typeof c==='string'?c.replace(/^([A-Z]{2,5})\s*0*(\d{1,7})([a-z])?$/,(all,type,n,mark)=>new RegExp('^(?:'+TYPES+')$').test(type)?billNumber(type,n)+(mark?' '+mark:''):all):c;
const joinCell=(a,b)=>a&&b?a+' '+b:a||b;
const typeOf=label=>({House:'HB',Senate:'SB'})[label]||label;

function tableReport(pages,kind,recrop){
 const spec=tables[kind],blocks=[];let block=null,starts=null,split=0,type='',stray=[];
 const open=(head,extra={})=>{block={k:'table',head,...extra,rows:[]};blocks.push(block);return block;};
 for(const page of pages){
  const title=page.title.at(-1)||'';starts=kind==='acts'||kind==='amended'?null:starts;
  const group=title.match(/^(?:Sponsor Legislation Listing For|Legislation Amended by) (.+)$/)?.[1];
  if(group&&blocks.group!==group){blocks.group=group;blocks.push({k:'head',text:group});block=null;}
  if(kind==='sponsor'){
   // A long first row can run into the page's own column headings. Read the page again without
   // them; if that is not clean either, show the page as ILGA laid it out.
   const at=page.lines.findIndex(l=>spec.find.test(l)),clear=at>=0&&!page.lines.slice(0,at).some(l=>l.trim());
   let rows=clear?sponsorRows(page.lines.slice(at+1)):null;
   if(!rows&&recrop)rows=sponsorRows(recrop(page.number).split('\n'));
   if(!rows){blocks.push({k:'pre',text:page.lines.join('\n')});block=null;continue;}
   if(!block)open(spec.head);
   const last=block.rows.at(-1);if(last)rows.lead.forEach((c,j)=>{if(c)last[j]=joinCell(last[j],c);});
   block.rows.push(...rows);continue;
  }
  for(let i=0;i<page.lines.length;i++){
   const line=page.lines[i];if(!line.trim())continue;
   if(/^\s*NO DATA FOUND\s*$/.test(line))continue;
   if(spec.find.test(line)){
    if(kind==='status'){
     // The first heading line names the bill type; the second gives the columns.
     const before=page.lines.slice(0,i).findLast(l=>l.trim())||'',label=before.trim().split(/\s{2,}/)[0];
     type=typeOf(label);const base=line.replace(/^(\s*)Bills?\b/,(m,s)=>s+' '.repeat(m.length-s.length));
     const sponsor=base.indexOf('Sponsor'),nearby=page.lines.slice(i,i+2).map(l=>l.indexOf('Description')).find(at=>at>sponsor);starts=[0,sponsor,nearby??starts?.[2]??sponsor+22];
    }else if(kind==='described'){type=typeOf(line.trim().split(' ')[0]);starts=spec.labels.map(l=>line.indexOf(l));starts[0]=0;}
    else if(spec.labels){let from=0;starts=spec.labels.map(l=>{const at=line.indexOf(l,from);from=at<0?from:at+l.length;return at;});starts[0]=0;
     if(starts.some(s=>s<0))throw Error('Unexpected report columns');
     // Centered values sit left of these headings.
     if(kind==='amended'){starts[2]-=1;starts[3]-=1;}}
    continue;
   }
   if(kind==='acts'){if(!actsRow(line,blocks,page))stray.push(line);continue;}
   if(kind==='status'){
    if(/Last Act\. Date/.test(line)&&!N5.test(line.trim().split(/\s+/)[0]))continue;
    const m=line.match(/^\s*(\d{5,7}[a-z]?)\s/);
    // A wide description can touch the date after it.
    const tail=line.match(/(?:\s|(?<=\D))(\d{2}\/\d{2}\/\d{4})\s+([HS])(?:\s+(\S.*))?\s*$/);
    // The end of the last row of a page is printed again at the top of the next, across its headings.
    if(m)page.begun=true;else if(!page.begun)continue;
    if(m&&tail){
     const {cells,split:s}=sliceColumns(line.slice(0,tail.index),starts);split+=s;
     if(block?.type!==type)open(spec.head,{type});
     block.actionAt=tail[3]?line.lastIndexOf(tail[3]):line.trimEnd().length+1;block.textAt=cells[2]?line.indexOf(cells[2],starts[1]):starts[2];
     block.rows.push([(type||'')+cells[0].replace(/^(\d+)([a-z]?)$/i,(x,n,l)=>n.padStart(4,'0')+l),cells[1],cells[2],tail[1],tail[2],(tail[3]||'').trim()]);
     continue;
    }
    const row=block?.rows.at(-1);if(!row){stray.push(line);continue;}
    const {cells,split:s}=sliceColumns(line,[0,starts[1],block.textAt,Math.max(block.textAt+10,block.actionAt-6)]);split+=s;
    row[1]=joinCell(row[1],joinCell(cells[0],cells[1]));row[2]=joinCell(row[2],cells[2]);row[5]=joinCell(row[5],cells[3]);continue;
   }
   if(kind==='committee'){
    const name=line.match(/^\s*((?:House|Senate) - .+)$/)?.[1];
    if(name){if(blocks.group!==name){blocks.group=name;blocks.push({k:'head',text:clean(name)});block=null;}continue;}
    if(/^\s*(?:Committee|All Chamber Members)\s*$/.test(line))continue;
    const total=line.match(/^\s*([A-Za-z][^:]*?)(?::\s+|\s{2,})(\d+)\s*$/);
    if(/^\s*BILLS [A-Z ]+:\s*$/.test(line)){if(!block?.count){open(['Count of legislation','Number']);block.count=true;}block.rows.push([clean(line).replace(/:$/,'')]);continue;}
    if(total&&block?.count){block.rows.push([total[1],total[2]]);continue;}
   }
   if(kind==='committee'){
    // The headings of this report are centered, so its rows are read by their own shape.
    let m=line.match(committeeRow);
    if(!m&&committeeStart.test(line)&&/^\s{60,}\S.*\s[HSB]\s*$/.test(page.lines[i+1]||'')){
     // A long committee name pushes the last two columns onto the next line.
     const whole=line.trimEnd()+'   '+page.lines[i+1].trim();m=whole.match(committeeRow);
     const rest=m&&whole.slice(whole.indexOf(m[4],whole.indexOf(m[2]))+m[4].length).trim().split(/\s{2,}/);
     if(rest?.length===5){i++;if(!block||block.count)open(committeeColumns);block.tail=[1e4];block.descriptionAt=0;
      block.rows.push([clean(m[1]),clean(m[2]),clean(m[3]),fullYear(m[4]),fullYear(rest[0]),...rest.slice(1,4),m[5]]);continue;}
     m=null;
    }
    if(m&&starts){
     const at=line.indexOf(m[4],line.indexOf(m[2]))+m[4].length;
     const {cells:c,split:s}=sliceColumns(' '.repeat(at)+line.slice(at).replace(/\s+[HSB]\s*$/,''),[at,...starts.slice(5,8)]);split+=s;
     const out=c[0].match(/^(\d{1,2}\/\d{1,2}\/\d{2,4})?\s*(.*)$/);
     if(!block||block.count)open(committeeColumns);
     block.tail=[at,...starts.slice(5,8)];block.descriptionAt=line.indexOf(m[3],line.indexOf(m[2])+m[2].length);
     block.rows.push([clean(m[1]),clean(m[2]),clean(m[3]),fullYear(m[4]),fullYear(out[1]||''),joinCell(out[2],c[1]),c[2],c[3],m[5]]);continue;
    }
    const row=block?.count?null:block?.rows.at(-1),more=line.match(/^(\s{20,})\S/);
    if(row&&more){
     // The rest of a description, or of a committee's name under Vote.
     for(const piece of line.matchAll(/\S+(?:\s{1,2}\S+)*/g)){
      if(piece.index-block.descriptionAt<block.tail[0]-piece.index)row[2]=joinCell(row[2],clean(piece[0]));else row.rest=joinCell(row.rest||'',clean(piece[0]));
     }
     continue;
    }
    stray.push(line);continue;
   }
   if(!starts){stray.push(line);continue;}
   const {cells,split:s}=sliceColumns(line,starts);split+=s;
   if(kind==='described')cells[0]=cells[0]&&N5.test(cells[0])?type+cells[0].replace(/^0*(\d{4,})/,'$1'):cells[0];
   if((kind==='described'?/^[HS]B\d/.test(cells[0]):spec.start(cells))){
    if(!block||block.count)open(({amended:['Bill','Description','Amendment Date','Amendment'],opposite:['Bill','Sponsors','Description','Last Action'],described:['Bill','Sponsor','Description','Date','Chamber','Last Action']})[kind]);
    block.rows.push(cells.map(clean));
   }else{
    const row=block?.rows.at(-1);if(!row||block.count){stray.push(line);continue;}
    // The second line of this report names the other chamber's sponsor and the full title.
    const second=kind==='opposite'&&!row.second&&!!cells[2];if(second)row.second=true;
    cells.forEach((c,j)=>{if(c)row[j]=second&&(j===1||j===2)?row[j]+'\n'+clean(c):joinCell(row[j],clean(c));});
   }
  }
 }
 if(kind==='committee')mendCommittees(blocks);
 for(const b of blocks)for(const row of b.rows||[]){delete row.second;for(const [i,c] of row.entries())row[i]=plainBill(c);}
 for(const b of blocks){delete b.type;delete b.actionAt;delete b.tail;delete b.descriptionAt;delete b.count;}
 return {blocks,split,stray};
}
// A long committee name under Vote can touch the last action beside it. The last actions
// are a short list of set phrases, so the rows that read cleanly show where to cut.
function mendCommittees(blocks){
 const rows=blocks.flatMap(b=>b.head===committeeColumns?b.rows:[]),seen=new Map();
 for(const r of rows)seen.set(r[7],(seen.get(r[7])||0)+1);
 const common=[...seen].filter(([v,n])=>v&&n>2),known=common.filter(([v,n])=>!common.some(([w,m])=>m>n&&w.endsWith(' '+v))).map(([v])=>v).sort((a,b)=>b.length-a.length);
 for(const r of rows){
  if(!known.includes(r[7])){const both=joinCell(r[6],r[7]),end=known.find(v=>both.endsWith(' '+v));if(end){r[6]=both.slice(0,-end.length-1);r[7]=end;}}
  const assigned=joinCell(r[5],r[6]).match(/^(ASSIGN TO COMM?)\s*(.*)$/);if(assigned){r[5]=assigned[1];r[6]=assigned[2];}
  r[6]=clean(joinCell(r[6],r.rest||''));delete r.rest;
 }
}
// The rows of a sponsor's listing, or null when a line is not one. Lines before the first
// row (rows.lead) finish the last row of the page before.
const sponsorRow=new RegExp('^\\s*((?:\\d{1,2}-\\s?)?(?:'+TYPES+'|SLP)\\s*\\d{5,7})\\s+(.*?)\\s*((?:Alt\\. |Alternate )?(?:Chief |Hyphenated )?(?:Co-)?Sponsor?)\\s+([HS])\\s+(.*?)\\s*(\\d{2}[-/]\\d{2}[-/]\\d{2,4})\\s*$');
// '1-SR 00001' is a resolution of the first special session, which numbers its own from 1.
const specialBill=value=>{const m=value.match(/^(\d{1,2})-\s?([A-Z]+)\s*(\d+)$/);return m?billNumber(m[2],m[3])+' · '+ordinalWord(m[1])+' Special Session':value;};
function sponsorRows(lines){
 const rows=[];rows.lead=['','','','','',''];let action=0;
 for(const line of lines){
  if(!line.trim())continue;
  const m=line.match(sponsorRow);
  if(m){rows.push([specialBill(m[1]),clean(m[2]),m[3].replace(/Sponso$/,'Sponsor'),m[4],clean(m[5]),fullYear(m[6])]);action=line.indexOf(m[3])+m[3].length;continue;}
  if(line.search(/\S/)<8||new RegExp('^\\s*(?:\\d{1,2}-\\s?)?(?:'+TYPES+')\\s*\\d{5}').test(line))return null;
  // The rest of a title sits under the title; the rest of an action, right of the type.
  const row=rows.at(-1)||rows.lead,at=line.search(/\S/),gap=line.slice(at).search(/\s{3,}/);
  const parts=gap>0?[line.slice(at,at+gap),line.slice(at+gap)]:[line],left=action||50;
  // The older layout cuts 'Alt. Chief Co-Sponsor' and prints its last letter below.
  parts.forEach((part,i)=>{if(clean(part)==='r')return;const j=(i?at+gap+part.search(/\S/):at)>=left?4:1;row[j]=joinCell(row[j],clean(part));});
 }
 return rows.length?rows:null;
}
const fullYear=d=>d.replace(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})$/,(all,m,day,y)=>m.padStart(2,'0')+'/'+day.padStart(2,'0')+'/'+(y.length===2?'20'+y:y));
function actsRow(line,blocks,page){
 const effective=/Effective/.test(page.title.join(' ')),head=effective?['Effective','Public Act','Bill','Description']:['Public Act','Effective','Bill','Description'];
 let block=blocks.at(-1);if(!block){block={k:'table',head,rows:[]};blocks.push(block);}
 const m=line.match(/^\s*(\d{2}\/\d{2}\/\d{4}|\d{3}-\d{4})\s+(\d{2}\/\d{2}\/\d{4}|\d{3}-\d{4})\s+([A-Z]+\s+\d{5})\s+(.*)$/);
 if(m){block.rows.push(m.slice(1));return true;}
 if(/\d{3}-\d{4}\s+(?:\d{2}\/|[A-Z]+\s+\d{5})/.test(line))return false;
 const more=line.match(/^\s*(\d{2}\/\d{2}\/\d{4})\s*$/),row=block.rows.at(-1);
 if(more&&row&&!effective)row[1]+=', '+more[1];
 else if(row)row[3]=joinCell(row[3],clean(line));
 return !!row||/^\s*(?:Public Act|Effective|Bill|Number|Description|Date)/.test(line);
}

const continued=new RegExp('^\\s{0,3}(?:'+TYPES+')\\s*\\d{5,7}\\s+\\(Continued\\)(?:\\s+\\d{3}-\\d{4})?\\s*$');
// A sponsor list that runs onto a second page prints over that page's heading. The same page
// read in the order it was written is clean but has no indents; this puts them back.
const more=/^\(Continued\)(?:\s+(\d{3}-\d{4}))?$/;
const spaced=l=>l.replace(/^(\s*[A-Z]+\s*\d{5,7})\(Continued\)/,'$1 (Continued)');
const billLine=new RegExp('^(?:'+TYPES+')\\s*\\d{5,7}(?: \\(Continued\\)| \\d{3}-\\d{4})?$');
const billAndSponsor=new RegExp('^((?:'+TYPES+')\\s*\\d{5,7}) (\\(?(?:Rep|Sen)\\. .*?)(?: (\\d{3}-\\d{4}))?$');
const opening=/^(?:Amends|Creates|Appropriates|Provides|Makes|Congratulates|Urges|Declares|Recognizes|Proposes|Repeals|Designates|Directs|Encourages|Commends|Honors|Mourns|Supports|Adopts|Establishes|Requests|Expresses|Nominates|Calls|States|Commemorates|Affirms|Reaffirms|Condemns|Opposes|Thanks|Celebrates|Replaces|RESOLVED)\b/;
function untangled(text,{unfinished='',acting=false,lastOnly=false}={}){
 const out=[];let mode='',sponsors='',length=0,last='';
 const lines=text.split('\n').map(l=>spaced(clean(l))).filter(Boolean),finish=()=>{if(last)out.push(last);last='';};
 for(const [i,line] of lines.entries()){
  if(/^(?:Legislative Information System|\d+\w\w General Assembly|Page:.*|[\d,]+|\d{2}\/\d{2}\/\d{4} .*[AP]M|.{0,60}Synopsis.{0,60}|.{0,90}All legislation through .*)$/.test(line))continue;
  if(!mode&&/^(?:Representative|Senator|Speaker|President) /.test(line)){out.push(' '+line);continue;}
  // Some reports print the first sponsors, or the Public Act number, on the bill's own line.
  const both=line.match(billAndSponsor);
  if(both){finish();out.push(' '+both[1]+(both[3]?' '+both[3]:''));if(!both[3])out.push(' '.repeat(12)+both[2]);mode='sponsors';sponsors=both[3]?'':both[2];length=line.length;continue;}
  if(billLine.test(line)){
   finish();const goesOn=/\(Continued\)/.test(line)||lines[i+1]==='(Continued)';
   out.push(' '+(goesOn?line.replace(/(?: \d{3}-\d{4}| \(Continued\))+$/,'')+' (Continued)':line));
   mode='sponsors';sponsors=goesOn?unfinished:'';if(goesOn&&acting)mode='actions';continue;
  }
  if(line==='(Continued)')continue;
  if(!mode){if(i>12)return null;continue;}
  if(new RegExp('^(?:'+MONTHS+') \\d{2} \\d{2} ').test(line)){
   const dated='    '+line.replace(/^(\w+ \d+ \d+) (?:([HS]) (?=\S))?/,(all,d,c)=>d+'  '+(c||' ')+'  ');
   // A report that gives only the last action writes it before the synopsis and prints it after.
   if(lastOnly){last=dated;mode=sponsors&&!/\)$/.test(sponsors)?mode:'body';}else{out.push(dated);mode='actions';}continue;
  }
  if(mode==='sponsors'){
   const start=/^\(?(?:Rep|Sen)\. /.test(line),done=opening.test(line)||/\)$/.test(sponsors)||!/[,-]$/.test(sponsors)&&(length<85||length<100&&/ and [^,]+$/.test(sponsors));
   if(!citation.test(line)&&!subhead.test(line)&&(start||sponsors&&!done)){sponsors=start?line:sponsors+' '+line;length=line.length;out.push(' '.repeat(12)+line);continue;}
   mode='body';
  }
  if(mode==='actions'){out.push(' '.repeat(17)+line);continue;}
  out.push('  '+line);
 }
 finish();return out;
}

function synopsisReport(pages,{members,lastOnly,recrop}){
 const blocks=[],stray=[];let bill=null,member='',mode='';
 // A printed line that stops well short of the margin ends its paragraph.
 const width=page=>Math.max(0,...page.lines.map(l=>l.length));
 for(const page of pages){
  page.lines=page.lines.map(spaced);
  // 'HJRCA' with its number on the line below.
  page.lines.forEach((l,i,all)=>{const type=l.match(/^\s{0,3}([HS]JRCA)(?=\s|$)(?!\s*\d{5})/),number=type&&all[i+1]?.match(/^\s{0,3}(\d{5,7})(?=\s|$)/);
   if(number){all[i]=' '+type[1]+' '+number[1]+' '+l.slice(type[0].length);all[i+1]=' '.repeat(number[0].length)+all[i+1].slice(number[0].length);}});
  const top=clean(page.lines.find(l=>l.trim()&&!/NO DATA FOUND/.test(l))||'');
  const tangled=!(members?/^(?:Representative|Senator|Speaker|President) /:bill5).test(top)||page.lines.some(l=>/\(Continued\)/.test(l)&&!continued.test(l));
  if(top&&recrop&&tangled){const lines=untangled(recrop(page.number,true),{unfinished:mode==='sponsors'?bill?.s.at(-1):'',acting:bill?.b.at(-1)?.[0]==='a',lastOnly});if(lines)page.lines=lines;}
  const right=width(page);
  for(const line of page.lines){
   const text=clean(line);if(!text||text==='NO DATA FOUND')continue;
   const indent=line.search(/\S/);
   const person=members&&indent<=1&&text.match(/^(?:Representative|Senator|Speaker|President) (.+)$/);
   if(person){if(member!==text){member=text;blocks.push({k:'head',text:person[1]});bill=null;}continue;}
   const start=line.match(bill5);
   if(start){
    const n=billNumber(start[1],start[2]),rest=line.slice(start[0].length).trim();
    if(more.test(rest)&&bill?.n===n){if(bill.b.at(-1)?.[0]==='a'){mode='actions';bill.at=null;}else if(mode!=='sponsors')mode='continued';continue;}
    bill={k:'syn',n,s:[],b:[]};mode='sponsors';blocks.push(bill);
    if(more.test(rest)){bill.x=rest.match(more)[1];if(!bill.x)delete bill.x;mode='body';continue;}
    const act=rest.match(/^(.*?)\s*\b(\d{3}-\d{4})$/);
    if(act)bill.x=act[2];else if(rest)bill.s.push(clean(rest));
    continue;
   }
   if(!bill){stray.push(line);continue;}
   const date=line.match(actionDate);
   if(date){
    const action=date[2].match(/^([HS])\s+(\S.*)$/);
    bill.b.push(['a',date[1],action?action[1]:'',clean(action?action[2]:date[2])]);mode='actions';
    bill.at=line.indexOf(action?action[2]:date[2],8);continue;
   }
   if(mode==='continued'){
    // Sponsors printed again at the top of a page.
    if(/^\(?(?:Rep|Sen)\. /.test(text)||indent>=9&&!citation.test(text)&&bill.s.join(' ').includes(text)){if(!bill.s.join(' ').includes(text))bill.s.push(text);continue;}
    mode='body';
   }
   if(mode==='actions'){
    bill.at??=indent;
    // Undated lines are further actions on the same day, or the rest of a long one.
    const last=bill.b.at(-1),starts=actionStart.test(text)||/^[HS] [A-Z]/.test(text);
    if(indent>=bill.at-6||indent>6&&starts){if(last[3].length>=80&&!starts)last[3]=joinCell(last[3],text);else{const other=text.match(/^([HS])\s+(\S.*)$/);bill.b.push(['a','',other?other[1]:'',other?other[2]:text]);}}
    else if(indent>6)last[3]=joinCell(last[3],text);
    else{mode='body';bill.b.push(['p',text]);bill.open=line.length>right*.86;}
    continue;
   }
   if(mode==='sponsors'){
    if(!citation.test(text)&&(indent>=9||/^\(?(?:Rep|Sen)\. /.test(text))&&!subhead.test(text)){
     const last=bill.s.at(-1);
     if(last&&!/^\(?(?:Rep|Sen)\. /.test(text))bill.s[bill.s.length-1]=last+' '+text;else bill.s.push(text);
     continue;
    }
    mode='body';
   }
   if(citation.test(text)){bill.b.push(['c',text.replace(/^9991 ILCS 5\/(?:\d+\s+ILCON )?/,'ILCON ')]);bill.open=false;continue;}
   if(subhead.test(text)){bill.b.push([/reference to:$/.test(text)?'r':'h',text]);bill.open=false;continue;}
   const last=bill.b.at(-1);
   if(last?.[0]==='p'&&(bill.open||/[^.:;!?")]$/.test(last[1])))last[1]+=' '+text;else bill.b.push(['p',text]);
   bill.open=line.length>right*.86;
  }
 }
 for(const b of blocks){
  delete b.at;delete b.open;
  // The last lines of a page can be printed again at the top of the next.
  if(b.b)b.b=b.b.filter((x,i,all)=>{const same=j=>all[j]&&all[j][0]===x[0]&&all[j][1]===x[1];const said=all[i-1];return !(/[ph]/.test(x[0])&&same(i-1)||x[0]==='a'&&said?.[0]==='a'&&said[3]===x[3]&&(!x[1]||!said[1]||x[1]===said[1])||x[0]==='c'&&all[i-1]?.[0]==='r'&&same(i-2)&&all[i-3]?.[0]==='r'&&all[i-3][1]===all[i-1][1]||x[0]==='r'&&same(i-2)&&all[i+1]?.[0]==='c'&&all[i-1]?.[1]===all[i+1][1]);});
  // Sponsors printed again on the next page: keep the whole list once.
  if(b.s?.length>1){const lists=new Map();for(const text of b.s){const key=text.slice(0,24);if(!lists.has(key)||lists.get(key).length<text.length)lists.set(key,text);}b.s=[...lists.values()];}
 }
 return {blocks,stray,split:0};
}

function listReport(pages,kind){
 const blocks=[],stray=[];let block=null;
 for(const page of pages)for(const line of page.lines){
  const text=clean(line);if(!text||text==='NO DATA FOUND')continue;
  const indent=line.search(/\S/);
  if(kind==='roster'){
   const committee=text.match(/^([A-Z0-9-]+): (.+)$/);
   if(committee){if(block?.code!==committee[1]){blocks.push({k:'head',text:committee[2]});block={k:'table',head:['Member','Party','Role'],code:committee[1],rows:[]};blocks.push(block);}continue;}
   const m=text.match(/^(.+?),(.*)\(([A-Z]+)\)\s*(.*)$/);
   if(m&&block){block.rows.push([clean(m[2])+' '+m[1],m[3],m[4]||'Member']);continue;}
  }else{
   const member=text.match(/^(?:Representative|Senator|Speaker|President) (.+?) \(([A-Z]+)\)$/);
   if(member&&indent<4){blocks.push({k:'head',text:member[1]+' ('+member[2]+')'});block={k:'table',head:['Committee','Role'],rows:[]};blocks.push(block);continue;}
   const m=line.match(/^\s+([A-Z0-9]+(?:-[A-Z0-9]+)*)\s{2,}(.+?)(?:\s*\(([^()]*Chair[^()]*|[^()]*Spokes[^()]*)\))?\s*$/);
   if(m&&block){block.rows.push([(m[1].includes('-')?'– ':'')+clean(m[2]),m[3]||'Member']);continue;}
  }
  stray.push(line);
 }
 for(const b of blocks)delete b.code;
 return {blocks,stray,split:0};
}

// Which layout each standing report uses, by its file name.
export function standingKind(file){
 if(/^Bill Synopsis-|^Bills by Sponsor-|with Synopsis|^Public Acts Syn/i.test(file))return 'synopsis';
 if(/^Status of Bills/i.test(file))return 'status';
 if(/^Committee Status Report/i.test(file))return 'committee';
 if(/^Sponsor Bill Listing/i.test(file))return 'sponsor';
 if(/^Bills Amended/i.test(file))return 'amended';
 if(/^(?:House|Senate) Bills in/i.test(file))return 'opposite';
 if(/with Description/i.test(file))return 'described';
 if(/^Public Acts/i.test(file))return 'acts';
 if(/^Committee Member Report/i.test(file))return 'roster';
 if(/^Members Committee Listing/i.test(file))return 'member';
 return 'text';
}
// ---- Reports of earlier assemblies ----

// The 93rd through 103rd's last reports were printed in an older layout: a 24-hour time in
// the heading, and column headings on two or three lines.
function olderPages(text){
 const pages=[];let issued='',ga=null;
 for(const [index,raw] of text.split('\f').entries()){
  const lines=raw.replace(/\s+$/,'').split('\n'),number=lines.findIndex(l=>/^\s*Page:\s*[\d,]+/.test(l));
  if(number<0||number>6||!lines.slice(0,number+1).some(l=>/Legislative Information System/.test(l))){if(raw.trim())pages.push({number:index+1,title:[],lines});continue;}
  const head=lines.slice(0,number+2).join(' '),m=head.match(/(\d{2}\/\d{2}\/(?:\d{4}|\d{2}))\s.*?(\d{1,2}):(\d{2}):\d{2}/);
  if(m&&!issued){const hour=Number(m[2]);issued=fullYear(m[1])+' '+String(hour%12||12).padStart(2,'0')+':'+m[3]+(hour<12?' AM':' PM');}
  ga||=Number(head.match(/(\d+)(?:st|nd|rd|th) General Assembly/)?.[1])||null;
  const title=[],rest=clean(lines[number].replace(/^\s*Page:\s*[\d,]+/,'').replace(/\d+(?:st|nd|rd|th) General Assembly/,''));if(rest)title.push(rest);
  let i=number+1;
  while(i<lines.length&&title.length<3&&(!lines[i].trim()||lines[i].search(/\S/)>=20&&!/Public Act$/.test(lines[i]))){if(lines[i].trim())title.push(clean(lines[i]));i++;}
  pages.push({number:index+1,title,lines:lines.slice(i)});
 }
 return {pages,issued,ga};
}
const olderHeading=/^\s*(?:Last Action|Date|Last|(?:Bills?\s+)?Sponsor\s+Description\s+.*Last Action|Bill\s+Last|Number\s+Short Title\s.*|Public Act|Effective Date\s+(?:Public Act )?Number\s.*|Committee)\s*$/;
const ordinalWord=n=>n+(['th','st','nd','rd'][n%100>10&&n%100<14?0:n%10]||'th');
function olderReport(pages,kind){
 if(kind==='committee')return tableReport(pages,kind);
 const blocks=[],stray=[];let block=null,type='',member='',description=0,action=0;
 const open=(head,extra={})=>{block={k:'table',head,...extra,rows:[]};blocks.push(block);};
 for(const page of pages){
  if(kind==='sponsor'){
   const name=page.title.join(' ').match(/Sponsor Legislation Listing For (.+)$/)?.[1];
   if(name&&name!==member){member=name;blocks.push({k:'head',text:name});block=null;}
   const rows=sponsorRows(page.lines.filter(l=>!olderHeading.test(l)));
   if(!rows){stray.push(...page.lines.filter(l=>l.trim()));continue;}
   if(!block)open(tables.sponsor.head);
   const last=block.rows.at(-1);if(last)rows.lead.forEach((c,j)=>{if(c)last[j]=joinCell(last[j],c);});
   for(const r of rows)r[0]=plainBill(r[0]);
   block.rows.push(...rows);continue;
  }
  for(const line of page.lines){
   if(!line.trim())continue;
   const named=kind==='status'&&line.match(/^\s*(House|Senate|[A-Z]{2,5})\s+Date\s*$/);
   if(named){type=typeOf(named[1]);continue;}
   if(kind==='status'&&/Sponsor\s+Description/.test(line)){description=line.indexOf('Description');continue;}
   if(olderHeading.test(line))continue;
   if(kind==='acts'){
    const m=line.match(/^\s*(\d{2}\/\d{2}\/\d{4})\s+(\d{2,3}-\d{4})\s+([A-Z]+\s+\d{5})\s*(.*)$/);
    if(!block)open(['Effective','Public Act','Bill','Description']);
    if(m)block.rows.push([m[1],m[2],plainBill(m[3]),clean(m[4])]);
    else if(block.rows.length&&line.search(/\S/)>=30)block.rows.at(-1)[3]=joinCell(block.rows.at(-1)[3],clean(line));else stray.push(line);
    continue;
   }
   // '1- 00001' is a bill of the first special session.
   const m=line.match(/^(\s*(?:(\d{1,2})- ?)?(\d{5,7})([a-z]?))\s+(.*?)\s+(\d{2}-\d{2}-\d{2})\s+([HS])\s+(.*?)\s*$/);
   if(m&&description&&type){
    if(block?.type!==type)open(tables.status.head,{type});
    const left=m[1].length,{cells,split}=sliceColumns(line.slice(left,line.indexOf(m[6],left)),[0,description-left]);
    if(split)stray.push(line);
    action=line.lastIndexOf(m[8]);
    block.rows.push([billNumber(type,m[3])+(m[4]?' '+m[4]:'')+(m[2]?' · '+ordinalWord(m[2])+' Special Session':''),clean(cells[0]),clean(cells[1]),fullYear(m[6]),m[7],clean(m[8])]);continue;
   }
   const row=block?.rows.at(-1);if(!row||/^\s{0,6}(?:\d{1,2}- ?)?\d{5}/.test(line)){stray.push(line);continue;}
   const {cells,split}=sliceColumns(line,[0,description,Math.max(description+10,action-6)]);if(split)stray.push(line);
   [1,2,5].forEach((j,i)=>{row[j]=joinCell(row[j],clean(cells[i]));});
  }
 }
 for(const b of blocks)delete b.type;
 return {blocks,stray,split:0};
}

const columnShape={Date:/^\d{2}\/\d{2}\/\d{4}$/,'Date In':/^\d{1,2}\/\d{1,2}\/\d{4}$/,'Date Out':/^(?:\d{1,2}\/\d{1,2}\/\d{4})?$/,'Amendment Date':/^\d{2}\/\d{2}\/\d{4}/,Chamber:/^[HSB]$/,Bill:/^(?:SLP |[A-Z]{2,5})\d{4,7}(?: [a-z])?(?: · .*)?$/};
export function parseStandingReport(text,file,{recrop}={}){
 const kind=standingKind(file),older=!/Legislative Information System\s[^\f]{0,400}?\d{1,2}:\d{2}:\d{2} [AP]M/.test(text.slice(0,4000));
 const {pages,issued,ga}=older?olderPages(text):reportPages(text);
 if(!ga||!issued)throw Error('Not a recognized report file');
 const title=pages.find(p=>p.title.length)?.title||[],empty=!pages.some(p=>p.lines.some(l=>l.trim()&&!/^\s*NO DATA FOUND\s*$/.test(l)))||/NO DATA FOUND/.test(text)&&pages.length<=2;
 const base={ga,issued,title,empty,kind};
 if(empty)return {...base,blocks:[]};
 let parsed=null;
 try{parsed=older?olderReport(pages,kind):kind==='synopsis'?synopsisReport(pages,{members:/^Bills by Sponsor/i.test(file),lastOnly:/with Last Action/i.test(file),recrop}):kind==='roster'||kind==='member'?listReport(pages,kind):kind==='text'?null:tableReport(pages,kind,recrop);}catch{}
 // A value in the wrong column is as doubtful as a line that fits nowhere.
 if(parsed)for(const b of parsed.blocks)if(b.k==='table'&&b.head)for(const row of b.rows)if(row.length===b.head.length&&b.head.some((h,i)=>columnShape[h]&&!columnShape[h].test(row[i])))parsed.stray.push(row.join(' | '));
 const lines=pages.reduce((n,p)=>n+p.lines.filter(l=>l.trim()).length,0);
 // Fall back to the report's own page layout rather than show a doubtful reading of it.
 if(!parsed||!parsed.blocks.length||(parsed.stray.length+parsed.split)>Math.max(2,lines*.002))
  return {...base,layout:true,problems:parsed?{stray:parsed.stray.slice(0,5),strays:parsed.stray.length,split:parsed.split,lines}:null,
   blocks:pages.map(p=>({k:'pre',text:[...p.title,...p.lines].join('\n')}))};
 return {...base,blocks:parsed.blocks,...(parsed.stray.length||parsed.split?{problems:{stray:parsed.stray.slice(0,5),strays:parsed.stray.length,split:parsed.split,lines}}:{})};
}
