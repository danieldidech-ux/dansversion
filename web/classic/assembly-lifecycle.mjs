// Noon in Springfield (CST), not the browser's local midnight.
export const transition105=Date.parse('2027-01-13T18:00:00Z');
export const currentAssembly=(now=Date.now())=>now<transition105?104:105;
export const historicalAssembly=(ga,now=Date.now())=>Number(ga)<currentAssembly(now);
export function readAssemblyIdentity(html,number){
 for(const m of html.matchAll(/<option\b[^>]*value=["'](-?\d+)\|(\d+)["'][^>]*>([\s\S]*?)<\/option>/gi)){
  if(Number(m[2])!==number)continue;
  const label=m[3].replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim();
  if(!label.startsWith(number+'th General Assembly'))throw Error('Assembly label mismatch');
  return {number,id:Number(m[1]),label,years:label.match(/\(([^)]+)\)/)?.[1]||''};
 }
 return null;
}
export function currentSource(params,context){
 const view=params.get('view'),chamber=params.get('chamber')==='Senate'?'Senate':'House',id=params.get('id');
 if(['journals','transcripts'].includes(view))return '/'+chamber+'/'+(view==='journals'?'Journals':'Transcripts');
 if(view==='legislation')return '/Legislation';if(view==='acts')return '/Legislation/PublicActs';
 if(view==='members')return '/'+chamber+'/Members/List';if(view==='rules')return '/'+chamber+'/Rules';
 if(view==='profile'&&/^\d+$/.test(id||''))return '/'+chamber+'/Members/Details/'+id+(params.get('primary')==='1'?'?Primary=True':'');
 if(view==='committees'){
  if(!id)return '/'+chamber+'/Committees';
  const tab=params.get('tab')||'MembersList';
  if(/^\d+$/.test(id)&&['MembersList','Bills','Hearings'].includes(tab))return '/'+chamber+'/Committees/'+tab+'/'+id;
  return '/'+chamber+'/Committees';
 }
 if(['bill','bills'].includes(view)){
  if(!context?.regularSession)throw Error('The new assembly’s bill index is not published yet.');
  const type=params.get('type')||'SB';if(!/^(?:HB|SB|HR|SR|HJR|SJR|HJRCA|SJRCA|EO|AM|JSR)$/.test(type))throw Error('Invalid bill type');
  const p=new URLSearchParams({GAID:context.id,SessionID:context.regularSession,DocTypeID:type});
  if(view==='bill'){const n=Number(params.get('number'));if(!Number.isInteger(n)||n<1)throw Error('Invalid bill');p.set('DocNum',n);return '/Legislation/BillStatus?'+p;}
  const first=Math.max(1,Math.floor(((Number(params.get('first'))||1)-1)/100)*100+1);p.set('num1',String(first).padStart(4,'0'));p.set('num2',String(first+99).padStart(4,'0'));return '/Legislation/RegularSession/'+type+'?'+p;
 }
 return '';
}
// The closing assembly gets one final post-handover capture before becoming immutable.
export const frozenSnapshot=(ga,retrievedAt,now=Date.now())=>historicalAssembly(ga,now)&&(Number(ga)!==104||Date.parse(retrievedAt)>=transition105);
// Bills are filed most often from the new assembly's January swearing-in through May,
// and in the fall veto session (October and November). The quick new-bill check runs
// every 15 minutes then, and hourly otherwise.
export function inSession(t=new Date()){
 const month=t.getUTCMonth()+1;
 return t.getTime()>=transition105&&(month<=5||month===10||month===11);
}
// Assemblies whose bills scripts/refresh-current-bills.mjs keeps a saved copy of: the 104th
// until the handover, then the 105th from its first filed bill.
export const savedBillAssemblies=[104,105];
export const savedBillsAssembly=(t=new Date())=>savedBillAssemblies.includes(currentAssembly(t.getTime()));
