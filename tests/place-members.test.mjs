import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildPlaces,placeKey} from '../scripts/build-place-shares.mjs';
import {placeDistricts,placeShares,seat} from '../web/classic/place-members.mjs';

const dir=new URL('../web/classic/district-maps/',import.meta.url);
const read=name=>JSON.parse(readFileSync(new URL(name,dir),'utf8'));
const places=read('places.json');
const sum=list=>list.reduce((a,x)=>a+x[1],0);
const maps=Object.entries({House:118,Senate:59}).flatMap(([c,k])=>Array.from({length:k},(_,i)=>read(c+'-'+(i+1)+'.json')));
const rows=d=>[['county',d.counties],['municipality',d.municipalities],['township',d.townships],['high',d.schools.high.districts],['elementary',d.schools.elementary.districts]];

test('the saved list of who shares each place matches the district maps',()=>{
 assert.deepEqual(places,buildPlaces(),'run node scripts/build-place-shares.mjs');
});
test('every county, township, town and school district in every table opens to its own districts',()=>{
 let n=0;
 for(const d of maps)for(const [kind,list] of rows(d))for(const r of list){
  const g=placeDistricts(places,kind,r,d.chamber,d.district);n++;
  assert.ok(g,d.title+' '+r.name);
  assert.deepEqual(g[d.chamber].find(x=>x[0]===d.district),[d.district,r.pop]);
  if(r.whole)assert.equal(sum(g[d.chamber]),r.pop,r.name+' is whole in '+d.title);
 }
 assert.ok(n>9000,'checked '+n);assert.equal(Object.keys(places.county).length,102);
});
test('House and Senate count the same residents, seat by seat',()=>{
 for(const [kind,list] of Object.entries(places))for(const [name,groups] of Object.entries(list))for(const g of groups){
  const halves=new Map();for(const [n,p] of g.House)if(p)halves.set(Math.ceil(n/2),(halves.get(Math.ceil(n/2))||0)+p);
  assert.deepEqual(new Map(g.Senate.filter(x=>x[1]).sort((a,b)=>a[0]-b[0])),new Map([...halves].sort((a,b)=>a[0]-b[0])),kind+' '+name);
  assert.ok(sum(g.House)>0,name);
 }
});
test('two places with one name stay apart',()=>{
 const shared=Object.entries(places).flatMap(([k,list])=>Object.entries(list).filter(([,g])=>g.length>1).map(([n,g])=>[k,n,g.length]));
 // Wilmington in Will and Greene counties, Windsor in Shelby and Mercer, District 68 in Lake and Peoria.
 assert.deepEqual(shared,[['municipality','Wilmington',2],['municipality','Windsor',2],['elementary','Oak Grove School District 68',2]]);
 assert.deepEqual(placeDistricts(places,'municipality',{name:'Windsor'},'House',71).House,[[71,668]]);
 assert.deepEqual(placeDistricts(places,'municipality',{name:'Windsor'},'House',107).House,[[107,1079]]);
 assert.equal(placeDistricts(places,'municipality',{name:'Windsor'},'House',59),null);
 assert.equal(placeKey('township',{name:'Vernon Township',county:'Lake'}),'Vernon Township|Lake');
});
test('Lake and Cook counties list all their districts',()=>{
 const lake=placeDistricts(places,'county',{name:'Lake'},'House',59),cook=placeDistricts(places,'county',{name:'Cook'},'House',59);
 assert.deepEqual([lake.House.length,lake.Senate.length,cook.House.length,cook.Senate.length],[9,5,59,32]);
 assert.deepEqual(cook.House.find(x=>x[0]===59),[59,8451]);
 // Census totals for 2020.
 assert.equal(sum(lake.House),714342);assert.equal(sum(cook.House),5275541);
});
test('shares account for the whole place',()=>{
 assert.deepEqual(placeShares([29093,9449,4381,203]),['67%','22%','10%','under 1%']);
 assert.deepEqual(placeShares([26850]),['100%']);
 assert.deepEqual(placeShares([1,1,1]),['34%','33%','33%']);
 assert.deepEqual(placeShares([5636,31,2]),['over 99%','under 1%','under 1%']);
 assert.deepEqual(placeShares([602,898,0]),['40%','60%','—']);
 assert.deepEqual(placeShares([0]),['—']);
 for(const list of Object.values(places))for(const groups of Object.values(list))for(const g of groups)for(const side of [g.House,g.Senate]){
  const pops=side.map(x=>x[1]),out=placeShares(pops),total=sum(side);
  const tiny=pops.filter(p=>p&&p*100/total<1).reduce((a,b)=>a+b,0);
  const said=out.reduce((a,s)=>a+(s==='over 99%'?99:/^\d+%$/.test(s)?parseInt(s):0),0);
  assert.equal(said+Math.ceil(tiny*100/total),100,JSON.stringify([pops,out]));
  out.forEach((s,i)=>{if(/^\d+%$/.test(s))assert.ok(Math.abs(parseInt(s)-pops[i]*100/total)<1);});
 }
});
test('a seat shows who holds it now, and only ILGA’s own roster can call it vacant',()=>{
 const url=id=>'https://www.ilga.gov/House/Members/Details/'+id;
 const roster={members:[{name:'New Member',district:59,party:'D',url:url(4000)}]};
 assert.deepEqual(seat('House',59,{roster,live:true}),{name:'New Member',party:'D',href:'?view=profile&chamber=House&id=4000'});
 assert.equal(seat('House',54,{roster,live:true}).name,'Vacant seat');
 assert.equal(seat('House',54,{roster,live:false}).name,null);
 assert.equal(seat('House',54,{roster:{members:[]},live:true}).name,null);
});
