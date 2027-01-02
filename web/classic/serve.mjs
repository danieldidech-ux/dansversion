import {createLiveHearings} from './hearing-live-source.mjs';
const liveHearings=createLiveHearings();
import {createMediaDirectory} from './media-source.mjs';
const mediaDirectory=createMediaDirectory();
import {sourceLinks} from '../../source-links.mjs';
import {assemblyContext} from './assembly-context.mjs';
import {currentAssembly} from './assembly-lifecycle.mjs';
import {archiveCookie,archiveRecord} from './archive-source.mjs';
import {createSponsorBatches,savedSponsorRange} from './sponsor-batches.mjs';
const sponsorReaders=new WeakMap();
import {billRecord} from './bill-api.mjs';
import {createReportSource} from './report-source.mjs';
import {gzipSync} from 'node:zlib';
const reports=createReportSource();
import { tenureIndex, memberService } from './tenure.mjs';
import { readFileSync } from 'node:fs';
import {classicAssets,assetType} from './asset-list.mjs';

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ...classicAssets.filter(file=>file!=='index.html').map(file=>['/'+file,[file,assetType(file)]]),
  ['/api-url.mjs', ['api-url.mjs', 'text/javascript']],
  ['/reader-panels.mjs', ['../reader-panels.mjs', 'text/javascript']]
].map(([path, [file, type]]) => [path, {type, body:readFileSync(new URL(file, import.meta.url))}]));

