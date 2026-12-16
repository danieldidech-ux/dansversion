import {currentAssembly} from './assembly-lifecycle.mjs?v=78045a51d3cf';
import {assemblies} from './assemblies.mjs?v=78045a51d3cf';
const types=/^(SB|HB|SR|HR|SJR|HJR|SJRCA|HJRCA|EO|JSR|AM)$/;
// True when an official GAID belongs to the current assembly. The 104th's is 18; a later
// assembly's is whatever ILGA assigns, so anything not belonging to an earlier one.
export function currentGaId(gaid){
  if(!gaid)return true;
  if(currentAssembly()===104)return String(gaid)==='18';
  return !assemblies.some(a=>a.number<currentAssembly()&&String(a.id)===String(gaid));
}
export function billUrl(type,number) {
  type=String(type).toUpperCase();
  if (!types.test(type) || !/^\d{1,7}$/.test(String(number)) || Number(number)<1) return null;
  return '?'+new URLSearchParams({view:'bill',type,number:String(Number(number))});
}
export function nativeBillUrl(value) {
  const url=new URL(value,'https://ilga.gov');
  if (!/^\/Legislation\/BillStatus\/?$/i.test(url.pathname)) return null;
  const p=Object.fromEntries([...url.searchParams].map(([k,v])=>[k.toLowerCase(),v]));
  if (!currentGaId(p.gaid)) return null;
  return billUrl(p.doctypeid,p.docnum);
}
