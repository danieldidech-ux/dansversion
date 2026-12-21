// Daily refresh of the current assembly's saved bill data, run by
// .github/workflows/refresh-bills.yml.
//
// 1. Reads ILGA's legislation index and every bill range, so newly filed bills
//    join the saved catalog and the page's built-in range list.
// 2. Saves the overview and sponsors of every new bill, and re-checks one
//    seventh of the older bills each day (a full pass every week).
// 3. Saves the current full text of bills that are still moving, so "Full Text"
//    opens instantly.
//
// With NEW_BILLS_ONLY=1 (.github/workflows/refresh-new-bills.yml) it reads only the index
// and each type's newest saved range onward, saves just the new bills, and writes nothing
// when there are none, so a frequent check neither loads ILGA nor redeploys for nothing.
//
// A new bill is added to the saved catalog only once its overview and sponsors
// are saved, so the saved data never lists a bill it cannot show. A failure
// keeps the previous copy. Files are rewritten only when their content changed.
import {spawn} from 'node:child_process';
import {randomBytes, createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import {gunzipSync, gzipSync} from 'node:zlib';
import {currentAssembly} from '../web/classic/assembly-lifecycle.mjs';
import catalog from '../web/classic/bill-index-data.mjs';
import sponsorIndex from '../web/classic/sponsor-index-data.mjs';
import {writeLegislationSeed} from './legislation-seed.mjs';

const GA = currentAssembly();
if (GA !== 104) {
  // The saved catalog format is the 104th's. The 105th starts from live data
  // until this script is extended to it.
  console.log('Current assembly is the ' + GA + 'th; the 104th catalog is frozen. Nothing to refresh.');
  process.exit(0);
}
const LIMIT_TEXT = Number(process.env.TEXT_LIMIT || 400);
const NEW_ONLY = process.env.NEW_BILLS_ONLY === '1';
const port = 10000 + Math.floor(Math.random() * 1000), root = 'http://127.0.0.1:' + port, token = randomBytes(32).toString('hex');
const feed = spawn(process.execPath, ['feed.mjs'], {env: {...process.env, PORT: String(port), ILGA_FEED_TOKEN: token, WARM_CACHE: '0'}, stdio: ['ignore', 'inherit', 'inherit']});
const pause = ms => new Promise(r => setTimeout(r, ms));
const pad = n => String(n).padStart(4, '0');
const day = Math.floor(Date.now() / 86400000) % 7;
const bucket = number => createHash('sha1').update(number).digest()[0] % 7;
const report = {startedAt: new Date().toISOString(), mode: NEW_ONLY ? 'new-bills' : 'full', newBills: [], refreshed: 0, texts: 0, failures: []};

async function api(path, attempts = 3) {
  let error;
  for (let i = 0; i < attempts; i++) {
    try {
      const r = await fetch(root + '/classic/api/' + path, {signal: AbortSignal.timeout(60000)});
      if (!r.ok) throw Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) { error = e; await pause(1500 * (i + 1)); }
  }
  throw error;
}
const readGz = async file => { try { return JSON.parse(gunzipSync(await readFile(file))); } catch { return null; } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
async function writeIfChanged(file, value, compare) {
  const old = await readGz(file);
  if (old && same(compare(old), compare(value))) return false;
  await writeFile(file, gzipSync(JSON.stringify(value)));
  return true;
}

try {
  for (let i = 0; i < 30; i++) { try { if ((await fetch(root + '/health')).ok) break; } catch {} if (i === 29) throw Error('Local feed did not start'); await pause(1000); }

  // 1. Ranges from ILGA's own legislation index.
  const index = await api('chamber?view=legislation');
  if (!/104th\s+General Assembly/i.test(index.markup.replace(/<[^>]*>/g, ' '))) throw Error('Legislation index is not the 104th');
  const types = ['SB', 'HB', 'SR', 'HR', 'SJR', 'HJR', 'SJRCA', 'HJRCA', 'EO', 'JSR', 'AM'];
  const groups = new Map(types.map(t => [t, {type: t, label: t, ranges: []}]));
  for (const m of index.markup.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u; try { u = new URL(m[1].replace(/&amp;/gi, '&'), index.officialUrl); } catch { continue; }
    const type = u.pathname.match(/^\/Legislation\/RegularSession\/([A-Z]+)$/i)?.[1]?.toUpperCase();
    if (!groups.has(type)) continue;
    const first = Number(u.searchParams.get('num1')), last = Number(u.searchParams.get('num2'));
    if (!first) { groups.get(type).label = m[2].replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim(); continue; }
    if (last >= first && last - first < 100000) for (let a = first; a <= last; a += 100) groups.get(type).ranges.push([a, Math.min(last, a + 99)]);
  }
  for (const g of groups.values()) g.ranges.sort((a, b) => a[0] - b[0]);
  if (!groups.get('HB').ranges.length || !groups.get('SB').ranges.length) throw Error('Legislation index has no bill ranges');

  // 2. Every range listing.
  const oldRows = new Map(catalog.ranges.flatMap(r => r.bills.map(row => [r.type + pad(row[0]), {type: r.type, row}])));
  const listed = [];
  // The newest saved number of each type; a quick check reads that range and any after it.
  const newest = new Map(types.map(t => [t, Math.max(0, ...catalog.ranges.filter(r => r.type === t).flatMap(r => r.bills.map(([n]) => n)))]));
  for (const g of groups.values()) for (const [first, last] of g.ranges) {
    if (NEW_ONLY && last < newest.get(g.type)) continue;
    // Appointment messages are numbered across ILGA's own uneven ranges.
    const [sf, sl] = g.type === 'AM' && first >= 1030499 && first <= 1030602 ? [1030499, 1030602] : [first, last];
    const data = await api('range?' + new URLSearchParams({type: g.type, number: sf, first: sf, last: sl}));
    if (String(data.gaId) !== '18' || String(data.sessionId) !== '114') throw Error('Range is not the 104th: ' + g.type + first);
    const bills = [];
    for (const item of data.bills) {
      const n = Number(item.number.slice(g.type.length));
      if (n < first || n > last) continue;
      const u = new URL(item.url), legId = u.searchParams.get('LegId') || '';
      const canonical = 'https://ilga.gov/Legislation/BillStatus?' + new URLSearchParams({DocNum: n, GAID: '18', DocTypeID: g.type, LegId: legId, SessionID: '114'});
      bills.push([n, item.title, item.url === canonical ? legId : item.url]);
    }
    listed.push({type: g.type, first, last, retrievedAt: data.retrievedAt, bills});
  }

  // 3. Overviews, sponsors and texts.
  const strings = sponsorIndex.strings, records = {...sponsorIndex.records}, positions = new Map(strings.map((s, i) => [s, i]));
  const intern = v => { v = String(v || ''); if (!positions.has(v)) { positions.set(v, strings.length); strings.push(v); } return positions.get(v); };
  const work = [];
  for (const r of listed) for (const row of r.bills) {
    const number = r.type + pad(row[0]), isNew = !oldRows.has(number);
    if (isNew || (!NEW_ONLY && bucket(number) === day)) work.push({r, row, number, isNew});
  }
  const accepted = new Set();
  let cursor = 0, texts = 0;
  await Promise.all(Array.from({length: 3}, async () => {
    while (cursor < work.length) {
      const {r, row, number, isNew} = work[cursor++];
      try {
        const record = await api('bill?' + new URLSearchParams({type: r.type, number: row[0]}));
        if (!/menuTabs/.test(record.markup) || !record.summary?.subject) throw Error('Incomplete overview');
        const file = 'web/classic/bill-snapshots/104-' + number + '.json.gz';
        await writeIfChanged(file, {...record, ga: 104}, d => [d.markup.replace(/<input\b(?=[^>]*\btype=["']hidden["'])[^>]*>/gi, ''), d.summary]);
        const s = record.summary;
        records[number] = [intern(s.senateSponsor), intern(s.houseSponsor), intern(s.senateSponsorId), intern(s.houseSponsorId), intern(s.billStatus), !!s.bothChambers, intern(record.retrievedAt)];
        accepted.add(number);
        if (isNew) report.newBills.push(number); else report.refreshed++;
        // Current full text for bills still moving.
        const moving = isNew || ['committee', 'floor', 'floor-both', 'passed', 'both'].includes(s.billStatus);
        const tab = moving && texts < LIMIT_TEXT && record.markup.match(/href=["']([^"']*\/FullText(?:\?[^"']*)?)["']/i)?.[1];
        if (tab) {
          texts++;
          const document = new URL(tab.replace(/&amp;/gi, '&'), record.officialUrl).href;
          const text = await api('bill?' + new URLSearchParams({type: r.type, number: row[0], document}));
          if (text.markup.replace(/<[^>]*>/g, '').trim().length > 500) {
            const saved = await writeIfChanged('web/classic/bill-snapshots/104-' + number + '-text.json.gz', {...text, ga: 104, document}, d => [d.document, d.markup.replace(/<input\b(?=[^>]*\btype=["']hidden["'])[^>]*>/gi, '')]);
            if (saved) report.texts++;
          }
        }
      } catch (e) {
        report.failures.push({number, error: e.message});
      }
    }
  }));

  // 4. Catalog: keep every bill already saved; add new bills that were saved now.
  writes: {
  if (NEW_ONLY && !accepted.size) {
    // Nothing new: leave every file as it is, so there is nothing to commit or deploy.
    report.finishedAt = new Date().toISOString();
    console.log('No new bills · checked', listed.length, 'ranges · failures', report.failures.length);
    if (report.failures.length) process.exitCode = 1;
    break writes;
  }
  const read = new Set(listed.map(r => r.type + ':' + r.first));
  const fresh = listed.map(r => ({...r, bills: r.bills.filter(([n]) => oldRows.has(r.type + pad(n)) || accepted.has(r.type + pad(n)))}));
  // A quick check keeps the older ranges it did not read exactly as saved.
  const ranges = [...fresh, ...(NEW_ONLY ? catalog.ranges.filter(r => !read.has(r.type + ':' + r.first)) : [])]
    .filter(r => r.bills.length).sort((a, b) => types.indexOf(a.type) - types.indexOf(b.type) || a.first - b.first);
  const kept = new Set(ranges.flatMap(r => r.bills.map(([n]) => r.type + pad(n))));
  for (const number of oldRows.keys()) if (!kept.has(number)) throw Error('A saved bill disappeared from ILGA\'s listing: ' + number);
  await writeFile('web/classic/bill-index-data.mjs', 'export default ' + JSON.stringify({version: 1, gaId: '18', sessionId: '114', ranges}) + ';\n');
  await writeFile('web/classic/sponsor-index-data.mjs', 'export default ' + JSON.stringify({version: 1, gaId: '18', sessionId: '114', strings, records}) + ';\n');

  // The page's built-in range list, so a first visit shows the newest ranges.
  const html = await readFile('web/classic/index.html', 'utf8');
  const seed = {version: 1, ga: '104', sessionId: '114', officialUrl: index.officialUrl, retrievedAt: index.retrievedAt,
    groups: types.map(t => ({type: t, label: groups.get(t).label, ranges: groups.get(t).ranges}))};
  // The seed and the page's ready-made range list are written together; a list left
  // behind once hid every bill filed after it was made.
  const next = writeLegislationSeed(html, seed);
  if (next !== html) await writeFile('web/classic/index.html', next);

  report.finishedAt = new Date().toISOString();
  console.log('New bills', report.newBills.length, '· re-checked', report.refreshed, '· texts saved', report.texts, '· failures', report.failures.length);
  // ILGA often answers a few requests with 502; those bills keep their saved copy and
  // are retried tomorrow. Only widespread failure marks the run as failed.
  if (report.failures.length > Math.max(25, work.length / 20)) process.exitCode = 1;
  }
} finally {
  await writeFile(process.env.REFRESH_REPORT || 'refresh-report.json', JSON.stringify(report, null, 1) + '\n');
  feed.kill('SIGTERM');
}
