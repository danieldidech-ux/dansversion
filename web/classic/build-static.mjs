import {copyFile, cp, mkdir, writeFile, readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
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



// Version every module reference with one build id. Browsers may then keep modules for a
// day and serve them instantly afterwards while checking in the background (render.yaml),
// and a new deploy can never mix old and new modules because every URL changes.
{
  const files=[...classicAssets.filter(f=>/\.(mjs|html)$/.test(f)),'reader-panels.mjs','api-url.mjs'];
  const texts=new Map();for(const f of files)texts.set(f,await readFile(resolve(target,f),'utf8'));
  const build=createHash('sha256').update([...texts].map(([f,t])=>f+'\0'+t).join('\0')).digest('hex').slice(0,12);
  const specifier=/((?:\bfrom\s*|\bimport\s*\(\s*|<script type="module" src=)["'])(\.\/[\w-]+\.mjs)(["'])/g;
  const graph=new Map();
  for(const [f,t] of texts){
    graph.set(f,[...t.matchAll(/\bfrom\s*["']\.\/([\w-]+\.mjs)["']/g)].map(m=>m[1]));
    texts.set(f,t.replace(specifier,(_,a,path,b)=>a+path+'?v='+build+b));
  }
  // Fetch the startup chain in parallel instead of one module after another.
  const preload=new Set(),queue=['bootstrap.mjs','classic.mjs'];
  while(queue.length){const f=queue.pop();if(preload.has(f))continue;preload.add(f);queue.push(...(graph.get(f)||[]));}
  const links=[...preload].sort().map(f=>'<link rel="modulepreload" href="./'+f+'?v='+build+'">').join('');
  texts.set('index.html',texts.get('index.html').replace('</head>',links+'</head>'));
  for(const [f,t] of texts){
    // Fail the build rather than publish a module reference without the version.
    const bare=[...t.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|src=|href=)["'](\.\/[\w-]+\.mjs)["']/g)];
    if(bare.length)throw Error(f+' has an unversioned module reference: '+bare[0][1]);
    await writeFile(resolve(target,f),t);
  }
  if(preload.has('sponsor-index-data.mjs'))throw Error('The saved sponsor index must not load on every page');
  console.log('Module version',build,'· preloading',preload.size,'modules');
}

await cp(new URL('./snapshots/',import.meta.url),resolve(target,'snapshots'),{recursive:true});
await cp(new URL('./district-maps/',import.meta.url),resolve(target,'district-maps'),{recursive:true});

await cp(new URL('./archive-snapshots/',import.meta.url),resolve(target,'archive-snapshots'),{recursive:true});

await cp(new URL('./bluebooks/',import.meta.url),resolve(target,'bluebooks'),{recursive:true});
await cp(new URL('./archive-bills/',import.meta.url),resolve(target,'archive-bills'),{recursive:true});

await cp(new URL('./records/',import.meta.url),resolve(target,'records'),{recursive:true});

await cp(new URL('./bill-snapshots/',import.meta.url),resolve(target,'bill-snapshots'),{recursive:true});

await import('../../scripts/build-schedules.mjs');
