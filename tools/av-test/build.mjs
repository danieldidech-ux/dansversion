import {mkdir,copyFile} from 'node:fs/promises';
const target=new URL('../../dist-av-test/',import.meta.url);
await mkdir(target,{recursive:true});
for(const file of ['index.html','player.mjs','model.mjs']) await copyFile(new URL(file,import.meta.url),new URL(file,target));
await copyFile(new URL('node_modules/hls.js/dist/hls.mjs',import.meta.url),new URL('hls.mjs',target));
await copyFile(new URL('node_modules/hls.js/LICENSE',import.meta.url),new URL('HLS-LICENSE.txt',target));
console.log('Built isolated dist-av-test; production files are unchanged.');
