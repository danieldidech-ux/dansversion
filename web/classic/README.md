# Saved legislative indexes

The public site ships verified bill indexes and compact sponsor snapshots. A first
visit paints the saved bill rows, sponsor links, opposite-chamber italics, and status
colors together without waiting for the feed. The feed also starts each batch from
the same snapshot after a restart. Live requests refresh data in the background.

Sponsor verification timestamps travel with each record. Browser session data and
live responses replace a snapshot only when their verification is at least as new;
an incomplete or failed response cannot erase a verified sponsor. Table updates
are applied together, and unchanged sponsor links keep their focus.

To refresh the deployment's baseline from the official feed, run from the repository
root:

```sh
python3 scripts/capture-bill-index.py
python3 scripts/capture-sponsors.py
node --test tests/bill-range-cache.test.mjs tests/sponsor-index.test.mjs tests/sponsor-batches.test.mjs
```

Commit `bill-index-data.mjs` and `sponsor-index-data.mjs`, not the capture checkpoints.
Captures resume checkpoints younger than one hour. Sponsor capture uses two batch
workers; the feed limits upstream summary work to two requests across batches.
The generated data contains only observed records and their original verification
times. Newly filed measures absent from the baseline still load through the live feed.

The classic-reader workflow tests cold phone and desktop visits with every API
blocked, several HB/SB ranges, atomic live refresh, saved reloads, sponsor links,
status colors, and Back navigation. Publish the feed before rebuilding the static site.

Member profiles (both sponsorship views), Public Acts, all reachable ILCS levels,
full statute texts, and Constitution articles have individual compressed snapshots
under `snapshots/`. `scripts/capture-pages-ci.mjs` follows official directory links,
records verification times, and fails if any linked page is missing. It resumes
existing files and writes a coverage manifest. `saved-pages.mjs` loads these files
before contacting ILGA, warms a hovered/focused destination, and retains the last
40 pages in browser storage. Background changes preserve disclosure state, focus,
and scroll position; unchanged records do not rebuild the page. Large ILCS fetches
are serialized, and source HTML honors byte-order marks and declared encodings.

Run `node --test tests/saved-pages.test.mjs tests/html-decoder.test.mjs` after the
page capture. Browser checks also verify the Constitution's rendered Article I
retains every word of the official text.
