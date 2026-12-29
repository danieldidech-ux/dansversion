import {assemblyFor} from './assemblies.mjs';
import {currentAssembly} from './assembly-lifecycle.mjs';
import {billUrl} from './bill-url.mjs';
const node=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const link=(text,href)=>Object.assign(node('a',text),{href});
const href=(ga,chamber,kind,id)=>'?'+new URLSearchParams({view:kind.toLowerCase(),ga,chamber,...(id?{id}:{})});
const local=file=>new URL('./records/'+file,import.meta.url).href;
const clean=s=>(s||'').replace(/\s+/g,' ').trim();
function copy(out,source){
 for(const child of source.childNodes){
  if(child.nodeType===Node.TEXT_NODE){out.append(child.textContent);continue;}
  if(child.nodeType!==Node.ELEMENT_NODE||child.matches('script,style,iframe,object,embed,form,input,button,svg,link,meta'))continue;
  const tag=child.tagName.toLowerCase(),allowed=['p','div','span','br','b','strong','em','i','u','s','strike','del','ins','sup','sub','pre','table','thead','tbody','tfoot','tr','td','th','ul','ol','li','h1','h2','h3','h4','hr','center'];
  const el=node(allowed.includes(tag)?tag:'span');
  if(['td','th'].includes(tag))for(const attr of ['colspan','rowspan'])if(/^\d{1,3}$/.test(child.getAttribute(attr)||''))el.setAttribute(attr,child.getAttribute(attr));
  copy(el,child);out.append(el);
 }
}
// A bill page's link into a saved transcript: only the pages where the bill was taken up,
// with the pages around them one press away. Text, because phones open a PDF at its first page.
async function debatePages(body,d,ga,params){
 const number=v=>/^\d{1,4}$/.test(v||'')?Number(v):0;
 const response=await fetch(local('text/'+d.id+'.json.gz'));if(!response.ok)throw Error('Transcript text unavailable');
 const saved=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
 if(saved.id!==d.id||!Array.isArray(saved.pages))throw Error('Transcript text mismatch');
 const total=saved.pages.length,first=Math.min(Math.max(1,number(params.get('page'))),total),last=Math.min(Math.max(first,number(params.get('to'))),total);
 const [turn,offset]=(/^\d+\.\d+$/.test(params.get('at')||'')?params.get('at'):'0.0').split('.').map(Number);
 const bill=(params.get('bill')||'').match(/^([A-Z]{2,5})(\d{1,5})$/),name=bill?bill[1]+' '+bill[2]:'';
 const article=node('article');article.className='debate-text';let start=null,from=first,to=last;
 function paragraph(who,text,faded){const p=node('p');if(who)p.append(node('strong',who+': '));p.append(text);if(faded)p.className='debate-before';return p;}
 function page(n){
  const part=node('section');part.append(Object.assign(node('div','Page '+n),{className:'debate-page'}));
  saved.pages[n-1].forEach(([who,text],i)=>{
   const called=name&&n===first&&i===turn&&offset<text.length;
   if(called){if(offset)part.append(paragraph(who,text.slice(0,offset),true));start=node('div',name+' is taken up here');start.className='debate-start';start.append(node('span',saved.chamber+', '+d.label));part.append(start,paragraph(who,text.slice(offset)));}
   else part.append(paragraph(who,text,name&&n===first&&i<turn));
  });return part;
 }
 const earlier=node('button'),later=node('button');
 for(const b of [earlier,later]){b.type='button';b.className='debate-more';}
 function buttons(){earlier.hidden=from<=1;later.hidden=to>=total;earlier.textContent='Show page '+(from-1);later.textContent='Show page '+(to+1);}
 earlier.onclick=()=>{const height=document.documentElement.scrollHeight;article.prepend(page(--from));buttons();scrollBy(0,document.documentElement.scrollHeight-height);};
 later.onclick=()=>{article.append(page(++to));buttons();};
 for(let n=from;n<=to;n++)article.append(page(n));buttons();
 body.append(earlier,article,later);
 // Coming back to this page keeps the reader's place instead.
 if(start&&!history.state?.debateSeen){start.scrollIntoView();history.replaceState({...history.state,debateSeen:true},'');}
 return total;
}
export async function mountRecords(root,params){
 const ga=Number(params.get('ga')||currentAssembly()),chamber=params.get('chamber')==='Senate'?'Senate':'House',kind=params.get('view')==='transcripts'?'Transcripts':'Journals';
 const body=root.querySelector('.chamber-content'),nav=root.querySelector('nav'),status=root.querySelector('[role=status]'),title=root.querySelector('h1');
 body.classList.add('record-content');body.replaceChildren();nav.replaceChildren();status.replaceChildren();
 title.textContent=chamber+' '+kind;document.title=title.textContent+' · OGILGA';
 const home=ga===currentAssembly()?'./':'?'+new URLSearchParams({view:'archive',ga});
 const assembly=assemblyFor(ga);
 if(ga<currentAssembly()&&assembly){
  document.documentElement.dataset.archive=String(ga);
  const edition=document.querySelector('.mast-edition');edition.replaceChildren(node('span',assembly.label.replace(/ \(.*/,'')),node('span',assembly.years+' · Historical'));
  if(!document.querySelector('.archive-warning')){const warning=node('div');warning.className='archive-warning';warning.setAttribute('role','note');warning.append(node('strong','Historical archive · '+assembly.label),link('Go to the current assembly','./'));document.querySelector('.mast').after(warning);}
 }
 nav.append(link(ga===currentAssembly()?'Home':'Assembly home',home),' / ',link('Change assembly','?view=assemblies'));
 try{
  if(!Number.isInteger(ga)||ga<77||ga>currentAssembly())throw Error('Invalid assembly');
  const r=await fetch(local(ga+'-'+chamber+'-'+kind+'.json'));
  if(!r.ok)throw Error('Directory unavailable');
  const data=await r.json();
  if(data.ga!==ga||data.chamber!==chamber||data.kind!==kind||!Array.isArray(data.documents))throw Error('Directory mismatch');
  const subtitle=node('p',assembly?.label||ga+'th General Assembly');subtitle.className='record-assembly';body.append(subtitle);
  const id=params.get('id'),documents=data.documents;
  if(id){
   const pos=documents.findIndex(d=>d.id===id),d=documents[pos];if(!d)throw Error('Document unavailable');
   const back=link('Back to '+chamber.toLowerCase()+' '+kind.toLowerCase(),href(ga,chamber,kind));nav.append(' / ',back);
   const heading=node('h2',d.label);heading.className='bar';body.append(heading);
   if(!/^files\/[a-f0-9]{64}\.(?:pdf|json\.gz)$/.test(d.file||''))throw Error('Saved document unavailable');
   const source=local(d.file),tools=node('p');tools.className='record-tools';
   const bill=(params.get('bill')||'').match(/^([A-Z]{2,5})(\d{1,5})$/),asked=params.has('page')&&d.file.endsWith('.pdf')&&kind==='Transcripts';
   if(bill&&billUrl(bill[1],bill[2])){
    const official='/Legislation/BillStatus?'+new URLSearchParams({DocNum:bill[2],DocTypeID:bill[1],GAID:assembly?.id,SessionID:assembly?.regularSession||114});
    nav.append(' / ',link('Back to '+bill[1]+' '+bill[2],ga===currentAssembly()?billUrl(bill[1],bill[2]):'?'+new URLSearchParams({view:'archive',ga,source:official})));
   }
   if(asked){
    tools.append(link('Official transcript (PDF)',source+'#page='+(Number(params.get('page'))||1)),' · ',link('Whole transcript',href(ga,chamber,kind,id)));body.append(tools);
    await debatePages(body,d,ga,params);
   }else if(d.file.endsWith('.pdf')){
    const download=link('Download PDF',source);download.download=chamber+'-'+kind+'-'+ga+'-'+id.slice(0,10)+'.pdf';
    tools.append(link('Open saved PDF',source),' · ',download);
    const frame=node('iframe');frame.className='record-document';frame.title=chamber+' '+kind+' — '+d.label;frame.src=source;body.append(tools,frame);
   }else{
    const response=await fetch(source);if(!response.ok)throw Error('Saved document unavailable');
    const stream=response.body.pipeThrough(new DecompressionStream('gzip')),saved=await new Response(stream).json(),template=document.createElement('template');template.innerHTML=saved.markup;
    const text=node('article');text.className='record-text';copy(text,template.content);body.append(text);
   }
   const paging=node('nav');paging.className='record-paging';paging.setAttribute('aria-label','Adjacent records');
   if(documents[pos+1])paging.append(link('Earlier record',href(ga,chamber,kind,documents[pos+1].id)));
   if(documents[pos-1])paging.append(link('Later record',href(ga,chamber,kind,documents[pos-1].id)));
   body.append(paging);
  }else{
   const controls=node('div');controls.className='archive-controls';
   const label=node('label','Find a record '),filter=node('input');filter.type='search';filter.placeholder='Date, legislative day or session';filter.id='record-filter';label.htmlFor=filter.id;
   const count=node('span');count.setAttribute('role','status');controls.append(label,filter,count);body.append(controls);
   const table=node('table');table.className='record-list';const head=table.createTHead().insertRow();head.append(node('th','Session record'),node('th','Document'));
   const rows=table.createTBody();body.append(table);
   filter.value=history.state?.recordFilter||'';
   function draw(){
    const q=filter.value.toLowerCase(),found=documents.filter(d=>d.label.toLowerCase().includes(q));
    rows.replaceChildren();for(const d of found){const row=rows.insertRow();row.insertCell().append(link(d.label,href(ga,chamber,kind,d.id)));row.insertCell().textContent=d.file?.endsWith('.pdf')?'PDF':'Text';}
    count.textContent=found.length+' record'+(found.length===1?'':'s');
    history.replaceState({...history.state,recordFilter:filter.value},'');
   }
   filter.oninput=draw;draw();
   if(!documents.length)body.append(node('p','No '+kind.toLowerCase()+' are listed for this assembly.'));
  }
  const sourceNote=node('p');sourceNote.className='record-source';sourceNote.append(link('Official ILGA source',id?documents.find(d=>d.id===id).source:data.source));body.append(sourceNote);
 }catch{
  const retry=node('button','Retry');retry.type='button';retry.onclick=()=>location.reload();
  status.replaceChildren('This saved '+kind.toLowerCase()+' record is temporarily unavailable. ',retry);
 }
}
