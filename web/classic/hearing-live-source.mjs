const chambers=new Set(['House','Senate']);
const day=now=>new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',month:'numeric',day:'numeric',year:'numeric'}).format(new Date(now));
export function scheduledHearings(html,chamber,now=Date.now()) {
 if(!chambers.has(chamber))throw Error('Invalid chamber');
 const found=new Map();
 for(const row of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
  const text=row[1],path=text.match(/href=["'][^"']*\/(House|Senate)\/hearings\/details\/(\d+)\/(\d+)["']/i);
  if(!path||path[1].toLowerCase()!==chamber.toLowerCase())continue;
  const date=text.match(/\b\d{1,2}\/\d{1,2}\/\d{4}\b/)?.[0];if(date!==day(now))continue;
  const keyword=text.match(/GetStatusByKeyword\?strkeyword=([^'"<>]{1,100})['"]/i)?.[1];
  if(!keyword)continue;
  found.set(path[3],{committeeId:path[2],hearingId:path[3],keyword});
 }
 if(found.size>80)throw Error('Too many hearings');
 return [...found.values()];
}
export function createLiveHearings(fetcher=fetch,now=Date.now){
 const schedules=new Map(),cache=new Map(),pending=new Map();
 async function read(path,signal,json=true){
  const response=await fetcher('https://ilga.gov'+path,{signal,redirect:'error',headers:{accept:json?'application/json':'text/html','user-agent':'Mozilla/5.0 (compatible; OGILGA/1.0)'}});
  if(!response.ok||!response.headers.get('content-type')?.includes(json?'json':'html'))throw Error('Hearing status unavailable');
  const reader=response.body.getReader(),parts=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>(json?128000:2000000))throw Error('Response too large');parts.push(value);}}finally{await reader.cancel();}
  const text=Buffer.concat(parts).toString('utf8');return json?JSON.parse(text):text;
 }
 return async chamber=>{
  if(!chambers.has(chamber))throw Error('Invalid chamber');
  const key=chamber+'|'+day(now()),saved=cache.get(key);
  if(saved&&now()-saved.time<20000)return saved.value;
  if(pending.has(key))return pending.get(key);
  const task=(async()=>{
   const signal=AbortSignal.timeout(14000);
   try{
    let schedule=schedules.get(chamber);
    if(!schedule||schedule.day!==day(now())||now()-schedule.time>120000){
     const html=await read('/'+chamber+'/Schedules',signal,false);
     if(!/<h2[^>]*>[\s\S]*?Schedules/i.test(html))throw Error('Invalid schedule');
     schedule={day:day(now()),time:now(),hearings:scheduledHearings(html,chamber,now())};schedules.set(chamber,schedule);
    }
    const hearings=[];let next=0;
    const worker=async()=>{while(next<schedule.hearings.length){
     const item=schedule.hearings[next++];
     const status=await read('/api/Hearings/GetHearingStatusForAV?hearingid='+item.hearingId,signal);
     if(status?.name!=='OPEN')continue;
     const getRoom=keyword=>read('/api/audiovideo/GetStatusByKeyword?strkeyword='+encodeURIComponent(keyword),signal);
     let rooms=await getRoom(item.keyword);
     if(Array.isArray(rooms)&&!rooms.length&&!/^room /i.test(item.keyword))rooms=await getRoom(item.keyword.slice(0,3));
     if(!Array.isArray(rooms))throw Error('Invalid room status');
     const room=rooms.find(r=>r.status==='Online'&&r.entity===chamber);
     if(room)hearings.push({committeeId:item.committeeId,hearingId:item.hearingId,videoId:/^\d{1,12}$/.test(String(room.vimeoId||''))?String(room.vimeoId):null});
    }};
    await Promise.all(Array.from({length:Math.min(4,schedule.hearings.length)},worker));
    return {chamber,hearings,stale:false,retrievedAt:new Date(now()).toISOString()};
   }catch{return {chamber,hearings:[],stale:true,retrievedAt:new Date(now()).toISOString()};}
  })().then(value=>{if(cache.size>4)cache.clear();cache.set(key,{value,time:now()});return value;}).finally(()=>pending.delete(key));
  pending.set(key,task);return task;
 };
}
