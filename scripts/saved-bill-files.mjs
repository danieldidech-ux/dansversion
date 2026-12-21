// Where scripts/refresh-current-bills.mjs keeps each assembly's saved bills, and the
// official identifiers it checks them against. The 104th's files keep their original names
// (and its archive seeds read them); each later assembly gets its own files beside them.
import {savedBillAssemblies} from '../web/classic/assembly-lifecycle.mjs';

export function savedBillFiles(ga) {
  ga = Number(ga);
  if (!savedBillAssemblies.includes(ga)) throw Error('No saved bill copy for the ' + ga + 'th General Assembly');
  const suffix = ga === 104 ? '' : '-' + ga;
  return {
    catalog: 'web/classic/bill-index-data' + suffix + '.mjs',
    sponsors: 'web/classic/sponsor-index-data' + suffix + '.mjs',
    snapshot: (number, text = false) => 'web/classic/bill-snapshots/' + ga + '-' + number + (text ? '-text' : '') + '.json.gz',
  };
}

// The assembly's ILGA identifiers, from the feed's assembly context. The 104th's are fixed;
// a new assembly's are whatever ILGA publishes, and must not change once bills are saved
// under them. Returns null while ILGA has not published the new assembly yet.
export function assemblyIds(ga, context, saved = {}) {
  ga = Number(ga);
  if (!context || Number(context.number) !== ga) throw Error('Assembly context is not the ' + ga + 'th');
  if (!context.ready || !context.id || !context.regularSession) return null;
  const ids = {gaId: String(context.id), sessionId: String(context.regularSession)};
  if (ga === 104 && (ids.gaId !== '18' || ids.sessionId !== '114')) throw Error('Unexpected 104th identifiers');
  if (saved.gaId != null && String(saved.gaId) !== ids.gaId) throw Error('The saved bills are GA ' + saved.gaId + ', ILGA now says ' + ids.gaId);
  if (saved.sessionId != null && String(saved.sessionId) !== ids.sessionId) throw Error('The saved bills are session ' + saved.sessionId + ', ILGA now says ' + ids.sessionId);
  return ids;
}

export const canonicalBillUrl = (ids, type, n, legId) =>
  'https://ilga.gov/Legislation/BillStatus?' + new URLSearchParams({DocNum: n, GAID: ids.gaId, DocTypeID: type, LegId: legId, SessionID: ids.sessionId});

// The module text of a saved catalog or sponsor index. The 104th's keep their original shape.
const header = (ga, ids) => ga === 104 ? {version: 1, gaId: ids.gaId, sessionId: ids.sessionId} : {version: 1, ga, gaId: ids.gaId, sessionId: ids.sessionId};
export const catalogModule = (ga, ids, ranges) => 'export default ' + JSON.stringify({...header(Number(ga), ids), ranges}) + ';\n';
export const sponsorModule = (ga, ids, strings, records) => 'export default ' + JSON.stringify({...header(Number(ga), ids), strings, records}) + ';\n';
