const types=/^(SB|HB|SR|HR|SJR|HJR|SJRCA|HJRCA|EO|JSR|AM)$/;
export function billUrl(type,number) {
  type=String(type).toUpperCase();
  if (!types.test(type) || !/^\d{1,7}$/.test(String(number)) || Number(number)<1) return null;
  return '?'+new URLSearchParams({view:'bill',type,number:String(Number(number))});
}
export function nativeBillUrl(value) {
  const url=new URL(value,'https://ilga.gov');
  if (!/^\/Legislation\/BillStatus\/?$/i.test(url.pathname)) return null;
  const p=Object.fromEntries([...url.searchParams].map(([k,v])=>[k.toLowerCase(),v]));
  if (p.gaid && p.gaid!=='18') return null;
  return billUrl(p.doctypeid,p.docnum);
}
