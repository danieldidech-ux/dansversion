import {currentCookie} from './web/classic/archive-source.mjs';
import {largeLegalText} from './upstream-limits.mjs';
import {currentAssembly,historicalAssembly,inSession,savedBillsAssembly} from './web/classic/assembly-lifecycle.mjs';
import {decodeHtml} from './html-decoder.mjs';
import { serveClassic } from './web/classic/serve.mjs';
import { createReader, officialUrl } from './reader.mjs';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { X509Certificate, timingSafeEqual } from 'node:crypto';
import { rootCertificates, setDefaultCACertificates } from 'node:tls';

const pem = readFileSync(new URL('./sectigo-ovr40.pem', import.meta.url), 'utf8');
const issuer = new X509Certificate(pem);
if (!issuer.ca || Date.now() < Date.parse(issuer.validFrom) || Date.now() > Date.parse(issuer.validTo) || !rootCertificates.some((rootPem) => {
  const root = new X509Certificate(rootPem);
  return root.subject === issuer.issuer && issuer.verify(root.publicKey);
})) throw new Error('Unverified ILGA intermediate');
setDefaultCACertificates([...rootCertificates, pem]);
const token = process.env.ILGA_FEED_TOKEN;
if (!token || token.length < 32) throw new Error('ILGA_FEED_TOKEN must be configured');
const pages = new Map();
const inflight = new Map();
const queue = [];
const PAGE_BYTES = 24 * 1024 * 1024;
const STALE_OK_MS = 10 * 60 * 1000;
const telemetry = {upstream: 0, maxQueueWaitMs: 0, lastUpstreamMs: null};
let bytes = 0, active = 0;
async function limited(work) {
  const started = Date.now();
  const signal = AbortSignal.timeout(15000);
  if (active >= 4) {
    if (queue.length >= 64) throw new Error('Fetch queue full');
    await new Promise((resolve, reject) => {
      const admit = () => {
        signal.removeEventListener('abort', cancel);
        resolve();
      };
      const cancel = () => {
        const pos = queue.indexOf(admit);
        if (pos >= 0) queue.splice(pos, 1);
        reject(signal.reason);
      };
      queue.push(admit);
      signal.addEventListener('abort', cancel, {once: true});
    });
  } else active++;
  const fetched = Date.now();
  telemetry.maxQueueWaitMs = Math.max(telemetry.maxQueueWaitMs, fetched - started);
  telemetry.upstream++;
  try { return await work(signal); }
  finally {
    telemetry.lastUpstreamMs = Date.now() - fetched;
    const next = queue.shift();
    if (next) next();
    else active--;
  }
}
async function fetchUpstream(value, assembly) {
  return limited(async (signal) => {
    let url = officialUrl(value);
    for (let i = 0; i < 5; i++) {
      const response = await fetch(url, { redirect: 'manual', signal, headers: { accept: 'text/html', 'user-agent': 'DansVersion-ILGA-Feed/1.0', 'cache-control': 'no-cache', ...(currentCookie(assembly||currentAssembly())?{cookie:currentCookie(assembly||currentAssembly())}:{}), ...(assembly&&url.pathname==='/API/Search/Results'?{'X-Requested-With':'XMLHttpRequest',referer:'https://www.ilga.gov/Search'}:{}) } });
      if ([301,302,303,307,308].includes(response.status)) {
        const location = response.headers.get('location');
        await response.body?.cancel();
        if (!location) throw new Error('Invalid ILGA redirect');
        url = officialUrl(new URL(location, url).href); continue;
      }
      if (!response.ok) { await response.body?.cancel(); throw new Error(`ILGA HTTP ${response.status}`); }
      if (!(response.headers.get('content-type')?.includes('text/html')||(assembly&&url.pathname==='/API/Search/Results'&&response.headers.get('content-type')?.includes('json')))) { await response.body?.cancel(); throw new Error('ILGA did not return HTML'); }
      const html = decodeHtml(await response.arrayBuffer(),response.headers.get('content-type'));
      if (html.length > (largeLegalText(url.pathname)?64*1024*1024:6000000) || /<title>[^<]* - Error<\/title>/i.test(html)) throw new Error('Invalid ILGA page');
      return { html, officialUrl: url.href, retrievedAt: new Date().toISOString() };
    }
    throw new Error('Too many ILGA redirects');
  });
}
// Large statute documents are serialized to bound memory while other records remain responsive.
let statuteTail=Promise.resolve(),statutePending=0;
async function upstream(value,assembly){
  if(!largeLegalText(officialUrl(value).pathname))return fetchUpstream(value,assembly);
  if(statutePending>=8)throw Error('Statute refresh queue full');
  statutePending++;
  const task=statuteTail.then(()=>fetchUpstream(value,assembly));statuteTail=task.catch(()=>{});
  return task.finally(()=>statutePending--);
}
async function page(url, fresh = false, assembly = null) {
  url = officialUrl(url).href;
  const cacheKey=(assembly||currentAssembly())+'|'+url;
  const cached = pages.get(cacheKey)?.result;
  const age = cached ? Date.now() - Date.parse(cached.retrievedAt) : Infinity;
  if (!fresh && age < (assembly&&historicalAssembly(assembly)?86400000:60000)) return cached;
  const key = `page:${cacheKey}`;
  // A copy up to 10 minutes old is answered at once while a refresh runs in the
  // background. Its retrievedAt stays the real check time, so pages label it honestly.
  if (!fresh && age < STALE_OK_MS) {
    if (!inflight.has(key)) void refreshPage(url, assembly, cacheKey, key).catch(() => {});
    return cached;
  }
  if (inflight.has(key)) return inflight.get(key);
  return refreshPage(url, assembly, cacheKey, key);
}
function refreshPage(url, assembly, cacheKey, key) {
  const pending = upstream(url,assembly).then((result) => {
    bytes -= pages.get(cacheKey)?.size || 0;
    pages.delete(cacheKey);
    const size = Buffer.byteLength(result.html);
    pages.set(cacheKey, {result,size});
    bytes += size;
    while (bytes > PAGE_BYTES || pages.size > 500) {
      const key = pages.keys().next().value;
      bytes -= pages.get(key).size;
      pages.delete(key);
    }
    return result;
  }).finally(() => inflight.delete(key));
  inflight.set(key, pending); return pending;
}
const reader = createReader(page);
async function fullRange(url, force) {
  const index = await reader.range(url, force);
  let next = 0;
  // Leave at least one upstream slot for a bill opened interactively.
  async function enrich() {
    while (next < index.bills.length) {
      const row = index.bills[next++];
      try {
        const detail = await reader.summary(row.url, force);
        Object.assign(row, {summary:detail.summary, retrievedAt:detail.retrievedAt,
          title:row.title || detail.summary.subject, stale:detail.stale,
          detailStatus:detail.stale ? 'stale' : detail.complete ? 'verified' : 'partial'});
      } catch {
        row.stale = true;
        row.detailStatus = 'unavailable';
        row.error = 'Details could not be refreshed';
      }
    }
  }
  await Promise.all(Array.from({length: Math.min(2,index.bills.length)},enrich));
  return {...index, complete:index.bills.every(row => row.detailStatus === 'verified')};
}
const send = (res,status,value) => { res.writeHead(status, {'content-type':'application/json','cache-control':'no-store'}); res.end(JSON.stringify(value)); };
const server = createServer(async (req,res) => {
  const path = new URL(req.url, 'http://localhost');
  const host = (req.headers.host || '').split(':')[0].toLowerCase();
  if (['ogilga.net','www.ogilga.net'].includes(host) && !path.pathname.startsWith('/classic')) {
    // The custom domain serves the public reader from its homepage.
    path.pathname = '/classic' + path.pathname;
    return serveClassic(req,res,path,reader,page);
  }
  if (path.pathname === '/classic' || path.pathname.startsWith('/classic/')) return serveClassic(req,res,path,reader,page);
  if (req.method === 'GET' && ['/','/health'].includes(path.pathname)) return send(res,200,{status:'ok'});
  const supplied = Buffer.from(req.headers.authorization || ''), expected = Buffer.from(`Bearer ${token}`);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied,expected)) return send(res,401,{error:'Unauthorized'});
  if (req.method !== 'GET') return send(res,405,{error:'GET required'});
  try {
    const url = path.searchParams.get('url'), fresh = path.searchParams.get('refresh') === '1';
    if (path.pathname === '/range-index') return send(res,200,await reader.range(url,fresh));
    if (path.pathname === '/summary') return send(res,200,await reader.summary(url,fresh));
    if (path.pathname === '/member-service') return send(res,200,await reader.service(url,fresh));
    if (path.pathname === '/members') return send(res,200,await reader.members(path.searchParams.get('chamber'),fresh));
    if (path.pathname === '/range') return send(res,200,await fullRange(url,fresh));
    if (path.pathname === '/status') return send(res,200,{...reader.status(), ...telemetry, queued:queue.length, pageCacheBytes:bytes});
    if (path.pathname === '/page') return send(res,200,await page(url,fresh));
    return send(res,404,{error:'Not found'});
  } catch (error) { return send(res,502,{error:error.message}); }
});
server.listen(Number(process.env.PORT || 10000),'0.0.0.0',() => {
  console.log('ILGA feed ready; certificate verification enabled');
  // Memory starts empty after every restart or deploy. Load the most-used official
  // pages one at a time so the first visitors do not each wait on ILGA.
  if (process.env.WARM_CACHE !== '0') setTimeout(warmCache, 2000);
});
async function warmCache() {
  const started = Date.now(), done = [];
  const steps = [
    ['House members', () => reader.members('House')],
    ['Senate members', () => reader.members('Senate')],
    ['Legislation index', () => page('https://www.ilga.gov/Legislation')],
    ['House schedule', () => page('https://www.ilga.gov/House/Schedules')],
    ['Senate schedule', () => page('https://www.ilga.gov/Senate/Schedules')],
    ['Public Acts', () => reader.publicActs()],
  ];
  for (const [name, step] of steps) {
    try { await step(); done.push(name); } catch {}
  }
  console.log('Warmed', done.length, 'of', steps.length, 'pages in', Date.now() - started, 'ms');
} 
// GitHub's own timer has never started this repository's scheduled workflows,
// so the always-on feed starts them. Needs GITHUB_DISPATCH_TOKEN (a fine-grained
// token limited to Actions on this repository); without it this does nothing.
const dispatchToken = process.env.GITHUB_DISPATCH_TOKEN;
const dispatchRepo = process.env.GITHUB_DISPATCH_REPO || 'danieldidech-ux/dansversion';
const timetable = [
  ['health-check.yml', t => t.getUTCMinutes() === 7 || t.getUTCMinutes() === 37],
  ['preserve-records.yml', t => (t.getUTCHours() === 6 || t.getUTCHours() === 18) && t.getUTCMinutes() === 17],
  ['refresh-bills.yml', t => t.getUTCHours() === 11 && t.getUTCMinutes() === 43],
  // Quick new-bill check: every 15 minutes in session, hourly otherwise, for the assembly
  // whose bills the saved copy covers (refresh-current-bills.mjs): the 104th, then the 105th.
  ['refresh-new-bills.yml', t => savedBillsAssembly(t) && t.getUTCMinutes() % (inSession(t) ? 15 : 60) === 2],
  // Saved copies of ILGA's standing Legislative Reports, which ILGA rewrites through the day.
  ['refresh-reports.yml', t => t.getUTCMinutes() === 22 || inSession(t) && t.getUTCMinutes() === 52],
];
const dispatched = new Set();
async function dispatchDue() {
  const now = new Date(), slot = now.toISOString().slice(0, 16);
  for (const [file, due] of timetable) {
    const key = file + '@' + slot;
    if (!due(now) || dispatched.has(key)) continue;
    dispatched.add(key);
    try {
      const r = await fetch('https://api.github.com/repos/' + dispatchRepo + '/actions/workflows/' + file + '/dispatches', {
        method: 'POST', signal: AbortSignal.timeout(20000),
        headers: {authorization: 'Bearer ' + dispatchToken, accept: 'application/vnd.github+json', 'user-agent': 'OGILGA feed scheduler', 'x-github-api-version': '2022-11-28'},
        body: JSON.stringify({ref: 'main'}),
      });
      console.log('Scheduled', file, r.status === 204 ? 'started' : 'refused (HTTP ' + r.status + ')');
    } catch (e) { console.log('Scheduled', file, 'failed:', e.message); }
  }
  if (dispatched.size > 200) for (const k of [...dispatched].slice(0, 100)) dispatched.delete(k);
}
if (dispatchToken) setInterval(() => void dispatchDue(), 20000).unref();
process.on('SIGTERM', () => server.close(() => process.exit(0)));

