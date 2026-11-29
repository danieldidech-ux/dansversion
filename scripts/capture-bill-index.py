import json,time,re,urllib.request,urllib.parse,concurrent.futures
from pathlib import Path
seed=json.loads(re.search(r'<script type="application/json" id="legislation-seed">(.*?)</script>',Path('web/classic/index.html').read_text(),re.S).group(1))
tasks=[(g['type'],a,b) for g in seed['groups'] for a,b in g['ranges']]
folder=Path('web/classic/bill-index');folder.mkdir(exist_ok=True)
def fetch(task):
    kind,first,last=task
    dest=folder/f'{kind}-{first}.json'
    if dest.exists() and time.time()-dest.stat().st_mtime<3600:return json.loads(dest.read_text())
    source_first,source_last=(1030499,1030602) if kind=='AM' and 1030499<=first<=1030602 else (first,last)
    url='https://dansversion-legislative-feed.onrender.com/classic/api/range?'+urllib.parse.urlencode(dict(type=kind,number=first,first=source_first,last=source_last))
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url,timeout=60) as response:d=json.load(response)
            assert d.get('gaId')=='18' and d.get('sessionId')=='114',d.keys()
            rows=[]
            for item in d['bills']:
                u=urllib.parse.urlparse(item['url']);q=urllib.parse.parse_qs(u.query)
                n=int(item['number'][len(kind):])
                if not first<=n<=last:continue
                canonical=f'https://ilga.gov/Legislation/BillStatus?DocNum={n}&GAID=18&DocTypeID={kind}&LegId={q.get("LegId",[""])[0]}&SessionID=114'
                rows.append([n,item['title'],q['LegId'][0]] if item['url']==canonical else [n,item['title'],item['url']])
            assert rows,'Empty range '+str(task)
            result=dict(type=kind,first=first,last=last,retrievedAt=d['retrievedAt'],bills=rows)
            dest.write_text(json.dumps(result,separators=(',',':'),ensure_ascii=False));return result
        except Exception:
            if attempt==2:raise
            time.sleep(2)
results=[]
with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
    for data in pool.map(fetch,tasks):
        results.append(data)
        if len(results)%10==0:print(f'Captured {len(results)}/{len(tasks)} ranges',flush=True)
# The snapshot contains only rows actually listed by ILGA; no generated bill numbers.
catalog=dict(version=1,gaId='18',sessionId='114',ranges=results)
Path('web/classic/bill-index-data.mjs').write_text('export default '+json.dumps(catalog,separators=(',',':'),ensure_ascii=False)+';\n')
print(f'Complete: {len(results)} ranges, {sum(len(x["bills"]) for x in results)} bills',flush=True)
