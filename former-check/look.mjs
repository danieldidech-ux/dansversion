// Test only (never on main): what ILGA sends, and what the feed answers.
import {writeFile,mkdir} from 'node:fs/promises';
const api='http://127.0.0.1:10009/classic/api/',token=process.env.ILGA_FEED_TOKEN,out='former-check/out/';await mkdir(out,{recursive:true});
const get=async u=>{for(let i=0;;i++){try{const r=await fetch(u,{headers:{authorization:'Bearer '+token},signal:AbortSignal.timeout(40000)});if(!r.ok)throw Error('HTTP '+r.status+' '+await r.text());return await r.json();}catch(e){if(i>2)throw e;await new Promise(r=>setTimeout(r,1500));}}};
for(const chamber of ['House','Senate']){
 const raw=await get('http://127.0.0.1:10009/page?url='+encodeURIComponent('https://www.ilga.gov/'+chamber+'/Members/List'));await writeFile(out+'raw-'+chamber+'.html',raw.html);
 const d=await get(api+'members?chamber='+chamber);await writeFile(out+'members-'+chamber+'.json',JSON.stringify(d,null,1));
 // ILGA's own list, read without the site's code.
 const after=raw.html.split('Former Members').slice(1).join(''),ids=[...new Set([...after.matchAll(new RegExp('/'+chamber+'/Members/Details/(\\d+)','g'))].map(m=>m[1]))];
 console.log(chamber,'members',d.members.length,'former',d.former.length,'ILGA ids',ids.join(' '),JSON.stringify(ids)===JSON.stringify(d.former.map(m=>m.url.split('/').at(-1)))?'SAME':'DIFFERENT');
 for(const m of d.former){const id=m.url.split('/').at(-1),s=await get(api+'service?chamber='+chamber+'&id='+id),p=await get(api+'chamber?view=profile&chamber='+chamber+'&id='+id);console.log(' ',m.name,m.district,m.party,id,'|',s.periods.join(' · '),'| page:',(p.markup.match(/<h2[^>]*>[^<]*General Assembly[^<]*/i)||['?'])[0].replace(/<[^>]*>/,'').trim());}
}
