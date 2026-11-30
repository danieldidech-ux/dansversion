// Static official bill histories. Keys include assembly, special session and bill type.
export const archiveStatusLabels={committee:'Assigned to substantive committee',both:'Reached both chambers',passed:'Passed both / pending governor',signed:'Signed by governor',vetoed:'Vetoed'};
export function actionStatus(actions,type,otherSponsor=false){
 const texts=actions.map(a=>a[2]),signed=texts.some(t=>/^Governor Approved\b/i.test(t)),vetoed=texts.some(t=>/^(?:Governor )?(?:Vetoed|Total Veto|Item Veto|Amendatory Veto)\b/i.test(t)),passed=texts.some(t=>/^(?:Passed Both Houses|Sent to the Governor)\b/i.test(t));
 const opposite=type.startsWith('H')?'Senate':'House',both=otherSponsor||signed||vetoed||passed||actions.some(a=>a[1]===opposite);let committee=false;
 for(const a of [...actions].sort((a,b)=>Date.parse(a[0])-Date.parse(b[0]))){const t=a[2];if(/Amendment|Added|Removed.*Sponsor/i.test(t))continue;if(/(?:Assigned|Re-assigned|Referred|Re-referred) to /i.test(t))committee=!/\b(?:Rules|Assignments)\b/i.test(t);else if(/^(?:Do Pass|Be Adopted|Placed on Calendar|Second Reading|Third Reading|Arrive in|Passed Both|Sent to the Governor|Governor|Tabled|Session Sine Die)/i.test(t))committee=false;}
 return signed?'signed':vetoed?'vetoed':passed?'passed':committee?'committee':both?'both':'';
}
const decode=s=>String(s||'').replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/gi,e=>{const v=e.slice(1,-1);if(v[0]==='#'){const n=v[1].toLowerCase()==='x'?parseInt(v.slice(2),16):Number(v.slice(1));return n<=0x10ffff?String.fromCodePoint(n):'';}return {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[v.toLowerCase()];});
export const canonicalBillType=type=>({HJ:'HJR',SJ:'SJR',JS:'JSR',HC:'HJRCA',SC:'SJRCA',SP:'SLP'})[type.toUpperCase()]||type.toUpperCase();
export function parseArchiveXML(xml,filename){
 const match=filename.match(/(?:^|\/)(\d{2,3})(\d{2})([A-Z]+)(\d+)\.xml$/i);if(!match)throw Error('Invalid archive bill filename');
 const [,ga,session,rawType,number]=match,type=canonicalBillType(rawType),get=tag=>decode(xml.match(new RegExp('<'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+tag+'>','i'))?.[1]).trim();
 const title=get('title'),identity=title.match(/Bill Status for (?:(\d+)-)?([A-Z]+)\s+0*(\d+)\s*$/i);if(!identity||(identity[1]!==undefined&&Number(identity[1])!==Number(session))||identity[2]!==type||Number(identity[3])!==Number(number))throw Error('Archive bill identity mismatch');
 const block=xml.match(/<actions>([\s\S]*?)<\/actions>/i)?.[1];if(block===undefined)throw Error('Missing actions');
 const parseActions=block=>[...block.matchAll(/<statusdate>([^<]*)<\/statusdate>\s*<chamber>([^<]*)<\/chamber>\s*<action>([\s\S]*?)<\/action>/gi)].map(m=>m.slice(1).map(decode));
 const actions=parseActions(block);if(!actions.length)actions.push(...parseActions(xml.match(/<lastaction>([\s\S]*?)<\/lastaction>/i)?.[1]||''));
 if(!actions.length)throw Error('Missing action history');
 const sponsor=get('sponsors'),alternate=get('altsponsors');
 return {ga:Number(ga),session:Number(session),type:type.toUpperCase(),number:Number(number),title:get('shortdesc'),sponsor,alternate,actions,synopses:[...xml.matchAll(/<synopsistitle>([\s\S]*?)<\/synopsistitle>|<SynopsisText>([\s\S]*?)<\/SynopsisText>/gi)].map(m=>[m[1]!==undefined?'heading':'text',decode(m[1]??m[2])]),status:actionStatus(actions,type,!!alternate)};
}
export const billPackName=(ga,session,type,number)=>`${ga}-${session}-${type}-${Math.floor((number-1)/100)*100+1}.json.gz`;
