// Only metadata passes through OGILGA. Audio/video is delivered by its provider.
export function normalizeMedia(input,chamber) {
  if(!['House','Senate'].includes(chamber)||!Array.isArray(input)||!input.length||input.length>100)throw Error('Invalid media directory');
  const seen=new Set();
  return input.map(item=>{
    if(item.entity!==chamber||!Number.isSafeInteger(item.id)||item.id<1||seen.has(item.id)||typeof item.linkName!=='string'||!item.linkName.trim()||item.linkName.length>200)throw Error('Invalid media room');
    seen.add(item.id);
    const vimeoId=/^\d{1,12}$/.test(String(item.vimeoId||''))?String(item.vimeoId):null;
    return {id:item.id,name:item.linkName,location:[item.building,item.city].filter(x=>typeof x==='string').join(', ').slice(0,250),audioOnly:item.audioOnly===true,virtual:item.isVirtual===true,vimeoId,status:item.status==='Online'?'online':item.status==='Offline'?'offline':'unknown'};
  });
}
export function createMediaDirectory(fetcher=fetch,now=Date.now) {
  const cache=new Map(),pending=new Map();
  return async chamber=>{
    if(!['House','Senate'].includes(chamber))throw Error('Invalid chamber');
    const saved=cache.get(chamber);
    if(saved&&now()-saved.time<15000)return saved.value;
    if(pending.has(chamber))return pending.get(chamber);
    const task=(async()=>{
      try{
        const response=await fetcher('https://ilga.gov/API/AudioVideo/GetStatusByEntity?strEntity='+chamber,{redirect:'error',signal:AbortSignal.timeout(8000),headers:{accept:'application/json','user-agent':'Mozilla/5.0 (compatible; OGILGA/1.0)'}});
        if(!response.ok||!response.headers.get('content-type')?.includes('json'))throw Error('Media status unavailable');
        const reader=response.body.getReader(),parts=[];let bytes=0;
        try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>128000)throw Error('Media directory too large');parts.push(value);}}finally{await reader.cancel();}
        const value={chamber,rooms:normalizeMedia(JSON.parse(Buffer.concat(parts).toString('utf8')),chamber),retrievedAt:new Date(now()).toISOString(),stale:false};
        cache.set(chamber,{value,time:now()});return value;
      }catch(error){
        // Old live indicators must never masquerade as current status.
        if(saved)return {...saved.value,stale:true,rooms:saved.value.rooms.map(r=>({...r,status:'unknown'}))};
        throw error;
      }
    })().finally(()=>pending.delete(chamber));
    pending.set(chamber,task);return task;
  };
}
