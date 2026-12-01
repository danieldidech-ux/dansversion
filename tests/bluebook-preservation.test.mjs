import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,existsSync} from 'node:fs';import {createHash} from 'node:crypto';
const root=new URL('../web/classic/bluebooks/',import.meta.url),read=p=>JSON.parse(readFileSync(new URL(p,root)));
const expected=[...Array.from({length:22},(_,i)=>i+77),100];
test('all preserved Blue Book pages are local, complete, and checksum verified',()=>{let pages=0;for(const ga of expected){const book=read(ga+'-book.json');assert.equal(book.ga,ga);assert.equal(book.edition,`${1817+ga*2}–${1818+ga*2}`);assert.ok(book.pages.length>=80);assert.equal(new Set(book.pages.map(p=>p.id)).size,book.pages.length);for(const p of book.pages){assert.match(p.image,new RegExp(`^pages/${ga}/\\d+\\.jpg$`));const image=readFileSync(new URL(p.image,root));assert.equal(image[0],255);assert.equal(image[1],216);assert.equal(createHash('sha256').update(image).digest('hex'),p.sha256);assert.equal(image.length,p.bytes);assert.equal(typeof p.text,'string');if(p.pdf){assert.match(p.pdf,new RegExp(`^pages/${ga}/\\d+\\.pdf$`));const pdf=readFileSync(new URL(p.pdf,root));assert.equal(pdf.subarray(0,5).toString(),'%PDF-');assert.equal(createHash('sha256').update(pdf).digest('hex'),p.pdfSha256);}pages++;}}assert.ok(pages>2600);});
test('historical rosters retain the actual district and chamber sizes',()=>{for(let ga=77;ga<=92;ga++){const data=read(ga+'.json'),senateSize=ga===77?58:59;assert.equal(data.members.Senate.length,senateSize);assert.equal(data.members.House.length,ga<=82?177:118);assert.equal(new Set(data.members.Senate.map(m=>m.district)).size,senateSize);for(let n=1;n<=(ga<=82?59:118);n++)assert.equal(data.members.House.filter(m=>m.district===n).length,ga<=82?3:1);for(const c of ['House','Senate']){assert.equal(new Set(data.members[c].map(m=>m.id)).size,data.members[c].length);for(const m of data.members[c]){assert.ok(m.name.length>3);assert.ok(['Republican','Democrat','Independent'].includes(m.party));assert.ok(existsSync(new URL(`pages/${ga}/${m.bioId||m.rosterId}.jpg`,root)));}}}});

test('1991–2002 member directories point to their preserved biography and retain publication party totals',()=>{
 const totals={87:[31,71],88:[27,67],89:[26,54],90:[28,60],91:[27,62],92:[27,62]};
 const normalize=s=>s.toLowerCase().replace(/[^a-z]/g,'');
 for(let ga=87;ga<=92;ga++){
  const data=read(ga+'.json'),book=read(ga+'-book.json');
  for(const [i,chamber] of ['Senate','House'].entries()){
   assert.equal(data.members[chamber].filter(m=>m.party==='Democrat').length,totals[ga][i]);
   for(const m of data.members[chamber]){
    const page=book.pages.find(p=>p.id===String(m.bioId));assert.ok(page,ga+' '+m.name);
    assert.equal(Number(page.label.match(/\d+/)[0]),m.bioPage);
    assert.ok(normalize(page.text).includes(normalize(m.name)),ga+' '+m.name+' appears on saved page');
   }
  }
 }
 assert.equal(read('89.json').members.House.find(m=>m.district===12).name,'Sara Feigenholtz');
 assert.equal(read('90.json').members.Senate.find(m=>m.district===13).name,'Barack Obama');
 assert.equal(read('91.json').members.House.find(m=>m.district===59).name,'Susan Garrett');
 assert.equal(read('92.json').members.House.find(m=>m.district===60).name,'Karen May');
});
