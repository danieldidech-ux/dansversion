# Historical data and assembly handover

Historical pages are isolated by General Assembly and official source URL. Closed-assembly snapshots do not expire or trigger routine ILGA refreshes. Bundled snapshots survive service restarts. Additional pages are saved in the visitor's browser and the feed's bounded memory cache; a previously uncaptured or evicted page may require one fetch. The free Render feed has no persistent disk, so it is important to commit final captures into the repository.

## Blue Books

The legislative sections of 23 editions are preserved in `web/classic/bluebooks`: assemblies 77–98 (1971–2014) and 100 (2017–2018). `catalog.json` and `modern-catalog.json` describe the captured editions. Each `<ga>-book.json` is the searchable page manifest, with the publication coverage, original source, OCR text, byte counts and SHA-256 checksums. The reader serves every scan and PDF from OGILGA itself, with no external source request needed. Original-source links remain available for attribution. These files are committed to GitHub and included in both Render deployments; they are not temporary caches or dependent on the feed's ephemeral disk.

For assemblies 77–94, `scripts/capture-bluebooks.py` saves the State Library's original JPEG downloads and OCR. For 95–98 and 100, `scripts/capture-modern-bluebooks.py` preserves exact PDF pages extracted from the official electronic volumes, plus readable JPEG previews and text. The source PDF's checksum is retained. Saved PDF downloads are provided where the source is PDF; older scans can be printed or saved as PDF from the native reader. Never present an OCR transcript as a verified transcription: the scan remains the authority.

Native rosters cover assemblies 77–92. Assemblies 87–92 use the preserved legislative biography headings (59 senators and 118 representatives per edition), restoring member lists where ILGA has no electronic roster. Biography entries can reflect replacements after the printed alphabetical roster, so the publication coverage note is retained. The 77th has 58 senators and 177 representatives, with three representatives in each of 59 districts. Assemblies 78–82 have 59 senators and 177 representatives. Assemblies 83–92 have 59 senators and 118 representatives. Districts, parties and biography page references come from the respective editions. Michael J. Madigan, omitted from the 77th's printed alphabetical roster, is included from his District 27 biography on page 228. Names and OCR punctuation have been normalized against the printed pages, including Willer, Giorgi, McMaster and del Valle. Later editions supplement the existing ILGA records through the searchable Blue Book reader. Do not infer precise service dates from edition years or treat a publication as an exhaustive record of later vacancies.

The 2015–2016 edition was not published. Editions after 2017–2018 have not yet been captured in this collection; do not silently substitute another edition. Capture scripts are resumable for the older scans. Check every manifest and run `tests/bluebook-preservation.test.mjs` before publishing. The browser preservation test blocks all external origins and API calls and checks saved biographies, search, paging and PDF downloads on phone and desktop.

## Statute source links

Source-note Public Act identifiers open native act text. The three Township Code examples are bundled. For large acts, use the official printer-friendly full text instead of the truncated View page; 101-0081 is seeded from the identical official FTP text. Preserve underlining, strikeouts and all text. Full documents use the same serialized 64 MiB legal-document fetch budget as large statutes.

## Bill colors

`scripts/capture-archive-bills.mjs` captures official static XML histories from `https://ftp.ilga.gov/Legislation/<GA>/BillStatus/XML/`. Every identity includes assembly, special session number, type, and bill number. `archive-sessions.mjs` maps ILGA's session IDs to the corresponding numbered special sessions, sourced from each assembly's special-session index. An unknown session gets no guessed color. The action classifier follows the current site's precedence: signed, vetoed, passed both/pending Governor, active substantive committee assignment, then opposite-chamber activity. A veto override is not mislabeled as a Governor signature.

The initial complete capture contains 150,215 official XML records across assemblies 93–103 with zero failed records in the manifest. Abbreviated XML filename types and explicit special-session title prefixes are normalized and validated.

Use `ARCHIVE_GAS=104 node scripts/capture-archive-bills.mjs` after the 104th has closed to capture its final bill pack and color index. Check `archive-bills/manifest.json` for failures before deploying. The capture is deliberately bounded to eight concurrent static-file requests.

## 105th handover

The effective instant is `2027-01-13T18:00:00Z` (noon America/Chicago), as specified by the site owner. The shared lifecycle module controls routing, archive status, and cache policy. At that instant the bootstrap routes current member, bill, committee, rules, and Public Act pages through the assembly-scoped native reader. It obtains the 105th's actual GA and regular-session IDs from ILGA; it never infers them by adding one. Missing or mismatched official metadata produces a retry state, never a 104th roster relabeled as the 105th.

