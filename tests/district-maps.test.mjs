import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {districtFromCard,clampView,placeLabels,memberFor,mapsApply,layerChoice,presetLayers,presetOf,presetHint,migrateLayers,tableShares,scaleBar,percent} from '../web/classic/district-map.mjs';

const dir=new URL('../web/classic/district-maps/',import.meta.url);
const read=name=>JSON.parse(readFileSync(new URL(name,dir),'utf8'));

test('the district comes from the profile card',()=>{
 assert.equal(districtFromCard(['Representative','January 2019 - Present','59th District']),59);
 assert.equal(districtFromCard(['Senator','1st District']),1);
 assert.equal(districtFromCard(['112th District']),112);
 assert.equal(districtFromCard(['Representative']),null);
});
test('maps apply to the assemblies elected under the 2021 plans',()=>{
 for(const n of [103,104,105,106,107])assert.ok(mapsApply(n));
 for(const n of [102,108])assert.ok(!mapsApply(n));
});
test('neighbors link to the member who represents them',()=>{
 const roster={members:[{name:'Bob Morgan',district:58,party:'D',url:'https://www.ilga.gov/House/Members/Details/3353'}]};
 assert.deepEqual(memberFor('House',58,roster),{name:'Bob Morgan',party:'D',href:'?view=profile&chamber=House&id=3353'});
 assert.equal(memberFor('House',60,roster),null);
});
test('the view stays inside the saved area and zoom limits',()=>{
 const extent=[0,0,2400,2400],home=[600,600,1200,1200];
 assert.deepEqual(clampView({x:-500,y:-500,w:1200,h:1200},extent,home),{x:0,y:0,w:1200,h:1200});
 assert.equal(clampView({x:0,y:0,w:10,h:10},extent,home).w,150);
 const wide=clampView({x:0,y:0,w:9000,h:4500},extent,home);
 assert.equal(wide.w,4800);assert.equal(wide.h,2400);assert.equal(wide.x,-1200);
 // A wide frame still shows all of a tall district.
 const tall=clampView({x:900,y:0,w:2400*1.7,h:2400},extent,{0:1000,1:0,2:400,3:2400});
 assert.equal(tall.h,2400);
});
test('boundary overlays default to counties and remember the reader choice',()=>{
 assert.deepEqual(layerChoice(null),{counties:true,townships:false,municipalities:false,wards:false,federal:false,state:false,high:false,elementary:false});
 assert.deepEqual(layerChoice({townships:true,municipalities:'yes'}),{counties:true,townships:true,municipalities:false,wards:false,federal:false,state:false,high:false,elementary:false});
});
test('detail levels set the layers in one tap and are recognized again',()=>{
 assert.equal(presetOf(layerChoice(null)),'basic');
 assert.equal(presetOf(presetLayers('local')),'local');
 assert.equal(presetOf(presetLayers('roads')),'roads');
 // Outside Chicago the wards switch is hidden, so it does not decide the level.
 assert.equal(presetOf({...presetLayers('local'),wards:false},false),'local');
 assert.equal(presetOf({...presetLayers('basic'),state:true}),'custom');
});
test('each level adds its own kind of layer and says so',()=>{
 const on=id=>Object.entries(presetLayers(id)).filter(([,v])=>v).map(([k])=>k);
 assert.deepEqual(on('basic'),['counties']);
 assert.deepEqual(on('local').filter(l=>!on('basic').includes(l)),['townships','municipalities','wards']);
 assert.deepEqual(on('roads').filter(l=>!on('local').includes(l)),['federal','state']);
 assert.equal(presetHint('local'),'+ Townships and towns');
 assert.equal(presetHint('local',true),'+ Townships, towns and wards');
 assert.equal(presetHint('roads'),'+ Highways and state routes');
});
test('the Schools level shows one set of school districts at a time',()=>{
 const on=id=>Object.entries(presetLayers(id)).filter(([,v])=>v).map(([k])=>k);
 assert.deepEqual(on('schools'),['counties','high']);
 assert.equal(presetOf(presetLayers('schools')),'schools');
 assert.equal(presetOf({...presetLayers('schools'),high:false,elementary:true}),'schools');
 // Both sets at once is a hand-made choice.
 assert.equal(presetOf({...presetLayers('schools'),elementary:true}),'custom');
 assert.equal(presetHint('schools'),'County lines + school districts');
 // Earlier levels never turn school lines on.
 for(const id of ['basic','local','roads'])assert.ok(!presetLayers(id).high&&!presetLayers(id).elementary);
});
test('layers saved under the old levels move to the new ones',()=>{
 const oldStandard={counties:true,townships:true,municipalities:true,wards:false,federal:true,state:false};
 assert.equal(presetOf(migrateLayers(oldStandard)),'local');
 const oldDetailed={counties:true,townships:true,municipalities:true,wards:true,federal:true,state:true};
 assert.equal(presetOf(migrateLayers(oldDetailed)),'roads');
 const own={...layerChoice(null),federal:true};
 assert.deepEqual(migrateLayers(own),own);
});
test('table shares add up to 100% and never hide a part with people',()=>{
 assert.deepEqual(tableShares([333,333,334]),['33%','33%','34%']);
 assert.deepEqual(tableShares([1,999,0]),['under 1%','over 99%','—']);
 assert.deepEqual(tableShares([108549],108549),['100%']);
});
test('the scale bar picks a round length and shares read plainly',()=>{
 assert.deepEqual(scaleBar(1609.344/50),{px:100,label:'2 miles'});
 assert.equal(scaleBar(10).label,'0.5 miles');
 assert.equal(percent(0.004),'under 1%');assert.equal(percent(0.952),'95%');assert.equal(percent(0.996),'over 99%');assert.equal(percent(1),'100%');
});
test('labels never overlap and the first ones win',()=>{
 const items=[{text:'Buffalo Grove',at:[100,100],size:14},{text:'Wheeling',at:[110,102],size:12},{text:'Lincolnshire',at:[100,300],size:12},{text:'Far away',at:[5000,5000],size:12}];
 const shown=placeLabels(items,{x:0,y:0,w:1000,h:1000},1);
 assert.deepEqual([...shown].map(i=>i.text),['Buffalo Grove','Lincolnshire']);
});
test('a township label sits at its center, and moves to its near point only when the center is off screen',()=>{
 const t={text:'Fremont Twp.',at:[100,500],near:[450,500],size:11.5};
 assert.deepEqual([...placeLabels([t],{x:0,y:0,w:1000,h:1000},1)][0].pos,[100,500]);
 assert.deepEqual([...placeLabels([t],{x:300,y:0,w:600,h:1000},1)][0].pos,[450,500]);
});
test('a township or school name near the edge moves in far enough to read',()=>{
 const t={text:'Chicago Public Schools',at:[10,500],size:10,keep:true};
 const pos=[...placeLabels([t],{x:0,y:0,w:1000,h:1000},1)][0].pos;
 assert.ok(pos[0]-('Chicago Public Schools'.length*10*0.56+6)/2>=0,'label starts inside the view');
 assert.equal(pos[1],500);
 const plain={text:'HD 5',at:[10,500],size:10};
 assert.deepEqual([...placeLabels([plain],{x:0,y:0,w:1000,h:1000},1)][0].pos,[10,500]);
});
test('a crowded district name tries its second spot, and no name goes under the map buttons',()=>{
 const view={x:0,y:0,w:1000,h:1000};
 const big={text:'Hawthorn 73',at:[500,500],size:12};
 const small={text:'Diamond Lake 76',at:[480,505],alt:[480,700],size:12,keep:true};
 const shown=placeLabels([big,small],view,1);
 assert.equal(shown.size,2);assert.deepEqual(small.pos,[480,700]);
 const buttons={x0:900,y0:0,x1:1000,y1:300};
 const edge={text:'Waukegan 60',at:[950,100],size:12,keep:true};
 placeLabels([edge],view,1,[buttons]);
 const w='Waukegan 60'.length*12*0.56+7.2;
 assert.ok(!edge.pos||edge.pos[0]+w/2<=900||edge.pos[1]-9>=300,'clear of the buttons');
 assert.equal(placeLabels([{text:'HD 60',at:[950,100],size:12}],view,1,[buttons]).size,0);
});
test('saved maps cover every district with drawable paths',{skip:!existsSync(new URL('overview.json',dir))},()=>{
 const files=readdirSync(dir).filter(f=>f!=='overview.json'&&!f.endsWith('-roads.json'));
 for(const [chamber,count] of [['House',118],['Senate',59]])for(let n=1;n<=count;n++){
  const name=chamber+'-'+n+'.json';
  assert.ok(files.includes(name),name);
  const d=read(name);
  assert.equal(d.chamber,chamber);assert.equal(d.district,n);
  assert.match(d.district_path,/^M\d+ \d+l[\d -]+z/);
  assert.ok(d.counties.length>0&&d.counties.every(c=>c.share>=0&&c.share<=1&&(c.pop>0||c.share>0)),name+' counties');
  assert.ok(Math.abs(d.counties.reduce((a,c)=>a+c.share,0)-1)<0.01,name+' county shares');
  assert.ok(d.adjacent.length>0,name+' has neighbors');
  for(const m of d.adjacent)assert.ok(d.neighbors.some(x=>x.n===m));
  const [x,y,w,h]=d.box,[ex,ey,ew,eh]=d.extent;
  assert.ok(x>=ex&&y>=ey&&x+w<=ex+ew&&y+h<=ey+eh,name+' view inside extent');
  // People counted from the 2020 Census blocks: every person is in exactly one county and is
  // either in one municipality or unincorporated.
  assert.ok(d.population>90000*(chamber==='Senate'?2:1)&&d.population<125000*(chamber==='Senate'?2:1),name+' population '+d.population);
  assert.equal(d.counties.reduce((a,c)=>a+c.pop,0),d.population,name+' county people');
  assert.equal(d.municipalities.reduce((a,m)=>a+m.pop,0)+d.unincorporated.pop,d.population,name+' municipal people');
  assert.ok(d.townships.every(t=>/Township$/.test(t.name)),name+' only real townships');
  // Townships add up too: everyone is in one township, in Chicago (counted by ward), or in a
  // commission county, which has no townships.
  const other=d.township_other||{};
  assert.equal(d.townships.reduce((a,t)=>a+t.pop,0)+(other.chicago?.pop||0)+(other.none?.pop||0),d.population,name+' township people');
  assert.ok(!other.none||other.none.pop>0,name+' no-township row only with people');
  assert.ok(d.towns.filter(t=>t.in).length===d.municipalities.length,name+' town labels match the list');
  assert.ok(!(chamber==='House'&&n===59)||!d.municipalities.some(m=>m.name==='Long Grove'),'House 59 never takes in Long Grove');
  // Every township the district covers gets its own label, placed where the map can show it.
  const own=d.township_labels.filter(t=>t.in);
  // Each of the district's townships has a label on the map, except a tiny piece the
  // generalized drawing leaves out; a township is told apart from a namesake by its county.
  const keyOf=t=>t.name+'|'+t.county;
  assert.ok(own.every(t=>d.townships.some(x=>keyOf(x)===keyOf(t))),name+' labels name listed townships');
  assert.ok(d.townships.filter(t=>t.pop>0).every(t=>own.some(x=>keyOf(x)===keyOf(t))),name+' populated townships labeled');
  assert.ok(own.every(t=>t.at[0]>=ex&&t.at[0]<=ex+ew&&t.at[1]>=ey&&t.at[1]<=ey+eh),name+' own township labels on the map');
  assert.ok(d.township_labels.findIndex(t=>!t.in)<0||d.township_labels.findIndex(t=>!t.in)>=own.length,name+' own townships first');
  const roads=read(chamber+'-'+n+'-roads.json').roads;
  assert.ok(roads.length>0&&roads.every(r=>['federal','state'].includes(r.kind)),name+' road kinds');
  assert.ok(Array.isArray(d.municipal)&&d.municipal.every(m=>m.name&&/^M/.test(m.d)));
  // Ward lines come only with districts that take in part of Chicago.
  if(d.wards){assert.ok(d.wards.length>0&&d.wards.every(w=>w.ward>=1&&w.ward<=50),name+' wards');assert.match(d.ward_lines,/^M/);
    assert.deepEqual(d.ward_labels.filter(w=>w.in).map(w=>w.name).sort(),d.wards.map(w=>'Ward '+w.ward).sort(),name+' ward labels');}
  else assert.ok(!d.ward_lines&&!d.ward_labels,name+' no ward data outside Chicago');
  // School districts: each set (high school or unit; elementary or unit) counts everyone once.
  if(d.schools){
   for(const set of ['high','elementary']){
    const s=d.schools[set];assert.ok(s&&s.districts.length>0,name+' '+set+' school districts');
    assert.equal(s.districts.reduce((a,r)=>a+r.pop,0)+(d.schools.other?.[set]?.pop||0),d.population,name+' '+set+' school people');
    // A district wholly inside one school district (all of Chicago is one) can have no lines in view.
    assert.ok(/^M/.test(s.lines)||s.districts.length===1,name+' '+set+' lines');
    const own=s.labels.filter(t=>t.in).map(t=>t.full);
    assert.ok(own.every(f=>s.districts.some(r=>r.name===f)),name+' '+set+' labels name listed districts');
    assert.ok(s.districts.filter(r=>r.pop>0).every(r=>own.includes(r.name)),name+' '+set+' populated districts labeled');
   }
  }
  if(chamber==='Senate')assert.deepEqual(d.house_districts,[2*n-1,2*n]);
  else assert.equal(d.senate_district,Math.ceil(n/2));
 }
 assert.equal(files.length,177);
 // Chicago's wards reach the districts that take in the city, including a Loop district.
 const withWards=files.filter(f=>read(f).wards);
 assert.ok(withWards.length>=40,'districts with wards: '+withWards.length);
 assert.ok(read('House-5.json').wards?.length>0,'House 5 has wards');
});
