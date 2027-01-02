// Test only (never on main): the feed's roster against ILGA's own pages, read separately.
import {writeFileSync} from 'node:fs';
const strip=s=>s.replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#xA0;/g,' ').replace(/&#x27;|&#39;/g,"'").replace(/\s+/g,' ').trim();
await Promise.all(['House','Senate'].map(async c=>{
 const feed=await (await fetch('http://127.0.0.1:10009/classic/api/members?chamber='+c)).json();
 writeFileSync('town-check/out/members-'+c+'.json',JSON.stringify(feed));
 const raw=await (await fetch('https://www.ilga.gov/'+c+'/Members/List')).text();writeFileSync('town-check/out/raw-'+c+'.html',raw);
 // Each member's own ILGA page names the person and the district.
 let ok=0;const bad=[],queue=[...feed.members];
 await Promise.all(Array.from({length:8},async()=>{while(queue.length){const m=queue.shift();try{
  const page=strip((await (await fetch(m.url,{signal:AbortSignal.timeout(30000)})).text()).replace(/<(script|style)\b[\s\S]*?<\/\1>/gi,''));
  const last=m.name.replace(/,? (Jr|Sr|II|III|IV)\.?$/,'').split(' ').at(-1),d=new RegExp('\\b'+m.district+'(?:st|nd|rd|th) District').test(page);
  if(d&&page.includes(last))ok++;else bad.push([m.name,m.district,d,page.includes(last)]);
 }catch(e){bad.push([m.name,e.message]);}}}));
 console.log(c,'roster',feed.members.length,'former',feed.former?.length,'districts',new Set(feed.members.map(m=>m.district)).size,'pages that agree on name and district',ok,'not',JSON.stringify(bad),feed.retrievedAt);
}));
