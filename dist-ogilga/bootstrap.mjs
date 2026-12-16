import {currentAssembly,currentSource} from './assembly-lifecycle.mjs?v=78045a51d3cf';
import {registerAssembly} from './assemblies.mjs?v=78045a51d3cf';
import {apiBase} from './api-url.mjs?v=78045a51d3cf';
// index.html relabels the page for the 105th before first paint.
const p=new URLSearchParams(location.search),current=currentAssembly(),view=p.get('view');
const savedRecords=['journals','transcripts'].includes(view)&&Number(p.get('ga'))===104;
// The native reader serves the current assembly. The archive reader serves earlier assemblies,
// and the current assembly's journals and transcripts until saved copies exist.
const generic=['archive','assemblies'].includes(view)||current>104&&['journals','transcripts'].includes(view)&&!savedRecords;
async function start(){
 if(!generic){await import('./classic.mjs?v=78045a51d3cf');return;}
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
 const {mountArchives}=await import('./archives.mjs?v=78045a51d3cf');await mountArchives(root,p);
}
start().catch(e=>{const root=document.getElementById('chamberPage');root.hidden=false;root.querySelector('h1').textContent=current>104?'105th General Assembly (2027–2028)':'Historical records';const body=root.querySelector('.chamber-content');body.classList.add('archive-content');body.replaceChildren();const note=document.createElement('p');note.textContent=e.message;const retry=document.createElement('button');retry.textContent='Retry';retry.onclick=()=>location.reload();const archive=document.createElement('a');archive.href='?view=assemblies';archive.textContent='Browse previous assemblies';body.append(note,retry,' · ',archive);});
// Tabs left open across the handover must not continue presenting the 104th as current.
if(current===104){const deadline=Date.parse('2027-01-13T18:00:00Z');const check=()=>{if(Date.now()>=deadline&&!['archive','assemblies'].includes(view))location.reload();};document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});setInterval(check,30000);}
