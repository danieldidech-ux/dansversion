import {copyFile, cp, mkdir, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const target=resolve('dist-ogilga');
await mkdir(target,{recursive:true});
for (const file of ['schedule-data.mjs','chairs.mjs','directory.mjs','floor-index-data.mjs','hearing-live.mjs','media.mjs','media-rooms.mjs','records.mjs','statute-citations.mjs','public-act.mjs','bootstrap.mjs','assembly-lifecycle.mjs','archive-sessions.mjs','bluebooks.mjs','bluebook-library.mjs','archive-bill-data.mjs','archive-colors.mjs','assemblies.mjs','archives.mjs','archive-cache.mjs','archive-index.mjs','member-roster.mjs','snapshot-key.mjs','saved-pages.mjs','constitution.mjs','sponsor-index-data.mjs','sponsor-index.mjs','bill-index-data.mjs','bill-range-cache.mjs','bill-data.mjs','bill-navigation.mjs','legislation-index.mjs','bill.mjs','bill-url.mjs','index.html','mast.png','classic.mjs','bill-rows.mjs','public-acts.mjs','chambers.mjs','statutes.mjs','service-time.mjs','service-House.json','service-Senate.json']) {
  await copyFile(new URL(file,import.meta.url),resolve(target,file));
}
await copyFile(new URL('../reader-panels.mjs',import.meta.url),resolve(target,'reader-panels.mjs'));
const base=new URL('/classic/api/',process.env.PUBLIC_FEED_ORIGIN);
if (base.protocol!=='https:') throw Error('Expected HTTPS feed');
await writeFile(resolve(target,'api-url.mjs'),'export const apiBase='+JSON.stringify(base.href)+';\n');



await cp(new URL('./snapshots/',import.meta.url),resolve(target,'snapshots'),{recursive:true});

await cp(new URL('./archive-snapshots/',import.meta.url),resolve(target,'archive-snapshots'),{recursive:true});

await cp(new URL('./bluebooks/',import.meta.url),resolve(target,'bluebooks'),{recursive:true});
await cp(new URL('./archive-bills/',import.meta.url),resolve(target,'archive-bills'),{recursive:true});

await cp(new URL('./records/',import.meta.url),resolve(target,'records'),{recursive:true});

await cp(new URL('./bill-snapshots/',import.meta.url),resolve(target,'bill-snapshots'),{recursive:true});

await import('../../scripts/build-schedules.mjs');
