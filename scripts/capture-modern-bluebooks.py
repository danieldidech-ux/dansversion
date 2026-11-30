"""Preserve exact PDF pages plus readable previews from official electronic editions."""
import datetime,hashlib,json,pathlib,subprocess,concurrent.futures
import fitz
ROOT=pathlib.Path(__file__).resolve().parents[1];OUT=ROOT/'web/classic/bluebooks';CACHE=pathlib.Path('/tmp/ogilga-modern-pdf-capture');CACHE.mkdir(exist_ok=True)
SOURCES=[
 {'ga':95,'edition':'2007–2008','record':242398,'file':571895,'first':49,'last':137},
 {'ga':96,'edition':'2009–2010','record':242411,'file':571902,'first':43,'last':129},
 {'ga':97,'edition':'2011–2012','record':242400,'file':571896,'first':45,'last':132},
 {'ga':98,'edition':'2013–2014','record':304465,'file':666683,'first':41,'last':131},
 {'ga':100,'edition':'2017–2018','record':304451,'file':666675,'first':47,'last':134},
]
def run(b):
 ga=b['ga'];saved=OUT/(str(ga)+'-book.json')
 if saved.exists():
  book=json.loads(saved.read_text());pages=book.get('pages',[])
  if len(pages)==b['last']-b['first']+1 and all((OUT/p[k]).exists() and hashlib.sha256((OUT/p[k]).read_bytes()).hexdigest()==p[h] for p in pages for k,h in [('image','sha256'),('pdf','pdfSha256')]):
   print('Verified existing preserved edition',ga,flush=True)
   return {k:v for k,v in book.items()if k!='pages'}|{'pageCount':len(pages),'bytes':sum(p['bytes']+p['pdfBytes']for p in pages)}
 download='https://oa-isla.libnova.com/file/'+str(b['file'])+'/content';source='https://oa-isla.libnova.com/view/'+str(b['record'])+'/illinois-blue-book';f=CACHE/(str(ga)+'.pdf')
 if not f.exists():subprocess.run(['curl','-fsSL','--retry','3','--retry-all-errors','--max-time','600',download,'-o',str(f)],check=True)
 d=fitz.open(f);assert len(d)>=b['last'];folder=OUT/'pages'/str(ga);folder.mkdir(parents=True,exist_ok=True);pages=[]
 for n in range(b['first'],b['last']+1):
  p=d[n-1];pid=str(n);text=p.get_text();img=folder/(pid+'.jpg');pdf=folder/(pid+'.pdf')
  p.get_pixmap(dpi=140,alpha=False).save(img,jpg_quality=90)
  single=fitz.open();single.insert_pdf(d,from_page=n-1,to_page=n-1);single.save(pdf,garbage=4,deflate=True);single.close()
  r={'id':pid,'label':'PDF page '+pid,'section':'Illinois Legislature','text':text,'image':f'pages/{ga}/{pid}.jpg','pdf':f'pages/{ga}/{pid}.pdf','source':source+'?search_page='+pid,'downloadSource':download+'#page='+pid,'sha256':hashlib.sha256(img.read_bytes()).hexdigest(),'pdfSha256':hashlib.sha256(pdf.read_bytes()).hexdigest(),'bytes':img.stat().st_size,'pdfBytes':pdf.stat().st_size}
  (folder/(pid+'.json')).write_text(json.dumps(r,ensure_ascii=False)+'\n');pages.append(r)
 book={'ga':ga,'edition':b['edition'],'pages':pages,'source':source,'publisher':'Illinois Secretary of State','repository':'Illinois State Library · Electronic Documents of Illinois','coverage':'As published in the '+b['edition']+' Illinois Blue Book. Later membership changes may not be reflected.','preservedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sourceSha256':hashlib.sha256(f.read_bytes()).hexdigest()}
 (OUT/(str(ga)+'-book.json')).write_text(json.dumps(book,ensure_ascii=False)+'\n');print('Preserved',ga,len(pages),'exact PDF pages and previews',flush=True)
 return {k:v for k,v in book.items()if k!='pages'}|{'pageCount':len(pages),'bytes':sum(p['bytes']+p['pdfBytes']for p in pages)}
with concurrent.futures.ThreadPoolExecutor(max_workers=2)as pool:catalog=list(pool.map(run,SOURCES))
(OUT/'modern-catalog.json').write_text(json.dumps(catalog,ensure_ascii=False,indent=2)+'\n')
