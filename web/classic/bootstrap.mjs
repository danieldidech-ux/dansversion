import {currentAssembly,currentSource} from './assembly-lifecycle.mjs';
import {registerAssembly} from './assemblies.mjs';
import {apiBase} from './api-url.mjs';
if(currentAssembly()>104){const edition=document.querySelector('.mast-edition');edition.firstElementChild.textContent='105th General Assembly';edition.lastElementChild.textContent='2027–2028';delete document.documentElement.dataset.handover;}
const p=new URLSearchParams(location.search),current=currentAssembly(),view=p.get('view');
const savedRecords=['journals','transcripts'].includes(view)&&Number(p.get('ga'))===104;
const generic=['archive','assemblies'].includes(view)||current>104&&!savedRecords&&!['media','statutes','constitution','publicact'].includes(view);
async function start(){
 if(!generic){await import('./classic.mjs');if(current>104&&!['journals','transcripts'].includes(view)){
  const edition=document.querySelector('.mast-edition');edition.firstElementChild.textContent=current+'th General Assembly';edition.lastElementChild.textContent='2027–2028';
  document.querySelector('.searchbox h2').textContent='Search the '+current+'th General Assembly';
  const numberForm=document.getElementById('numberform');numberForm.onsubmit=e=>{e.preventDefault();const m=document.getElementById('number').value.trim().toUpperCase().match(/^(SB|HB|SR|HR|SJR|HJR|SJRCA|HJRCA|EO|JSR|AM)\s*0*(\d+)$/);if(!m){document.getElementById('hint').textContent='Enter a bill number, such as SB 1999.';return;}location.assign('?'+new URLSearchParams({view:'bill',type:m[1],number:Number(m[2])}));};
  document.getElementById('keyword').closest('form').onsubmit=e=>{e.preventDefault();location.assign('?'+new URLSearchParams({view:'archive',ga:current,source:'/Search?'+new URLSearchParams({q:document.getElementById('keyword').value})}));};
 }return;}
 for(const id of ['home','bill','bills','members','statutes','acts','constitution'])document.getElementById(id).hidden=true;
 const root=document.getElementById('chamberPage');root.hidden=false;
 const title=root.querySelector('h1'),body=root.querySelector('.chamber-content');body.classList.add('archive-content');body.replaceChildren();
 let context;
 if(current>104&&(!['archive','assemblies'].includes(view)||Number(p.get('ga'))===current)){
  title.textContent=current+'th General Assembly (2027–2028)';
  const r=await fetch(apiBase+'assembly-context',{signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('The new assembly’s directory is temporarily unavailable.');context=await r.json();
  if(context.number!==current||!context.ready)throw Error('ILGA has not yet published the new assembly’s directory.');registerAssembly(context);
 }
 if(!['archive','assemblies'].includes(view)){p.set('source',currentSource(p,context));p.set('view','archive');p.set('ga',current);history.replaceState(history.state,'','?'+p);}
 const {mountArchives}=await import('./archives.mjs');await mountArchives(root,p);
}
start().catch(e=>{const root=document.getElementById('chamberPage');root.hidden=false;root.querySelector('h1').textContent=current>104?'105th General Assembly (2027–2028)':'Historical records';const body=root.querySelector('.chamber-content');body.classList.add('archive-content');body.replaceChildren();const note=document.createElement('p');note.textContent=e.message;const retry=document.createElement('button');retry.textContent='Retry';retry.onclick=()=>location.reload();const archive=document.createElement('a');archive.href='?view=assemblies';archive.textContent='Browse previous assemblies';body.append(note,retry,' · ',archive);});
// Tabs left open across the handover must not continue presenting the 104th as current.
if(current===104){const deadline=Date.parse('2027-01-13T18:00:00Z');const check=()=>{if(Date.now()>=deadline&&!['archive','assemblies'].includes(view))location.reload();};document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});setInterval(check,30000);}
