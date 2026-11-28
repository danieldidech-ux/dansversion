import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {rootCertificates,setDefaultCACertificates} from 'node:tls';
setDefaultCACertificates([...rootCertificates,readFileSync('sectigo-ovr40.pem','utf8')]);
mkdirSync('av-evidence',{recursive:true});
for(const chamber of ['House','Senate']){
try{
 const url='https://www.ilga.gov/'+chamber+'/AudioVideo';
 const r=await fetch(url,{signal:AbortSignal.timeout(30000)});
 const html=await r.text();writeFileSync('av-evidence/'+chamber+'.html',html);
 console.log(JSON.stringify({chamber,url:r.url,status:r.status,headers:Object.fromEntries(r.headers),length:html.length}));
 console.log(html.split('\n').filter(l=>/iframe|<video|<audio|<source|script |m3u8|\.mpd|stream|videojs|player|jwplayer|data-video|data-audio/i.test(l)).join('\n').slice(0,45000));
}catch(e){console.log(chamber,String(e));}
}