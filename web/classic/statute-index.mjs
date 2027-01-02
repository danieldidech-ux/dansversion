// Which sections of the Illinois Compiled Statutes each bill names, for the lists of bills on
// statute pages (statute-bills.mjs). scripts/build-statute-bills.mjs runs this over the saved bills.
//
// ILGA lists the sections a bill amends, adds or repeals as it was introduced. Under each adopted
// amendment it then lists the sections the amendment added to or took out of the bill, so reading
// them in order gives the sections the bill names as it stands now.
const squash=text=>String(text??'').replace(/<[^>]*>/g,' ').replace(/&nbsp;|\u00a0/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
const citation=/^\(?\s*(\d+)\s*ILCS\s*([\d.]+)\s*\/\s*([^()]*?(?:\([^()]*\)[^()]*?)*?)\s*(?:\)|$)/i;

// One line of ILGA's list, such as "105 ILCS 5/27-605 was 105 ILCS 5/27-22": the act, the section,
// whether the bill would add it or repeal it, and any earlier number. Null for "New Act".
export function readCitation(line){
 const text=squash(line),[now,...before]=text.replace(/^\((.*?)\)\s*(?=\(|$)/,'$1 ').split(/\s*[;(]?\s*\b(?=(?:was|from|formerly) )/);
 const m=citation.exec(now.trim());if(!m)return null;
 let section=m[3].trim(),kind='';
 for(const [word,mark] of [[/\s+new$/i,'new'],[/\s+rep\.?$/i,'rep']])if(word.test(section)){section=section.replace(word,'');kind=mark;}
 if(/^Art\.?\s/i.test(section)&&kind==='rep'&&!/heading$/i.test(section))section+=' heading';
 if(!section)return null;
 const was=[];for(const part of before){if(!/^was /i.test(part))continue;for(const old of part.matchAll(/(\d+)\s*ILCS\s*([\d.]+)\/([^\s();,]+)/g))was.push(old[1]+' ILCS '+old[2]+'/'+old[3]);}
 return {act:m[1]+'-'+m[2],section,cite:m[1]+' ILCS '+m[2]+'/'+section,kind,was};
}
// The steps in ILGA's order: [sign, line], where '-' is a section an adopted amendment took out.
export function pageSteps(markup){
 const start=markup.search(/Statutes Amended In Order/i),from=start<0?markup.search(/Synopsis As Introduced/i):start;if(from<0)return [];
 const rest=markup.slice(from),end=rest.search(/<h2[^>]*>\s*Actions\s*</i),steps=[];let sign='+';
 // Each citation has its own row; a section that is not law yet has no link in it.
 const part=/<div class="row ml-4 mb-1 p-1"><div class="col-sm">([\s\S]*?)<\/div>|(Adds|Deletes) reference to:|<a\b[^>]*href="[^"]*\/billstatus\/fulltext\?/gi;
 for(const m of (end<0?rest:rest.slice(0,end)).matchAll(part)){
  if(m[1]!==undefined)steps.push([sign,squash(m[1])]);
  else if(m[2])sign=/^del/i.test(m[2])?'-':'+';
  else sign='+';
 }
 return steps;
}
// The same from a synopsis in ILGA's reports (report-parse.mjs), where a citation typed in an
// unusual way is filed as an ordinary line under its heading.
export function synopsisSteps(lines){
 const steps=[];let sign='+',list=false;
 for(const [kind,text] of lines){
  if(kind==='h'){sign='+';list=false;}
  else if(kind==='r'){sign=/^Deletes/i.test(text)?'-':'+';list=true;}
  else if(kind==='c'||kind==='p'&&list&&text.length<120&&readCitation(text))steps.push([sign,text]);
 }
 return steps;
}
// The adopted amendments each lists (a note filed on an amendment has a heading of its own). Where they are the same ones, so are the sections, and the page
// is the better copy: the reports are PDFs, which now and then lose or borrow a line at a page break.
export const pageAmendments=markup=>[...markup.matchAll(/<a\b[^>]*href="[^"]*\/billstatus\/fulltext\?[^>]*>([^<]*Amendment No[^<]*)<\/a>/gi)].map(m=>squash(m[1]));
export const synopsisAmendments=lines=>lines.filter(l=>l[0]==='h'&&/^(?:House|Senate) (?:\w+ )?Amendment No/i.test(l[1])).map(l=>squash(l[1]));
// The sections the bill names now, by citation.
export function sectionsNamed(steps){
 const named=new Map();
 for(const [sign,line] of steps){const c=readCitation(line);if(!c)continue;if(sign==='-')named.delete(c.cite);else named.set(c.cite,c);}
 return named;
}

// Bills that became law first, then those furthest along, then the most recent action.
const order=['signed','passed','floor-both','both','floor','committee','vetoed',''];
export const billOrder=(a,b)=>order.indexOf(a.status)-order.indexOf(b.status)||b.date.localeCompare(a.date)||a.number.localeCompare(b.number);

// One bill's line in the saved list, and back.
export const packBill=b=>[b.title,b.senate,b.house,b.senateId,b.houseId,b.status,b.both?1:0,b.date,b.action,b.act,b.retrievedAt];
const openBill=([title,senateSponsor,houseSponsor,senateSponsorId,houseSponsorId,billStatus,both,date,action,act,retrievedAt])=>({title,date,action,act,retrievedAt,summary:{stageVersion:2,senateSponsor,houseSponsor,senateSponsorId,houseSponsorId,billStatus,bothChambers:!!both}});
// What the page asks for. Without a section: every section of the act that a bill names, with the
// bills' numbers. With one: those bills. An entry is [number, kind, Public Act].
export function statuteBills(data,act,section=null){
 const found=Object.hasOwn(data.acts,act)?data.acts[act]:{},entry=e=>{const [number,kind='']=e.split('|');return [number,kind,data.bills[number][9]];};
 if(section===null)return {ga:data.ga,sections:Object.fromEntries(Object.entries(found).map(([s,list])=>[s,list.map(entry)]))};
 return {ga:data.ga,bills:(Object.hasOwn(found,section)?found[section]:[]).map(e=>{const [number,kind]=entry(e);return {number,kind,...openBill(data.bills[number])};})};
}
// A bill that would add a section can only mean the section on the page if it became the law that
// added it. Otherwise it used the same number for something else, or repeats what is law already.
export const namesThis=([,kind,act],text)=>kind!=='new'||!!act&&new RegExp('(?:^|\\D)'+Number(act.slice(0,3))+'-0*'+Number(act.slice(4))+'(?!\\d)').test(text);
