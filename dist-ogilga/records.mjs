import {assemblyFor} from './assemblies.mjs?v=78045a51d3cf';
import {currentAssembly} from './assembly-lifecycle.mjs?v=78045a51d3cf';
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
   if(d.file.endsWith('.pdf')){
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
