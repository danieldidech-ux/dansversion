import {copyFile, cp, mkdir, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {classicAssets} from './asset-list.mjs';

const target=resolve('dist-ogilga');
await mkdir(target,{recursive:true});
for (const file of classicAssets) {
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
