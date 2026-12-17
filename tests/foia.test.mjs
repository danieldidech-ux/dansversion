import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {foia} from '../web/classic/foia-data.mjs';

const money=text=>Number(text.replace(/[$,]/g,''));
function* blocks(list){for(const b of list){if(b[0]==='details')yield* blocks(b[2]);else yield b;}}
function* sectionBlocks(page){for(const s of page.sections)yield* blocks(s[0]==='details'?s[2]:s[1]);}
function* parts(value){for(const part of [].concat(value||[]))yield part;}

test('each chamber has a native FOIA page sourced from its official memorandum',()=>{
 for(const [chamber,page] of Object.entries(foia)){
  assert.equal(page.title,chamber+' FOIA Information');
  assert.equal(page.source.url,'https://www.ilga.gov/Documents/'+chamber.toLowerCase()+'/FOIA.pdf');
  const headings=page.sections.filter(s=>s[0]!=='details').map(s=>s[0]);
  for(const h of ['Where to send a request','How to make a FOIA request','Response times','Fees','Records the '+chamber+' keeps'])assert.ok(headings.includes(h),chamber+' '+h);
 }
});
test('links stay on the site or are mail addresses',()=>{
 for(const page of Object.values(foia))for(const [kind,...rest] of sectionBlocks(page)){
  assert.ok(['p','h','ul','table'].includes(kind),kind);
  const values=kind==='ul'?rest[0]:kind==='table'?rest[1].flat():[rest[0]];
  for(const v of values)for(const part of parts(v))if(typeof part!=='string')assert.match(part.href,/^(?:\?view=[a-z]+&chamber=(?:House|Senate)|mailto:[A-Za-z]+@(?:[a-z]+\.)*ilga\.gov)$/);
 }
});
test('House FY2027 budget figures add up as the Clerk posted them',()=>{
 const tables=[...sectionBlocks(foia.House)].filter(b=>b[0]==='table').map(b=>b[2]);
 const rows=tables.find(t=>t.at(-1)[0]==='Subtotal');
 assert.equal(rows.slice(0,-1).reduce((sum,r)=>sum+money(r[1]),0),money(rows.at(-1)[1]));
 const totals=Object.fromEntries(tables.find(t=>t.at(-1)[0]==='Grand Total'));
 assert.equal(money(totals['Total Appropriated to the House'])+money(totals['Total Joint Appropriations'])+money(totals['Total Appropriated to the Comptroller']),money(totals['Grand Total']));
});
test('home page links to the native FOIA pages, not ILGA PDFs',()=>{
 const html=readFileSync(new URL('../web/classic/index.html',import.meta.url),'utf8');
 assert.ok(!/FOIA\.pdf/.test(html));
 for(const chamber of ['Senate','House'])assert.ok(html.includes('<a href="?view=foia&amp;chamber='+chamber+'">FOIA Information</a>'));
});
