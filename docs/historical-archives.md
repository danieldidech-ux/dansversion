# Historical data and assembly handover

Historical pages are isolated by General Assembly and official source URL. Closed-assembly snapshots do not expire or trigger routine ILGA refreshes. Bundled snapshots survive service restarts. Additional pages are saved in the visitor's browser and the feed's bounded memory cache; a previously uncaptured or evicted page may require one fetch. The free Render feed has no persistent disk, so it is important to commit final captures into the repository.

## Blue Books

`web/classic/bluebooks/77.json` contains the 1971–1972 Blue Book's 58 senators and 177 representatives. The Senate then had 58 districts, while the House had three members in each of 59 districts. Names, districts, party, and publication-specific death notes come from printed pages 127–128. Michael J. Madigan, omitted from that printed alphabetical roster, is included from his District 27 biography on page 228. Every member links to the correct biography page in the State Library's Illinois Digital Archives, collection `bb`, book 34234. Charles Chew, Jr.'s suffix is normalized for display. Treat these as publication snapshots, not exhaustive records of all subsequent vacancies. Do not infer precise service start dates from an edition's year.

The native directory and profile facts are bundled JSON; scanned biographies are displayed from the State Library's public image download endpoint, with a source/transcript link retained if the image cannot load. Other missing editions still need source extraction and verification; do not silently substitute a different edition.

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