const types = new Set(['SB','HB','SR','HR','SJR','HJR','SJRCA','HJRCA','EO','JSR','AM']);
function numeric(value, max) {
  if (!/^\d{1,7}$/.test(value ?? '')) return null;
  const n = Number(value);
  return n > 0 && n <= max ? n : null;
}
// The current assembly's official identifiers come from ILGA (assembly-context.mjs);
// for the 104th they are 18 and 114.
let context={id:18,regularSession:114};
function rangeUrl(type, first, last) {
  const url = new URL('https://ilga.gov/Legislation/RegularSession/' + type);
  url.search = new URLSearchParams({DocTypeID:type,GaId:String(context.id),SessionId:String(context.regularSession),
    num1:String(first).padStart(4,'0'),num2:String(last).padStart(4,'0')});
  return url.href;
}
// Construct only the public ILCS directory and text URLs. Ignore client origins.
function statuteSource(params) {
  const part = params.get('part') || 'Chapters';
  if (!['Chapters','Acts','Articles','details'].includes(part)) return null;
  const url = new URL('/Legislation/ILCS/'+part,'https://www.ilga.gov');
  if (part === 'Chapters') return url;
  for (const key of ['ChapterID','ChapterNumber','ActID','SeqStart','SeqEnd','Chapter','MajorTopic','ActName','ChapAct']) {
    const value = params.get(key);
    if (!value) continue;
    if (value.length > 512 || (['ChapterID','ChapterNumber','ActID','SeqStart','SeqEnd'].includes(key) && !/^\d{1,16}$/.test(value))) return null;
    url.searchParams.set(key,value);
  }
  if (!url.searchParams.has('ChapterID') || (part !== 'Acts' && !url.searchParams.has('ActID'))) return null;
  return url;
}
function chamberSource(p) {
  const view=p.get('view'), chamber=p.get('chamber');
  const origin='https://www.ilga.gov';
  if (view==='legislation') return new URL('/Legislation',origin);
  if (!['House','Senate'].includes(chamber)) return null;
  const id=numeric(p.get('id'),999999);
  if (view==='schedules') return new URL('/'+chamber+'/Schedules'+(p.get('tab')==='legislation'?'/Legislation':''),origin);
  if (view==='rules') return new URL('/'+chamber+'/Rules',origin);
  if (view==='profile' && id) return new URL('/'+chamber+'/Members/Details/'+id+(p.get('primary')==='1'?'?Primary=True':''),origin);
  if (view==='committees') {
    if (!p.has('id')) return new URL('/'+chamber+'/Committees',origin);
    const tab=p.get('tab') || 'MembersList';
    if(id && ['HearingDetails','HearingResults'].includes(tab)) {
      const hearing=numeric(p.get('hearing'),9999999);if(!hearing)return null;
      if(tab==='HearingDetails')return new URL('/'+chamber+'/Hearings/Details/'+id+'/'+hearing,origin);
      const source=new URL('/'+chamber+'/Hearings/Results',origin);
      const view=p.get('resultView')||'Bill';if(!['Bill','Vote','SubjectMatter'].includes(view))return null;
      source.search=new URLSearchParams({CommitteeId:id,HearingId:hearing,View:view});
      for(const key of ['CClerkVoteId','LegislationDocumentId','LegislationId']){
        const value=p.get(key);if(value!==null){if(!/^\d{1,9}$/.test(value))return null;source.searchParams.set(key,value);}
      }
      return source;
    }
    if (id && ['MembersList','Bills','Hearings'].includes(tab)) return new URL('/'+chamber+'/Committees/'+tab+'/'+id,origin);
  }
  return null;
}
export async function serveClassic(req, res, url, reader, loadPage) {
  function answer(status, body = '', type = 'text/plain', headers = {}) {
    // The static site calls this API cross-origin. Without this header on every
    // API answer, a 400/404/502 reaches the page only as an opaque network error.
    const cors=url.pathname.startsWith('/classic/api/')?{'access-control-allow-origin':'*','cache-control':'no-store'}:{};
    res.writeHead(status, {'content-type':type,'x-content-type-options':'nosniff',...cors,...headers});
    res.end(req.method === 'HEAD' ? undefined : body);
  }
  if (!['GET','HEAD'].includes(req.method)) return answer(405,'','text/plain',{allow:'GET, HEAD'});
  if (url.pathname === '/classic') return answer(308,'','text/plain',{location:'/classic/'+url.search});
  const route = url.pathname.slice('/classic'.length);
  if(/^\/records\/(?:\d{2,3}-(?:(?:House|Senate)-(?:Journals|Transcripts)|debates)\.json|text\/[a-f0-9]{64}\.json\.gz|files\/[a-f0-9]{64}\.(?:pdf|json\.gz))$/.test(route)){
    try{return answer(200,readFileSync(new URL('.'+route,import.meta.url)),route.endsWith('.pdf')?'application/pdf':route.endsWith('.gz')?'application/octet-stream':'application/json',{'cache-control':route.includes('/files/')?'public, max-age=31536000, immutable':'public, max-age=86400'});}catch{return answer(404);}
  }
  if(/^\/bluebooks\/(?:\d{2,3}-book\.json|(?:modern-)?catalog\.json|pages\/\d{2,3}\/\d+\.(?:jpg|pdf|json))$/.test(route)){try{const type=route.endsWith('.jpg')?'image/jpeg':route.endsWith('.pdf')?'application/pdf':'application/json';return answer(200,readFileSync(new URL('.'+route,import.meta.url)),type,{'cache-control':'public, max-age=86400'});}catch{return answer(404);}}
  if(/^\/(?:bluebooks\/\d{2,3}\.json|archive-bills\/[A-Za-z0-9-]+\.json\.gz)$/.test(route)){try{return answer(200,readFileSync(new URL('.'+route,import.meta.url)),route.endsWith('.gz')?'application/octet-stream':'application/json',{'cache-control':'public, max-age=86400'});}catch{return answer(404);}}
  if(/^\/archive-snapshots\/[a-f0-9]{64}\.json\.gz$/.test(route)){
    try{return answer(200,readFileSync(new URL('.'+route,import.meta.url)),'application/octet-stream',{'cache-control':'public, max-age=86400'});}catch{return answer(404);}
  }
  if(/^\/bill-snapshots\/10[45]-(?:SB|HB|SR|HR|SJR|HJR|SJRCA|HJRCA|EO|JSR|AM)\d{4,7}(?:-text)?\.json\.gz$/.test(route)){
    try{return answer(200,readFileSync(new URL('.'+route,import.meta.url)),'application/octet-stream',{'cache-control':'public, max-age=300'});}catch{return answer(404);}
  }
  if(/^\/district-maps\/(?:(?:House|Senate)-\d{1,3}(?:-roads)?|state-(?:House|Senate)|overview|places)\.json$/.test(route)){
    try{return answer(200,readFileSync(new URL('.'+route,import.meta.url)),'application/json',{'cache-control':'public, max-age=86400'});}catch{return answer(404);}
  }
  if(/^\/snapshots\/[A-Za-z0-9-]+\.json\.gz$/.test(route)){
    try{return answer(200,readFileSync(new URL('.'+route,import.meta.url)),'application/octet-stream',{'cache-control':'public, max-age=300'});}catch{return answer(404);}
  }
  const asset = assets.get(route);
  if (asset) return answer(200,asset.body,asset.type,{'cache-control':'no-cache'});
  const p=url.searchParams, type=p.get('type'), chamber=p.get('chamber');
  let result;
  try {
    // After the handover, current records wait for ILGA to publish the new assembly's
    // identifiers rather than reading the previous assembly under the new heading.
    const assemblyNeutral=['/api/archive','/api/assembly-context','/api/admincode','/api/constitution','/api/statutes','/api/media','/api/live-hearings','/api/public-act','/api/report','/api/reports','/api/bill-votes','/api/statute-bills'];
    if(route.startsWith('/api/')&&!assemblyNeutral.includes(route)){
      const current=await assemblyContext(loadPage);
      if(!current.ready||!current.regularSession)return answer(503,'ILGA has not yet published the new General Assembly','text/plain',{'retry-after':'60','access-control-allow-origin':'*','cache-control':'no-store'});
      context={id:current.id,regularSession:current.regularSession};
    }
    if(route==='/api/admincode'){
      const title=p.get('title'),part=p.get('part');
      const source=new URL('/agencies/JCAR/AdminCode','https://www.ilga.gov');
      if(title!==null){
        if(!/^\d{3}$/.test(title))return answer(400,'Invalid title');
        source.pathname='/agencies/JCAR/Parts';
        source.searchParams.set('TitleDescription','TITLE '+Number(title));
        source.searchParams.set('TitleID',title);
      }
      if(part!==null){
        if(!/^\d{8}$/.test(part)||!part.startsWith(title))return answer(400,'Invalid part');
        source.pathname='/agencies/JCAR/EntirePart';
        source.search=new URLSearchParams({titlepart:part});
      }
      const page=await loadPage(source.href);
      const html=page.html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ||
        page.html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1];
      if(!html||!(/TITLE\s*\d+|TitleID=|TitlePart=|ADMINISTRATIVE CODE/i.test(html)))throw Error('Administrative Code unavailable');
      result={markup:html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,''),officialUrl:page.officialUrl,retrievedAt:page.retrievedAt};
    }else if(route==='/api/live-hearings'){
      if(!['House','Senate'].includes(chamber))return answer(400,'Invalid chamber','text/plain',{'access-control-allow-origin':'*'});
      result=await liveHearings(chamber);
    }else if(route==='/api/media'){
      if(!['House','Senate'].includes(chamber))return answer(400,'Invalid chamber','text/plain',{'access-control-allow-origin':'*'});
      try{result=await mediaDirectory(chamber);}catch{return answer(503,'Live availability unavailable','text/plain',{'access-control-allow-origin':'*','cache-control':'no-store'});}
    }else if(route==='/api/report'||route==='/api/reports'){
      // Legislative Reports of the current assembly or an earlier one (reports.mjs).
      const ga=numeric(p.get('ga')||String(currentAssembly()),currentAssembly());
      if(!ga)return answer(400,'Invalid assembly');
      if(route==='/api/reports')result=await reports.list(ga);
      else{
        if(ga>104&&!(await assemblyContext(loadPage)).ready)return answer(503,'ILGA has not yet published the new General Assembly','text/plain',{'retry-after':'60'});
        result=await reports.report(ga,p,loadPage);
        if(!result)return answer(400,'Invalid report');
        if(result.missing)return answer(404,'Report not issued');
      }
      const body=JSON.stringify(result),packed=body.length>20000&&/\bgzip\b/.test(req.headers['accept-encoding']||'');
      return answer(200,packed?gzipSync(body):body,'application/json',{'cache-control':'public, max-age=60',vary:'accept-encoding',...(packed?{'content-encoding':'gzip'}:{})});
    }else if(route==='/api/bill-votes'){
      // Floor votes on one bill, by district (vote-map.mjs).
      const ga=numeric(p.get('ga')||String(currentAssembly()),currentAssembly()),number=numeric(p.get('number'),9999999),session=p.get('session');
      if(!ga||!types.has(type)||!number||session&&!/^\d{1,5}$/.test(session))return answer(400,'Invalid bill');
      const body=JSON.stringify(await reports.votes(ga,type+number,session)),packed=body.length>2000&&/\bgzip\b/.test(req.headers['accept-encoding']||'');
      return answer(200,packed?gzipSync(body):body,'application/json',{'cache-control':'public, max-age=60',vary:'accept-encoding',...(packed?{'content-encoding':'gzip'}:{})});
    }else if(route==='/api/statute-bills'){
      // This session's bills that name each section of an act, or one section (statute-bills.mjs).
      const ga=numeric(p.get('ga')||String(currentAssembly()),currentAssembly()),act=p.get('act')||'',section=p.get('section');
      if(!ga||!/^\d{1,4}-[\d.]{1,8}$/.test(act)||section!==null&&(!section||section.length>80))return answer(400,'Invalid section');
      const body=JSON.stringify(await reports.statutes(ga,act,section)),packed=body.length>2000&&/\bgzip\b/.test(req.headers['accept-encoding']||'');
      return answer(200,packed?gzipSync(body):body,'application/json',{'cache-control':'public, max-age=60',vary:'accept-encoding',...(packed?{'content-encoding':'gzip'}:{})});
    }else if(route==='/api/assembly-context'){result=await assemblyContext(loadPage);
    }else if(route==='/api/archive') {
      if(Number(p.get('ga'))===105)await assemblyContext(loadPage);
      try{result=await archiveRecord(p.get('ga'),p.get('source')||'/Legislation',loadPage,{fresh:p.get('refresh')==='1'});}catch{return answer(502,'Historical record unavailable');}
    } else if (route === '/api/range-sponsors') {
      const first=numeric(p.get('first'),9999999),last=numeric(p.get('last'),9999999);
      if(!types.has(type)||!first||!last||last<first||last-first>=100)return answer(400,'Invalid range');
      if(!sponsorReaders.has(reader))sponsorReaders.set(reader,createSponsorBatches(reader));
      result=sponsorReaders.get(reader).get(type+':'+first+':'+last,rangeUrl(type,first,last));
      // Clients already displaying a snapshot only need progress until a refresh completes.
      if(result.pending&&p.get('pending')==='metadata')result={...result,bills:[]};
    } else if (route === '/api/constitution') {
      const page=p.get('page')||'conmain.htm';
      if(!/^con[a-z0-9]{1,24}\.html?$/i.test(page))return answer(400,'Invalid Constitution page');
      const official=await loadPage('https://'+(page==='conmain.htm'?'www.ilga.gov':'lrb.ilga.gov')+'/Commission/lrb/'+page);
      const markup=official.html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]||official.html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1];
      if(!markup)throw Error('Constitution text unavailable');
      result={markup:markup.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,''),officialUrl:official.officialUrl,retrievedAt:official.retrievedAt};
    } else if (route === '/api/public-act') {
      const id=p.get('number');if(!/^\d{3}-\d{4}$/.test(id||'')||!Number(id.slice(0,3))||!Number(id.slice(4)))return answer(400,'Invalid Public Act');
      const official=await loadPage('https://www.ilga.gov/Legislation/PublicActs/View/'+id);
      const markup=official.html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1];
      if(!markup||!new RegExp('Public Act\\s*'+id).test(markup)||!markup.includes('billtextanchor'))return answer(502,'Public Act text unavailable');
      result={markup:markup.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,''),officialUrl:official.officialUrl,retrievedAt:official.retrievedAt};
      if(/too large for display/i.test(markup)){
        const path=new RegExp('^/documents/legislation/PublicActs/0*'+Number(id.slice(0,3))+'/'+id+'\\.html?$','i');
        const links=sourceLinks(markup,official.officialUrl),printPath='/legislation/publicacts/printerfriendly/'+id;
        const source=links.find(u=>u.pathname.toLowerCase()===printPath&&!u.search&&!u.hash)||links.find(u=>['www.ilga.gov','ilga.gov'].includes(u.hostname)&&path.test(u.pathname)&&!u.search&&!u.hash);
        if(!source)return answer(502,'Public Act full text unavailable');
        const full=await loadPage(source.href),text=full.html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1];
        if(!text||!new RegExp('Public Act\\s*'+id).test(text))return answer(502,'Public Act full text identity mismatch');
        result.textMarkup=text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'');result.textUrl=full.officialUrl;
      }
    } else if (route === '/api/acts') {
      const first = numeric(p.get('first'),99999);
      if (p.has('first') && (!first || first % 100 !== 1)) return answer(400,'Invalid public act range');
      result = await reader.publicActs(first);
    } else if (['/api/statutes','/api/chamber'].includes(route)) {
      const source = route === '/api/statutes' ? statuteSource(p) : chamberSource(p);
      if (!source) return answer(400,'Invalid statute reference');
      const scheduleAssembly=route==='/api/chamber'&&p.get('view')==='schedules'?(await assemblyContext(loadPage)).number:null;
      const official = await loadPage(source.href,false,scheduleAssembly>104?scheduleAssembly:null);
      const main = official.html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
      if (!main) return answer(502,'Official statute page unavailable');
      result = {markup:main[1].replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,''),
        officialUrl:official.officialUrl,retrievedAt:official.retrievedAt};
      if(route==='/api/chamber' && p.get('view')==='schedules'){
        if(!/Daily Calendar|Hearing Schedules|Session Schedule|Legislation In Hearings|Legislation in Committee/i.test(result.markup))return answer(502,'Schedules unavailable');
        if(p.has('pdf')){
          // Only serve a PDF currently linked by the selected chamber's schedule.
          const target=sourceLinks(result.markup,result.officialUrl).find(u=>u.href===p.get('pdf') &&
            !u.username && !u.password && !u.port && /\.pdf$/i.test(u.pathname));
          if(!target)return answer(404,'Schedule document unavailable');
          const signal=AbortSignal.timeout(25000);
          let pdf,next=target;
          for(let i=0;i<5;i++){
            if(next.protocol!=='https:'||!['www.ilga.gov','ilga.gov','lrb.ilga.gov'].includes(next.hostname)||next.username||next.password||next.port)throw Error('Unexpected schedule redirect');
            pdf=await fetch(next,{redirect:'manual',signal,headers:{accept:'application/pdf','user-agent':'OGILGA archive capture',referer:result.officialUrl,cookie:archiveCookie(scheduleAssembly)}});
            if(pdf.ok)break;
            await pdf.body?.cancel();
            if(![301,302,303,307,308].includes(pdf.status)||!pdf.headers.has('location'))break;
            next=new URL(pdf.headers.get('location'),next);
          }
          if(!pdf.ok)return answer(502,'Schedule document unavailable');
          const chunks=[];
          let size=0;
          for await(const chunk of pdf.body){
            size+=chunk.length;
            if(size>24000000)throw Error('Schedule document too large');
            chunks.push(chunk);
          }
          const bytes=Buffer.concat(chunks);
          if(bytes.subarray(0,5).toString()!=='%PDF-')return answer(502,'Invalid document');
          return answer(200,bytes,'application/pdf',{'access-control-allow-origin':'*','cache-control':'public, max-age=300','content-disposition':'inline'});
        }
      }
      if(p.get('tab')==='HearingResults') {
        result.witnesses={};
        for(const key of ['proponent','opponent','nopos']) {
          const scripts=[...official.html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
          const raw=scripts.find(m=>new RegExp('\\bid=["\\\']witness-'+key+'-data["\\\']','i').test(m[1]))?.[2];
          if(raw){const list=JSON.parse(raw);if(!Array.isArray(list))throw Error('Invalid witness data');result.witnesses[key]=list;}
        }
      }
    } else if (['/api/range','/api/sponsors','/api/bill-link','/api/bill'].includes(route)) {
      const number = numeric(p.get('number'),9999999);
      if (!types.has(type) || !number) return answer(400,'Invalid bill');
      const first = numeric(p.get('first'),9999999) || Math.floor((number-1)/100)*100+1;
      const last = numeric(p.get('last'),9999999) || first+99;
      if (last<first || last-first>=300 || number<first || number>last) return answer(400,'Invalid range');
      // A bill already in the bundled catalog has a verified official URL. Use it
      // directly so a cold feed makes one upstream request for a bill, not two.
      const catalogued = route === '/api/range' ? null :
        savedSponsorRange(type+':'+first+':'+last).find(row=>Number(row.number.slice(type.length))===number);
      const index = catalogued ? {bills:[catalogued]} : await reader.range(rangeUrl(type,first,last));
      if (route === '/api/range') {
        const key=type+':'+first+':'+last,saved=new Map((sponsorReaders.get(reader)?.peek(key)||savedSponsorRange(key)).map(b=>[b.number,b]));
        result={...index,bills:index.bills.map(b=>b.summary?b:{...b,...(saved.has(b.number)?{summary:saved.get(b.number).summary,sponsorRetrievedAt:saved.get(b.number).retrievedAt,stale:true}:{} )})};
      }
      else {
        const bill = index.bills.find(row=> Number(row.number.slice(type.length)) === number);
        if (!bill) return answer(404,'Bill unavailable');
        if (route === '/api/bill-link') return answer(302,'','text/plain',{location:'/classic/?'+new URLSearchParams({view:'bill',type,number})});
        result = route === '/api/bill' ? {...await billRecord(bill,p,loadPage,reader),ga:currentAssembly(),gaId:context.id} : await reader.summary(bill.url);
      }
    } else if (['/api/members','/api/service','/api/tenure'].includes(route)) {
      if (chamber !== 'House' && chamber !== 'Senate') return answer(400,'Invalid chamber');
      const id = numeric(p.get('id'),999999);
      if (route === '/api/service' && !id) return answer(400,'Invalid member');
      const index = await reader.members(chamber);
      if (route === '/api/members') result = index;
      else if (route === '/api/tenure') result = {...index,...tenureIndex(chamber,index.members,reader)};
      else {
        const member = [...index.members,...index.former||[]].find(m=>Number(new URL(m.url).pathname.split('/').filter(Boolean).at(-1))===id);
        if (!member) return answer(404,'Member unavailable');
        result = await memberService(reader,member.url);
      }
    } else return answer(404);
    return answer(200,JSON.stringify(result),'application/json',{'cache-control':'no-store','access-control-allow-origin':'*'});
  } catch {
    return answer(502,'Could not verify official data');
  }
}
