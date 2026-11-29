"""Capture official sponsor snapshots; resume completed ranges after interruption."""
import json,time,urllib.request,urllib.parse,concurrent.futures
from pathlib import Path
catalog=json.loads(Path('web/classic/bill-index-data.mjs').read_text().removeprefix('export default ').strip().removesuffix(';'))
cache=Path('work-sponsor-capture');cache.mkdir(exist_ok=True)
# Start with the reported range; the remaining ranges use the same path.
tasks=sorted(catalog['ranges'],key=lambda r:0 if (r['type'],r['first'])==('HB',1001) else 1)
def capture(r):
    kind,first,last=r['type'],r['first'],r['last'];dest=cache/f'{kind}-{first}.json'
    if dest.exists() and time.time()-dest.stat().st_mtime<3600:return json.loads(dest.read_text())
    if kind=='AM' and 1030499<=first<=1030602:
        rows=[]
        for n,title,source in r['bills']:
            query=urllib.parse.urlencode(dict(type=kind,number=n,first=1030499,last=1030602))
            for attempt in range(3):
                try:
                    with urllib.request.urlopen('https://dansversion-legislative-feed.onrender.com/classic/api/sponsors?'+query,timeout=35) as response:d=json.load(response)
                    assert d.get('summary',{}).get('complete') and d.get('retrievedAt')
                    rows.append(dict(number=kind+str(n).zfill(4),title=title,summary=d['summary'],retrievedAt=d['retrievedAt']))
                    break
                except Exception:
                    if attempt==2:raise
                    time.sleep(3)
        result=dict(type=kind,first=first,last=last,bills=rows)
        dest.write_text(json.dumps(result,separators=(',',':'),ensure_ascii=False))
        print(f"Captured {kind} {first}-{last}: {len(rows)} sponsor records",flush=True)
        return result
    query=urllib.parse.urlencode(dict(type=kind,first=first,last=last))
    url='https://dansversion-legislative-feed.onrender.com/classic/api/range-sponsors?'+query
    start=time.monotonic();last_error=''
    while time.monotonic()-start<900:
        try:
            with urllib.request.urlopen(url,timeout=35) as response:d=json.load(response)
            if not d['pending']:
                rows=[b for b in d['bills'] if b.get('summary',{}).get('complete') and b.get('retrievedAt')]
                expected={kind+str(b[0]).zfill(4) for b in r['bills']}
                got={b['number'] for b in rows}
                if expected<=got:
                    result=dict(type=kind,first=first,last=last,bills=rows)
                    dest.write_text(json.dumps(result,separators=(',',':'),ensure_ascii=False))
                    print(f"Captured {kind} {first}-{last}: {len(rows)} sponsor records",flush=True)
                    return result
                last_error=f'missing {len(expected-got)} of {len(expected)}'
                # A failed individual fetch may be retried by the next batch refresh.
        except Exception as e:last_error=str(e)
        time.sleep(3)
    raise RuntimeError(f'{kind} {first}-{last}: {last_error}')
results=[]
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    for r in pool.map(capture,tasks):results.append(r)
# Deduplicate repeated names and timestamps. Keep exactly the observed values.
strings=[''];positions={'':0}
def intern(value):
    value=str(value or '')
    if value not in positions:positions[value]=len(strings);strings.append(value)
    return positions[value]
records={}
for r in results:
    for b in r['bills']:
        s=b['summary'];records[b['number']]=[intern(s.get('senateSponsor')),intern(s.get('houseSponsor')),intern(s.get('senateSponsorId')),intern(s.get('houseSponsorId')),intern(s.get('billStatus')),bool(s.get('bothChambers')),intern(b['retrievedAt'])]
data=dict(version=1,gaId='18',sessionId='114',strings=strings,records=records)
Path('web/classic/sponsor-index-data.mjs').write_text('export default '+json.dumps(data,separators=(',',':'),ensure_ascii=False)+';\n')
print(f'Complete: {len(records)} verified sponsor records',flush=True)
