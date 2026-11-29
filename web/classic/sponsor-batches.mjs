// Share bounded, completed snapshots across visitors. Partial refreshes never
// replace a snapshot, and only two background requests reach ILGA at once.
export function createSponsorBatches(reader,now=Date.now) {
  const jobs=new Map(),waiters=[];let active=0;
  async function summary(url){
    if(active>=2)await new Promise(resolve=>waiters.push(resolve));
    else active++;
    try{return await reader.summary(url);}finally{const next=waiters.shift();if(next)next();else active--;}
  }
  function get(key,source){
    let job=jobs.get(key);
    if(!job){
      if([...jobs.values()].filter(j=>j.running).length>=8)return {bills:[],pending:true,retryAfter:2000};
      if(jobs.size>=64){const old=[...jobs].find(([,j])=>!j.running);if(old)jobs.delete(old[0]);}
      job={bills:[],finished:0,running:false};jobs.set(key,job);
    }
    if(!job.running&&now()-job.finished>=60000){
      job.running=true;
      job.task=(async()=>{
        const index=await reader.range(source),previous=new Map(job.bills.map(b=>[b.number,b]));
        const bills=index.bills.map(b=>({...b,summary:b.summary||previous.get(b.number)?.summary}));
        // An existing full set is safe to show while refreshing in the background.
        if(!job.bills.length&&bills.every(b=>b.summary))job.bills=bills;
        let cursor=0;
        await Promise.all(Array.from({length:2},async()=>{while(cursor<bills.length){const b=bills[cursor++];try{const data=await summary(b.url);if(data.summary){b.summary=data.summary;b.retrievedAt=data.retrievedAt;b.stale=!!data.stale;}}catch{b.failed=true;}}}));
        job.bills=bills;job.error=bills.some(b=>!b.summary);
      })().catch(()=>{job.error=true;}).finally(()=>{job.running=false;job.finished=now();});
    }
    return {bills:job.bills,pending:job.running,error:!!job.error,retryAfter:1000};
  }
  return {get,peek:key=>jobs.get(key)?.bills||[]};
}
