// Test-branch helper: checks how ILGA's reports behave for earlier assemblies.
import {writeFileSync,mkdirSync,rmSync} from 'node:fs';
const out='report-probe/out/',base='https://www.ilga.gov';rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true});
const rows=[];
const get=async(name,path,ga,id,max=90000)=>{const t=Date.now();try{const r=await fetch(base+path,{signal:AbortSignal.timeout(90000),headers:{'user-agent':'DansVersion-ILGA-Feed/1.0',cookie:'ILGA.Web.GAId='+id+'; ILGA.Web.GANum='+ga}});const x=await r.text(),m=x.match(/<main[\s\S]*?<\/main>/i)?.[0]||x;rows.push({name,path,ga,status:r.status,bytes:x.length,ms:Date.now()-t,links:(m.match(/BillStatus/gi)||[]).length,labels:[...new Set(m.match(/\d+(?:st|nd|rd|th) General Assembly/g))]});writeFileSync(out+name+'.html',m.slice(0,max));}catch(e){rows.push({name,path,ga,error:String(e.cause||e)});}};
const jobs=[];
for(const [ga,id] of [[104,18],[103,17],[102,16],[98,12],[93,3],[90,7],[85,2],[77,29]])jobs.push(['index-'+ga,'/Reports',ga,id,130000]);
for(const [ga,id] of [[103,17],[98,12],[93,3],[90,7]]){jobs.push(['cr6-'+ga,'/Reports/Preview?t=cr&k=6&ga='+id+'&y=1&h=X',ga,id]);jobs.push(['cr16-'+ga,'/Reports/Preview?t=cr&k=16&ga='+id+'&y=1&h=X',ga,id]);}
jobs.push(['dir3-103','/Reports/Preview?t=dir&k=3&ga=17&d=02/17/2023&h=X',103,17]);
for(const [r,c] of [['CalendarConsentBillListRpt','H'],['RulesCommitteeRpt','H'],['RulesCommitteeRpt','S'],['CommitteeBillListRpt','H'],['CommitteeBillListRpt','S'],['SubCommitteeBillListReport','H'],['SubCommitteeBillListReport','S']]){jobs.push([r+c+'-104','/reports/inquiry?Report='+r+'&ChamberID='+c,104,18]);jobs.push([r+c+'-103','/reports/inquiry?Report='+r+'&ChamberID='+c,103,17]);}
jobs.push(['SponsorS-104','/reports/inquiry?Report=SponsorBillListRpt&ChamberID=S',104,18]);jobs.push(['SponsorS-103','/reports/inquiry?Report=SponsorBillListRpt&ChamberID=S',103,17]);
for(const p of ['103MemberVotes.csv','102MemberVotes.csv'])jobs.push(['votes-'+p,'/documents/reports/static/'+p,103,17,2000]);
let k=0;await Promise.all(Array.from({length:3},async()=>{while(k<jobs.length)await get(...jobs[k++]);}));
writeFileSync(out+'rows.json',JSON.stringify(rows,null,1));
