// The 105th's saved bills: kept in their own files from the January 13, 2027 handover, and
// never mixed with the 104th's. Runs with the clock set after the handover.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
const realNow = Date.now;
Date.now = () => Date.parse('2027-01-14T15:00:00Z');
const {currentAssembly} = await import('../web/classic/assembly-lifecycle.mjs');
const {default: catalog, catalogAssembly, savedBillUrl} = await import('../web/classic/current-bill-index.mjs');
const {default: sponsors} = await import('../web/classic/current-sponsor-index.mjs');
const {savedSponsor} = await import('../web/classic/sponsor-index.mjs');
const {savedSponsorRange} = await import('../web/classic/sponsor-batches.mjs');
const {savedRange} = await import('../web/classic/bill-range-cache.mjs');
const {savedBillFiles, assemblyIds, canonicalBillUrl, catalogModule, sponsorModule} = await import('../scripts/saved-bill-files.mjs');
const {default: catalog105} = await import('../web/classic/bill-index-data-105.mjs');
const {default: sponsors105} = await import('../web/classic/sponsor-index-data-105.mjs');
const {default: catalog104} = await import('../web/classic/bill-index-data.mjs');
test.after(() => { Date.now = realNow; });

test('after the handover, pages and the feed load the 105th saved copy, not the 104th', () => {
  assert.equal(currentAssembly(), 105);
  assert.equal(catalogAssembly(catalog), 105);
  assert.equal(sponsors.ga, 105);
  assert.equal(catalogAssembly(catalog104), 104, 'the 104th file predates the ga field');
});

test('each assembly has its own files; the 104th keeps its original names', () => {
  assert.deepEqual([savedBillFiles(104).catalog, savedBillFiles(104).sponsors], ['web/classic/bill-index-data.mjs', 'web/classic/sponsor-index-data.mjs']);
  assert.deepEqual([savedBillFiles(105).catalog, savedBillFiles(105).sponsors], ['web/classic/bill-index-data-105.mjs', 'web/classic/sponsor-index-data-105.mjs']);
  assert.equal(savedBillFiles(105).snapshot('HB0001'), 'web/classic/bill-snapshots/105-HB0001.json.gz');
  assert.equal(savedBillFiles(105).snapshot('HB0001', true), 'web/classic/bill-snapshots/105-HB0001-text.json.gz');
  assert.throws(() => savedBillFiles(103));
});

test('the 105th identifiers come from ILGA, wait until published, and never change under saved bills', () => {
  assert.equal(assemblyIds(105, {number: 105, ready: false}), null);
  assert.equal(assemblyIds(105, {number: 105, ready: true, id: 19, regularSession: null}), null);
  assert.deepEqual(assemblyIds(105, {number: 105, ready: true, id: 19, regularSession: 117}, {gaId: null, sessionId: null}), {gaId: '19', sessionId: '117'});
  assert.throws(() => assemblyIds(105, {number: 105, ready: true, id: 20, regularSession: 117}, {gaId: '19', sessionId: '117'}));
  assert.throws(() => assemblyIds(105, {number: 104, ready: true, id: 18, regularSession: 114}), 'a 104th context never feeds the 105th copy');
  assert.deepEqual(assemblyIds(104, {number: 104, ready: true, id: 18, regularSession: 114}, catalog104), {gaId: '18', sessionId: '114'});
  assert.throws(() => assemblyIds(104, {number: 104, ready: true, id: 19, regularSession: 117}));
});

test('saved 105th catalogs and sponsors round-trip, and bill addresses use the 105th identifiers', async () => {
  const ids = {gaId: '19', sessionId: '117'};
  const url = canonicalBillUrl(ids, 'HB', 1, '160001');
  assert.equal(new URL(url).searchParams.get('GAID'), '19');
  assert.equal(new URL(url).searchParams.get('SessionID'), '117');
  const ranges = [{type: 'HB', first: 1, last: 100, retrievedAt: '2027-01-14T15:00:00.000Z', bills: [[1, 'EXAMPLE BILL', '160001']]}];
  const data = (await import('data:text/javascript,' + encodeURIComponent(catalogModule(105, ids, ranges)))).default;
  assert.deepEqual(data, {version: 1, ga: 105, gaId: '19', sessionId: '117', ranges});
  assert.equal(savedBillUrl(data, 'HB', 1, '160001'), url);
  const s = (await import('data:text/javascript,' + encodeURIComponent(sponsorModule(105, ids, ['a'], {HB0001: [0, 0, 0, 0, 0, false, 0]})))).default;
  assert.equal(s.ga, 105);
  // The 104th's module keeps its original shape, which its archive seed reads.
  assert.deepEqual(Object.keys((await import('data:text/javascript,' + encodeURIComponent(catalogModule(104, {gaId: '18', sessionId: '114'}, [])))).default), ['version', 'gaId', 'sessionId', 'ranges']);
});

test('no 104th sponsor, floor stage or range ever describes a 105th bill', () => {
  // Before the 105th's first bills are saved there is nothing; afterwards only the 105th's own.
  for (const number of ['HB0001', 'SB0001', 'HB0100']) {
    const record = sponsors105.records[number], found = savedSponsor(number);
    if (!record) assert.equal(found, null, number);
    else assert.equal(found.retrievedAt, sponsors105.strings[record[6]], number + ' comes from the 105th copy, not the 104th floor stages');
  }
  const saved = catalog105.ranges.find(r => r.type === 'HB' && r.first === 1);
  const numbers = (saved?.bills || []).map(([n]) => 'HB' + String(n).padStart(4, '0'));
  assert.deepEqual(savedSponsorRange('HB:1:100').map(b => b.number), numbers);
  const range = savedRange('HB', 1, 100);
  if (!saved) assert.equal(range, null);
  else {
    assert.deepEqual(range.bills.map(b => b.number), numbers);
    for (const bill of range.bills) assert.equal(new URL(bill.url).searchParams.get('GAID'), catalog105.gaId);
  }
});

test('every listed 105th bill has a complete, correctly scoped saved overview', () => {
  assert.equal(catalog105.ga, 105);
  assert.equal(sponsors105.ga, 105);
  assert.equal(catalog105.gaId, sponsors105.gaId);
  assert.equal(catalog105.sessionId, sponsors105.sessionId);
  if (catalog105.ranges.length) assert.ok(/^\d+$/.test(catalog105.gaId) && catalog105.gaId !== '18', 'saved under the 105th identifiers');
  for (const range of catalog105.ranges) for (const [n] of range.bills) {
    const number = range.type + String(n).padStart(4, '0');
    const data = JSON.parse(gunzipSync(readFileSync(new URL('../' + savedBillFiles(105).snapshot(number), import.meta.url))));
    assert.equal(data.ga, 105); assert.equal(data.number, number);
    assert.ok(data.summary.subject, number + ' has a subject'); assert.match(data.markup, /menuTabs/);
    const q = new Map([...new URL(data.officialUrl).searchParams].map(([k, v]) => [k.toLowerCase(), v]));
    assert.equal(q.get('gaid'), catalog105.gaId); assert.equal(q.get('sessionid'), catalog105.sessionId);
    assert.equal(q.get('doctypeid'), range.type); assert.equal(Number(q.get('docnum')), n);
    assert.ok(sponsors105.records[number], number + ' has saved sponsors');
  }
});