The legacy reader is pinned by cookie to the 104th, including after the handover, so a cache miss cannot pollute its 104th snapshots with 105th data. New-assembly browser caches have separate assembly keys. Tabs left open across the boundary reload when they become visible or within 30 seconds. Statutes and the Constitution remain shared legal-reference pages.

`scripts/seed-closing-assembly.mjs` preserves existing member, profile, committee, and bill-range snapshots as 104th archive baselines. A closing-assembly snapshot captured before the handover renders immediately and receives one post-handover refresh before becoming frozen. Commit final captures after the transition to retain them across server restarts and browser eviction. Preflight the official selector and all new-assembly routes before the handover; test the actual source once the 105th is published. Fixture tests cannot guarantee ILGA's future publishing time or URL behavior.

## Native journals and transcripts

The 104th General Assembly now has native House and Senate journal/transcript directories and document readers. The initial capture preserves 440 PDFs (116 House journals, 113 House transcripts, 96 Senate journals, 115 Senate transcripts) in `web/classic/records/files/`, with source URLs, byte counts, SHA-256 checksums and capture dates in four manifests. Files are hosted with the site, so viewing them does not depend on ILGA being online.

`?view=journals&chamber=House` and `?view=transcripts&chamber=House` default to the current assembly. An explicit `ga=104` retains the closed assembly after the handover. The existing historical archive directories remain frozen; their older PDFs have not been bulk-copied by this change.

There is no browser polling or automatic refresh of saved documents. To add newly published records, run the **Preserve journals and transcripts** workflow (blank assembly input uses the current assembly), review the resulting manifest additions, and deploy the static site. The capture checks the four directory pages and downloads only previously unseen documents. Existing files are checksum-verified and retained, including records later removed from the official list. Closed captured directories are frozen. The 104th gets a final post-transition index capture before freezing; the default capture then also handles the 105th.

To preserve another historical assembly, supply its number to the workflow. Source coverage before the 93rd is not available in the currently saved electronic journal/transcript directories. Do not interpret an empty directory as proof no paper records exist.

## Current bill overview snapshots

The current 104th GA bill reader serves a complete saved overview before checking ILGA. `web/classic/bill-snapshots/104-<bill>.json.gz` contains the captured markup, linked record tabs, title, synopsis, sponsors and action history for each bill in the saved catalog. `scripts/capture-bill-records.mjs` captures these directly from the assembly-scoped official page and reuses the same bill parser as the live API. The static build includes the snapshots; they do not depend on the feed server being awake.

After a successful live read, the browser retains the full overview or selected document in persistent Cache Storage, scoped to the 104th. Old records remain readable while a single shared background request checks for changes; age controls refresh timing, not whether a snapshot may be displayed. Storage is bounded (200 entries / approximately 32 MiB), with a small recent-record fallback when Cache Storage is unavailable. An evicted overview falls back to the site's snapshot. Background failures never clear a displayed record. Updates preserve reading position, expanded sections and witness filtering, and responses for a previous tab or bill cannot replace the active view.

Bills newly added after the capture may still need their first live read; subsequent successful reads are saved immediately. The capture workflow can add newly listed records when the catalog is updated. Do not reuse these 104th records as 105th data.

## Live audio and video

`?view=media&chamber=House` and `?view=media&chamber=Senate` show a native live-room directory. Each room opens the official ILGA AudioVideo page in a separate tab, with the room's `video` parameter (also used by ILGA for audio-only rooms). Virtual rooms link to their section on ILGA. OGILGA does not embed, proxy, or record broadcasts.

The public `/classic/api/media` endpoint accepts only House and Senate and reads fixed ILGA status endpoints. Requests are coalesced and cached for 15 seconds; failures clear Live indicators rather than displaying stale status as current. Bundled room links remain usable during outages. Polling pauses when the tab is hidden. Live media stays current across the assembly handover.

Tests cover metadata validation, request coalescing, stale-status handling, phone/desktop navigation, separate-tab links, audio/video destinations, absence of embedded players, and the 105th assembly transition.


### Live committee hearings

Committee directories and current committee headings pulse green when ILGA reports today's hearing as OPEN and its room feed as Online. The fixed-source `/classic/api/live-hearings?chamber=House|Senate` endpoint deduplicates today's scheduled hearings using the America/Chicago date, checks official hearing status and room availability, caches status for 20 seconds and schedules for two minutes, and clears indicators when verification fails. Historical hearing details are only highlighted if their exact hearing ID is active. Reduced-motion preferences disable animation while retaining the green highlight. The HEARING LIVE badge opens the official player in a new tab.
