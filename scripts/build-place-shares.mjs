// Turns the saved district maps around: for every county, township, town and school district, the
// House and Senate districts that cover it and how many of its residents live in each. Member pages use
// it to list everyone who represents a place (web/classic/place-members.mjs).
// Run after scripts/district-maps.py build: node scripts/build-place-shares.mjs
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const dir=new URL('../web/classic/district-maps/',import.meta.url);
const SEATS={House:118,Senate:59};
const kinds={
 county:d=>d.counties,municipality:d=>d.municipalities,township:d=>d.townships,
 high:d=>d.schools?.high?.districts,elementary:d=>d.schools?.elementary?.districts
};
// Townships of one name are told apart by county.
export const placeKey=(kind,row)=>kind==='township'?row.name+'|'+row.county:row.name;
const byPeople=(a,b)=>b[1]-a[1]||a[0]-b[0];

export function buildPlaces(read=name=>JSON.parse(readFileSync(new URL(name,dir),'utf8'))){
 const near=new Map(),found=Object.fromEntries(Object.keys(kinds).map(k=>[k,new Map()]));
 for(const [chamber,seats] of Object.entries(SEATS))for(let n=1;n<=seats;n++){
  const d=read(chamber+'-'+n+'.json');
  // Districts that touch, and the two House districts inside each Senate district.
  near.set(chamber+n,new Set([...d.adjacent.map(a=>chamber+a),...chamber==='House'?['Senate'+Math.ceil(n/2)]:['House'+(2*n-1),'House'+2*n]]));
  for(const [kind,rows] of Object.entries(kinds))for(const row of rows(d)||[]){
   const key=placeKey(kind,row);
   if(!found[kind].has(key))found[kind].set(key,new Map());
   found[kind].get(key).set(chamber+n,[chamber,n,row.pop]);
  }
 }
 const out={};
 for(const [kind,places] of Object.entries(found)){
  out[kind]={};
  for(const key of [...places.keys()].sort()){
   // Two places can share a name (Wilmington in Will and Greene counties). One place's districts
   // all touch, so districts that do not connect belong to different places.
   const left=new Map(places.get(key)),groups=[];
   while(left.size){
    const queue=[left.keys().next().value],group={House:[],Senate:[]};
    while(queue.length){
     const at=queue.pop(),hit=left.get(at);if(!hit)continue;
     left.delete(at);group[hit[0]].push([hit[1],hit[2]]);queue.push(...near.get(at));
    }
    for(const list of Object.values(group))list.sort(byPeople);
    groups.push(group);
   }
   out[kind][key]=groups.sort((a,b)=>byPeople(a.House[0],b.House[0]));
  }
 }
 return out;
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
 const places=buildPlaces(),body=JSON.stringify(places);
 writeFileSync(new URL('places.json',dir),body+'\n');
 console.log('places.json',Math.round(body.length/1024)+' KB',Object.entries(places).map(([k,v])=>k+' '+Object.keys(v).length).join(', '));
}
