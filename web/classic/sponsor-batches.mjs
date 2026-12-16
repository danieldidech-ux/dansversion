// Share bounded, completed snapshots across visitors. Partial refreshes never
// replace a snapshot, and only two background requests reach ILGA at once.
import catalog from './bill-index-data.mjs';
import {currentAssembly} from './assembly-lifecycle.mjs';
import {savedSponsor,newestSponsor} from './sponsor-index.mjs';
export function savedSponsorRange(key){
  // The bundled catalog is the 104th's. Never seed another assembly's range from it.
  if(currentAssembly()!==104)return [];
  const [type,start,end]=key.split(':'),first=Number(start),last=Number(end);
  if(!Number.isInteger(last)||last<first||last-first>=100)return [];
  const range=catalog.ranges.find(r=>r.type===type&&r.first===first);
  return (range?.bills||[]).filter(([n])=>n<=last).map(([n,title,source])=>{
    const number=type+String(n).padStart(4,'0');
    const url=/^\d+$/.test(source)?'https://ilga.gov/Legislation/BillStatus?'+new URLSearchParams({DocNum:n,GAID:'18',DocTypeID:type,LegId:source,SessionID:'114'}):source;
    return {number,title,url,...savedSponsor(number)};
  });
}
export function createSponsorBatches(reader,now=Date.now,seed=savedSponsorRange) {
  const jobs=new Map(),waiters=[];let active=0;
  async function summary(url){
    if(active>=2)await new Promise(resolve=>waiters.push(resolve));
    else active++;
    try{return await reader.summary(url);}finally{const next=waiters.shift();if(next)next();else active--;}
  }
  function get(range,source){
    const key=currentAssembly()+'|'+range;
    let job=jobs.get(key);
    if(!job){
      if([...jobs.values()].filter(j=>j.running).length>=8)return {bills:seed(range),pending:true,retryAfter:2000};
      if(jobs.size>=64){const old=[...jobs].find(([,j])=>!j.running);if(old)jobs.delete(old[0]);}
      job={bills:seed(range),finished:0,running:false};jobs.set(key,job);
    }
    if(!job.running&&now()-job.finished>=60000){
      job.running=true;
      job.task=(async()=>{
        const index=await reader.range(source),previous=new Map(job.bills.map(b=>[b.number,b]));
        const bills=index.bills.map(b=>{const saved=newestSponsor(previous.get(b.number),b);return {...b,summary:saved?.summary,...(saved?{retrievedAt:saved.retrievedAt,stale:true}:{})};});
        // An existing full set is safe to show while refreshing in the background.
        if(!job.bills.length&&bills.every(b=>b.summary))job.bills=bills;
        let cursor=0;
        await Promise.all(Array.from({length:2},async()=>{while(cursor<bills.length){const b=bills[cursor++];try{const data=await summary(b.url);if(data.summary&&newestSponsor(b,data)===data){b.summary=data.summary;b.retrievedAt=data.retrievedAt;b.stale=!!data.stale;}}catch{b.failed=true;}}}));
        job.bills=bills;job.error=bills.some(b=>!b.summary);
      })().catch(()=>{job.error=true;}).finally(()=>{job.running=false;job.finished=now();});
    }
    return {bills:job.bills,pending:job.running,error:!!job.error,retryAfter:1000};
  }
  return {get,peek:range=>jobs.get(currentAssembly()+'|'+range)?.bills||seed(range)};
}

