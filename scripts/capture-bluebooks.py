"""Preserve official Blue Book legislative pages; resume without redownloading.
Only publish a book when every source page and checksum has been saved.
"""
import concurrent.futures,datetime,hashlib,json,os,pathlib,subprocess,time
ROOT=pathlib.Path(__file__).resolve().parents[1]
OUT=ROOT/'web/classic/bluebooks'
SOURCES=json.loads((ROOT/'scripts/bluebook-sources.json').read_text())
BASE='https://www.idaillinois.org'

def retrieve(url,path):
 if path.exists() and path.stat().st_size: return path.read_bytes()
 path.parent.mkdir(parents=True,exist_ok=True)
 temp=path.with_suffix(path.suffix+'.part')
 subprocess.run(['curl','-fsSL','--retry','4','--retry-all-errors','--retry-delay','2','--max-time','90',url,'-o',str(temp)],check=True)
 temp.replace(path);return path.read_bytes()

def capture(job):
 ga,page=job;pid=page['id'];folder=OUT/'pages'/str(ga)
 meta=folder/(pid+'.json');img=folder/(pid+'.jpg')
 if meta.exists():
  saved=json.loads(meta.read_text())
  if img.exists() and hashlib.sha256(img.read_bytes()).hexdigest()==saved['sha256']:return saved
 raw=retrieve(BASE+'/digital/api/singleitem/collection/bb/id/'+pid,OUT/'.capture-cache'/(pid+'.json'))
 j=json.loads(raw)
 source=BASE+'/digital/api/collection/bb/id/'+pid+'/download'
 for attempt in range(3):
  data=retrieve(source,img)
  if data.startswith(b'\xff\xd8'):break
  img.unlink()
  if attempt==2:raise ValueError('Not a JPEG: '+pid)
  time.sleep(2)
 record={**page,'text':j.get('text') or '', 'image':f'pages/{ga}/{pid}.jpg','source':BASE+'/digital/collection/bb/id/'+pid+'/', 'downloadSource':source,'sha256':hashlib.sha256(data).hexdigest(),'bytes':len(data)}
 folder.mkdir(parents=True,exist_ok=True);meta.write_text(json.dumps(record,ensure_ascii=False)+'\n');return record

def main():
 selected={int(x)for x in os.environ.get('BLUEBOOK_GAS','').split(',') if x}
 books=[b for b in SOURCES if not selected or b['ga'] in selected]
 total=sum(len(b['pages']) for b in books);done=0;errors=[]
 with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
  futures={pool.submit(capture,(b['ga'],p)):(b['ga'],p['id'])for b in books for p in b['pages']}
  for f in concurrent.futures.as_completed(futures):
   done+=1
   try:f.result()
   except Exception as e:errors.append([*futures[f],str(e)]);print('FAILED',futures[f],e,flush=True)
   if done%50==0:print(f'Preserved {done}/{total} pages; failures: {len(errors)}',flush=True)
 catalog=[]
 for b in SOURCES:
  if not b['pages']:raise ValueError('Empty book '+str(b['ga']))
  records=[]
  for p in b['pages']:
   f=OUT/'pages'/str(b['ga'])/(p['id']+'.json')
   if not f.exists():break
   r=json.loads(f.read_text());img=OUT/r['image']
   if not img.exists() or hashlib.sha256(img.read_bytes()).hexdigest()!=r['sha256']:raise ValueError('Bad checksum '+str(img))
   records.append(r)
  if len(records)!=len(b['pages']):continue
  book={**b,'pages':records,'publisher':'Illinois Secretary of State','repository':'Illinois State Library · Illinois Digital Archives','source':BASE+'/digital/collection/bb/id/'+str(b['bookId'])+'/','coverage':'As published in the '+b['edition']+' Illinois Blue Book. Later membership changes may not be reflected.','preservedAt':datetime.datetime.now(datetime.timezone.utc).isoformat()}
  (OUT/(str(b['ga'])+'-book.json')).write_text(json.dumps(book,ensure_ascii=False)+'\n')
  catalog.append({k:v for k,v in book.items() if k!='pages'}|{'pageCount':len(records),'bytes':sum(r['bytes']for r in records)})
 (OUT/'catalog.json').write_text(json.dumps(catalog,ensure_ascii=False,indent=2)+'\n')
 print('Complete books:',[(b['ga'],b['pageCount'])for b in catalog],flush=True)
 if errors:raise SystemExit('Capture failed: '+json.dumps(errors))
 if len(catalog)!=len(SOURCES) and not selected:raise SystemExit('Incomplete capture')
if __name__=='__main__':main()
