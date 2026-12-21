// Writes the 104th's legislation index into index.html: the JSON seed the page reads, and
// the ready-made range list it shows before any script runs. Both come from one value.
import {rangeGridMarkup} from '../web/classic/legislation-index.mjs';

const seedPattern = /(<script type="application\/json" id="legislation-seed">)[\s\S]*?(<\/script>)/;
const gridPattern = /(<template id="legislation-ranges">)[\s\S]*?(<\/template>)/;

export function readLegislationSeed(html) {
  const m = html.match(seedPattern);
  if (!m) throw Error('index.html has no legislation seed');
  return JSON.parse(html.slice(m.index + m[1].length, m.index + m[0].length - m[2].length));
}
export function readLegislationGrid(html) {
  const m = html.match(gridPattern);
  if (!m) throw Error('index.html has no ready-made range list');
  return html.slice(m.index + m[1].length, m.index + m[0].length - m[2].length);
}
export function writeLegislationSeed(html, seed) {
  if (!seedPattern.test(html) || !gridPattern.test(html)) throw Error('index.html is missing the legislation seed or range list');
  return html
    .replace(seedPattern, (_, a, b) => a + JSON.stringify(seed) + b)
    .replace(gridPattern, (_, a, b) => a + rangeGridMarkup(seed.groups) + b);
}
