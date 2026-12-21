// The saved bill catalog of the assembly that is current when the page or feed starts.
// The 104th's and the 105th's are separate files (scripts/refresh-current-bills.mjs keeps
// both), so a page loads only the current assembly's copy. A catalog's ga says whose it is;
// callers compare it with currentAssembly(), so a feed started before the noon handover
// never describes a 105th bill from the 104th's catalog.
import {currentAssembly} from './assembly-lifecycle.mjs';
const GA=currentAssembly();
const catalog=GA===104?(await import('./bill-index-data.mjs')).default:GA===105?(await import('./bill-index-data-105.mjs')).default:{version:1,ga:GA,gaId:null,sessionId:null,ranges:[]};
export default catalog;
// The 104th's files predate the ga field.
export const catalogAssembly=data=>Number(data?.ga??104);
// A saved bill's official address, from its number and the id or address kept in the catalog.
export function savedBillUrl(data,type,n,source){
  return /^\d+$/.test(source)?'https://ilga.gov/Legislation/BillStatus?'+new URLSearchParams({DocNum:n,GAID:String(data.gaId),DocTypeID:type,LegId:source,SessionID:String(data.sessionId)}):source;
}
