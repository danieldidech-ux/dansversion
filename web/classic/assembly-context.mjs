import {currentAssembly,readAssemblyIdentity} from './assembly-lifecycle.mjs';
import {assemblyFor,registerAssembly} from './assemblies.mjs';
let cached=null,pending=null;
export async function assemblyContext(loadPage){
 const number=currentAssembly();if(number===104)return {...assemblyFor(104),regularSession:114,ready:true};
 if(cached&&Date.now()-cached.at<60000)return cached.value;
 if(pending)return pending;
 pending=(async()=>{
  const page=await loadPage('https://www.ilga.gov/ga',true),identity=readAssemblyIdentity(page.html,number);
  // Not published yet: remember that for 30 seconds instead of asking ILGA on every request.
  if(!identity){const value={number,ready:false};cached={at:Date.now()-30000,value};return value;}
  registerAssembly(identity);
  const index=await loadPage('https://www.ilga.gov/Legislation',true,number);
  const declared=[...index.html.matchAll(/<h2[^>]*>([^<]*?)(\d+)th General Assembly/g)].map(m=>Number(m[2]));
  if(!declared.includes(number)||declared.some(n=>n!==number))throw Error('New assembly index mismatch');
  const session=index.html.match(/\/Legislation\/RegularSession\/[A-Z]+\?[^"']*SessionId=(\d+)/i)?.[1];
  const value={...identity,regularSession:session?Number(session):null,ready:true};cached={at:Date.now(),value};return value;
 })().finally(()=>pending=null);return pending;
}
