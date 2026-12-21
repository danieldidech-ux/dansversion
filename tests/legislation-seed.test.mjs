import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readLegislationSeed, readLegislationGrid, writeLegislationSeed} from '../scripts/legislation-seed.mjs';
import {rangeGridMarkup} from '../web/classic/legislation-index.mjs';

const html = readFileSync(new URL('../web/classic/index.html', import.meta.url), 'utf8');
const links = markup => [...markup.matchAll(/href="([^"]*)"/g)].map(m => m[1].replace(/&amp;/g, '&'));

test('the ready-made range list shows exactly the saved ranges', () => {
  const seed = readLegislationSeed(html);
  assert.deepEqual(links(readLegislationGrid(html)), links(rangeGridMarkup(seed.groups)));
  const hb = seed.groups.find(g => g.type === 'HB').ranges.at(-1);
  assert.ok(readLegislationGrid(html).includes('type=HB&amp;first=' + hb[0] + '&amp;last=' + hb[1]));
});

test('writing the seed rewrites the range list with it, so new bills are never hidden', () => {
  const seed = structuredClone(readLegislationSeed(html));
  const hb = seed.groups.find(g => g.type === 'HB');
  const [first, last] = hb.ranges.at(-1);
  hb.ranges[hb.ranges.length - 1] = [first, last + 1];
  const next = writeLegislationSeed(html, seed);
  assert.deepEqual(readLegislationSeed(next), seed);
  assert.ok(links(readLegislationGrid(next)).includes('?view=bills&type=HB&first=' + first + '&last=' + (last + 1)));
  assert.ok(!links(readLegislationGrid(next)).includes('?view=bills&type=HB&first=' + first + '&last=' + last));
});

test('range labels are escaped', () => {
  assert.equal(rangeGridMarkup([{type: 'SB', label: 'A <b> & C', ranges: [[1, 100]]}]),
    '<h2 class="bar">A &lt;b&gt; &amp; C</h2><div class="range-grid"><a href="?view=bills&amp;type=SB&amp;first=1&amp;last=100" aria-label="SB 0001–0100">0001–0100</a></div>');
});
