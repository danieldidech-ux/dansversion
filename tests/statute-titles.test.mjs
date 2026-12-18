import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {statuteEntryTitle} from '../web/classic/statute-citations.mjs';

// Mirror the browser: the text of every <code> in ILGA's Act text, in order.
const entities={nbsp:' ',amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
const decode=text=>text.replace(/<[^>]*>/g,'').replace(/&(#\d+|#x[\da-f]+|\w+);/gi,(m,e)=>e[0]==='#'?String.fromCodePoint(e[1].toLowerCase()==='x'?parseInt(e.slice(2),16):Number(e.slice(1))):entities[e.toLowerCase()]??m);
function entries(file){
 const {markup}=JSON.parse(gunzipSync(readFileSync(new URL('../web/classic/snapshots/'+file,import.meta.url))));
 const texts=[...markup.slice(markup.indexOf('billtextanchor')).matchAll(/<code\b[^>]*>([\s\S]*?)<\/code>/gi)].map(m=>decode(m[1]));
 const cite=t=>t.replace(/\s+/g,' ').trim().match(/^\((\d+ ILCS [^/()]+\/[^()]+)\)$/i)?.[1];
 const out=new Map();
 texts.forEach((t,i)=>{
  const c=cite(t);if(!c||out.has(c))return;
  const following=[];for(const next of texts.slice(i+1,i+17)){if(cite(next))break;following.push(next);}
  out.set(c,statuteEntryTitle(c,following));
 });
 return out;
}

test('Sports Wagering Act entries carry ILGA section headings',()=>{
 const titles=entries('statutes-details-25-3996-0-0.json.gz');
 assert.equal(titles.get('230 ILCS 45/25-1'),'Short title.');
 assert.equal(titles.get('230 ILCS 45/25-5'),'Legislative findings.');
 assert.equal(titles.get('230 ILCS 45/25-10'),'Definitions.');
 assert.equal(titles.get('230 ILCS 45/25-70'),'(Repealed).');
 assert.equal(titles.get('230 ILCS 45/25-120.1'),'Definitions.');
 assert.equal(titles.get('230 ILCS 45/Art. 25 heading'),'Sports Wagering Act');
 assert.equal(titles.get('230 ILCS 45/Art. 15 heading'),'Amendatory Provisions');
});

test('older sections keep their headings and never borrow body text',()=>{
 const school=entries('statutes-details-17-1005-0-0.json.gz');
 assert.equal(school.get('105 ILCS 5/1-1'),'Short title.');
 assert.equal(school.get('105 ILCS 5/1-3'),'Definitions.');
 assert.equal(school.get('105 ILCS 5/1-4'),'');
 const guard=entries('statutes-details-5-315-0-0.json.gz');
 assert.equal(guard.get('20 ILCS 1805/7'),'');
 assert.equal(guard.get('20 ILCS 1805/11'),'');
});

test('heading forms ILGA uses',()=>{
 assert.equal(statuteEntryTitle('1 ILCS 1/2',['','Sec. 2. ','Short title. ','This Act may be cited']),'Short title.');
 assert.equal(statuteEntryTitle('1 ILCS 1/3',['Sec. 3. ','\r\n\t\t','\r\n\t\t','The Governor is Commander-in-Chief.']),'');
 assert.equal(statuteEntryTitle('1 ILCS 1/4',['Sec. 4. (Repealed).','(Source: P.A. 76-1209.)']),'(Repealed).');
 assert.equal(statuteEntryTitle('1 ILCS 1/5',['Sec. 5. ','Department Records.) All records of the Department are public.']),'Department Records.');
 assert.equal(statuteEntryTitle('1 ILCS 1/6',['Sec. 6. ','Compliance audit. "Compliance audit" means an engagement that']),'');
 assert.equal(statuteEntryTitle('1 ILCS 1/99',['','Section 99.','Effective date.','This Act takes effect upon becoming law.']),'Effective date.');
 assert.equal(statuteEntryTitle('1 ILCS 1/Art. 10 Div. 6 heading',['Division 6.','Farmland, open space,','and forestry management plan','(Source: P.A. 102-558, eff. 8-20-21.)']),'Farmland, open space, and forestry management plan');
 assert.equal(statuteEntryTitle('1 ILCS 1/Art. 5 heading',['Article 5.','(The Example Act is compiled at 30 ILCS 1/)']),'');
 assert.equal(statuteEntryTitle('1 ILCS 1/prec. Sec. 19-15 heading',['REFUNDING BONDS']),'REFUNDING BONDS');
});
