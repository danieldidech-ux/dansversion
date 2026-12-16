import {currentAssembly} from './assembly-lifecycle.mjs?v=78045a51d3cf';
// Profiles, committee lists and Public Acts belong to one assembly. Statutes,
// the Constitution and individual Public Acts do not change at the handover.
export function snapshotKey(params){
  const key=assemblyKey(params);
  return key&&currentAssembly()>104&&/^(profile|committees|acts)/.test(key)?currentAssembly()+'-'+key:key;
}
function assemblyKey(params){
  const p=params instanceof URLSearchParams?params:new URLSearchParams(params),view=p.get('view');
  if(view==='publicact'&&/^\d{3}-\d{4}$/.test(p.get('number')||''))return 'publicact-'+p.get('number');
  const number=key=>/^\d{1,16}$/.test(p.get(key)||'')?String(Number(p.get(key))):null;
  if(view==='profile'&&['House','Senate'].includes(p.get('chamber'))&&number('id'))return 'profile-'+p.get('chamber')+'-'+number('id')+(p.get('primary')==='1'?'-primary':'');
  if(view==='committees'&&!p.has('id')&&['House','Senate'].includes(p.get('chamber')))return 'committees-'+p.get('chamber');
  if(view==='acts')return p.has('first')&&number('first')?'acts-'+number('first'):'acts';
  if(view==='constitution'){const page=p.get('page')||'conmain.htm';return /^con[a-z0-9]{1,24}\.html?$/i.test(page)?'constitution-'+page.toLowerCase().replace(/\.html?$/,''):null;}
  if(view==='statutes'){
    const part=p.get('part')||'Chapters';if(part==='Chapters')return 'statutes-Chapters';
    const chapter=number('ChapterID'),act=number('ActID');
    if(part==='Acts'&&chapter)return 'statutes-Acts-'+chapter;
    if(part==='Articles'&&chapter&&act)return 'statutes-Articles-'+chapter+'-'+act;
    if(part==='details'&&chapter&&act)return 'statutes-details-'+chapter+'-'+act+'-'+(number('SeqStart')||'0')+'-'+(number('SeqEnd')||'0');
  }
  return null;
}
