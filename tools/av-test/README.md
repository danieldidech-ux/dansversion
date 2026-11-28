# OGILGA December 1 playback proof

This isolated tool tests whether an observed ILGA stream or supported player embed can run inside an OGILGA page. It does not change production navigation, scrape or relay media, record broadcasts, or claim that a listed room is currently live. The room labels are references from the official House/Senate directories, not verified source mappings.

## Build

From the repository root:

```
npm ci --prefix tools/av-test --ignore-scripts
npm run build --prefix tools/av-test
node --test tests/av-model.test.mjs
```

The standalone output is `dist-av-test/`. The branch workflow packages it as `ogilga-av-test-preview`. HLS.js 1.7.4 is pinned and included locally with its license; it is not added to the public reader bundle. Do not publish this tool as the public Audio/Video feature.

## December 1 procedure

1. Observe an actual active broadcast in the official House and Senate directories using the links in the tool. Record the room, page URL and observation time. Obtain the supported media or embed address; do not guess URLs, reuse expired signed URLs, or infer activity from a schedule or static Live label. Honor access restrictions and resolve the published reuse permission requirement before releasing an integration.
2. Open this tool under the actual intended OGILGA origin in a controlled test deployment, without adding a home-page link. A local/preview success proves only that origin: it does not establish that `ogilga.onrender.com` or `ogilga.net` is allowed. Record the visible test origin. If testing requires a different domain, report it as provisional.
3. Choose chamber/room and source method. Test a supported player embed separately from its actual media address. For extensionless HLS URLs select HLS.js explicitly. Load source, then press Play. No source is loaded automatically from URL parameters or saved browser state.
4. For direct playback, require playlist/metadata success AND advancing playback AND audible/visible confirmation. For an embed, frame-load alone is explicitly unverified; watch/listen and record the observation. Keep browser-console frame-policy errors with the test notes, because another origin's iframe cannot expose those errors or its playback state to this tool. Browser fetch errors alone cannot conclusively distinguish CORS, TLS, offline sources and network failures.
5. Test House chamber, Senate chamber and one available audio-only committee room. Use desktop Chrome and real iPhone Safari; add an available video committee or virtual room if time allows. Check stop/unload, fullscreen, interruption and restart with the Load button. This tool intentionally does not retain playback across navigation.
6. Download a separate JSON report for each source/method/device, including a failure. Queries/fragments are stripped from source URLs and raw upstream error messages are not logged. Check notes and URL paths before sharing reports, because manually entered notes or signed URL paths can still contain sensitive values. Save the reports with the project review, not as public credentials or feed configuration.

## Decision

- Direct player candidate: real media plays from the intended production origin on desktop and iPhone, with confirmed access/permissions and stable source discovery.
- Embed candidate: approved frame plays from that origin; document provider controls and mobile limitations.
- Not established: local-only success, a frame load, a fetched playlist without playable segments, a scheduled but inactive room, or a blocked/unavailable official source.

Playback compatibility is separate from permission and source discovery. This preparation contains no verified ILGA media URLs. A changing source provider can be handled by entering its observed source on the day; unsupported formats are reported instead of silently proxied or transcoded.

## Automated checks

The branch workflow runs unit checks and browser tests against locally generated color bars/tone. It tests actual HLS.js decoding, browser-native playback, audio-only playback, failure diagnostics, iframe isolation, explicit start, cleanup, report redaction and phone/desktop layout. Synthetic media proves the harness, not ILGA compatibility or real iPhone behavior. No ILGA broadcast is recorded or downloaded by CI.
