import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {currentAssembly} from '../web/classic/assembly-lifecycle.mjs';
import {scheduleName,validSchedule} from '../web/classic/schedule-data.mjs';
const base=new URL('/classic/api/chamber',process.env.PUBLIC_FEED_ORIGIN);
for(const chamber of ['House','Senate']){
 for(const tab of ['','legislation']){
  const name=scheduleName(chamber,tab);
  const url=new URL(base);url.search=new URLSearchParams({view:'schedules',chamber,...(tab?{tab}:{})});
  let data;
  for(const source of [url,new URL(name,'https://ogilga.net/')]){
   try{
    const response=await fetch(source,{signal:AbortSignal.timeout(60000)});
    if(!response.ok)throw Error('HTTP '+response.status);
    const value=await response.json();
    const candidate=source===url?{...value,ga:currentAssembly()}:value;
    if(!validSchedule(candidate,chamber,tab))throw Error('Invalid schedule');
    // Never carry a stale copy forward indefinitely from the previous deploy.
    if(source!==url&&Date.now()-Date.parse(candidate.retrievedAt)>7*86400000)throw Error('Previous copy is more than 7 days old');
    data=candidate;break;
   }catch(error){console.warn(name+': '+error.message);}
  }
  // A schedule outage must not block publishing the rest of the site. Without a saved
  // copy the page simply loads the schedule live, as it does for a first visitor.
  if(!data){console.warn('No saved copy published for '+name+'; the page will load it live.');continue;}
  await writeFile(resolve('dist-ogilga',name),JSON.stringify(data));
  console.log('Saved '+name+' checked '+data.retrievedAt);
 }
}
