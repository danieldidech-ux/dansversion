// Everyone who represents a county, town, township or school district, and the share of its residents in
// each member's district. Opens under a name in the tables of the District map section
// (district-map.mjs). The districts come from saved Census counts (places.json, built by
// scripts/build-place-shares.mjs); the names come from ILGA's roster, so they follow it when a
// seat changes hands and when a new General Assembly begins.
import {apiBase} from './api-url.mjs';
import {rememberRoster,savedRoster} from './member-roster.mjs';
import {memberFor,people} from './district-map.mjs';

const html=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
const SHOWN=10;

// The districts of the place a row of this district's table names. Two places can share a name;
// the one meant is the one this district covers.
export function placeDistricts(places,kind,row,chamber,district){
 const key=kind==='township'?row.name+'|'+row.county:row.name;
 return places[kind]?.[key]?.find(g=>g[chamber].some(([n])=>n===district))||null;
}
// Shares of one place, in whole percents. Parts of less than 1% say so, and the rest are rounded
// so that the column accounts for all of the place: the largest remainders round up.
export function placeShares(pops){
 const total=pops.reduce((a,b)=>a+b,0);
 if(!total)return pops.map(()=>'—');
 const raw=pops.map(p=>p*100/total),small=raw.map(r=>r<1),whole=raw.map(Math.floor);
 const tiny=pops.reduce((a,p,i)=>a+(small[i]?p:0),0);
 let left=100-Math.ceil(tiny*100/total)-whole.reduce((a,b)=>a+b,0);
 for(const i of raw.map((r,i)=>i).filter(i=>!small[i]).sort((a,b)=>(raw[b]-whole[b])-(raw[a]-whole[a]))){if(left<=0)break;whole[i]++;left--;}
 return raw.map((r,i)=>!pops[i]?'—':small[i]?'under 1%':r>99&&r<100?'over 99%':whole[i]+'%');
}
// Who holds a seat. A district missing from a roster read from ILGA just now has no member; a
// saved or unread roster cannot say that.
export function seat(chamber,district,{roster=savedRoster(chamber),live=false}={}){
 const member=memberFor(chamber,district,roster);
 return member||{name:live&&roster.members?.length?'Vacant seat':null,party:null,href:null};
}

// ILGA's roster is read once a page, the first time a reader opens a place. Until it arrives the
// saved names show; if it does not, they stay.
const live={House:false,Senate:false},open=new Set();
let asking=null;
function refreshRosters(){
 return asking||=Promise.all(['House','Senate'].map(async chamber=>{
  const r=await fetch(apiBase+'members?'+new URLSearchParams({chamber}),{signal:AbortSignal.timeout(45000)});
  if(!r.ok)throw Error('Roster unavailable');
  rememberRoster(chamber,await r.json());live[chamber]=true;
  for(const paint of open)paint();
 })).catch(()=>{asking=null;});
}

const whose={county:'',municipality:"inside today's municipal limits",township:"inside today's township lines"};
export function placeMembers({places,kind,row,name,chamber,district,showOnMap}){
 const box=html('div',null,'dmap-who-box');
 const group=placeDistricts(places,kind,row,chamber,district);
 if(!group)throw Error('No districts for '+name);
 const head=html('div',null,'dmap-who-head');head.append(html('strong','Everyone who represents '+name));
 const map=html('button','Show on map','dmap-who-map');map.type='button';map.onclick=showOnMap;head.append(map);
 box.append(head);
 const cols=html('div',null,'dmap-who-cols');box.append(cols);
 const all={House:false,Senate:false};
 function paint(){
  const focused=cols.contains(document.activeElement)?document.activeElement.dataset.seat:null;
  cols.replaceChildren(...[['House','Representative'],['Senate','Senator']].map(([body,title])=>{
   const list=group[body],shares=placeShares(list.map(x=>x[1]));
   const col=html('section'),h=html('h4',title+(list.length===1?'':'s'));h.append(html('span','Share of residents'));col.append(h);
   const ul=html('ul');col.append(ul);
   const some=!all[body]&&list.length>SHOWN+2;
   for(const [i,[n,pop]] of list.entries()){
    // A shortened list still ends with this page's own member, who may rank far down (Cook County).
    if(some&&i>=SHOWN&&!(body===chamber&&n===district))continue;
    const held=seat(body,n,{live:live[body]}),here=body===chamber&&n===district,li=html('li'),who=html('div');
    const label=(held.name||body+' District '+n)+(held.party?' ('+held.party+')':'');
    if(here||held.name&&!held.href)who.append(html(here?'strong':'span',label));
    else{const a=html('a',label);a.href=held.href||'?'+new URLSearchParams({view:'members',chamber:body});a.dataset.seat=body+n;who.append(a);}
    const facts=[...held.name?['District '+n]:[],pop?people(pop)+(pop===1?' resident':' residents'):'land only, no residents'];
    who.append(html('span',facts.join(' · '),'dmap-who-sub'));
    li.append(who,html('span',shares[i],'dmap-num'));ul.append(li);
   }
   if(some){
    const more=html('button','Show all '+list.length+' '+title.toLowerCase()+'s','dmap-who-more');more.type='button';
    more.onclick=()=>{all[body]=true;paint();cols.querySelector('[data-seat="'+body+list[SHOWN][0]+'"]')?.focus({preventScroll:true});};
    col.append(more);
   }
   return col;
  }));
  if(focused)cols.querySelector('[data-seat="'+focused+'"]')?.focus({preventScroll:true});
 }
 const total=group[chamber].reduce((a,x)=>a+x[1],0);
 box.append(html('p',"Share of residents is the part of "+name+"'s "+people(total)+" residents who live in each member's district. Residents are 2020 Census counts by block"+
  (kind in whose?(whose[kind]&&', '+whose[kind])+'.':'. They are everyone who lives in the school district, not only students.'),'dmap-who-note'));
 paint();open.add(paint);void refreshRosters();
 return box;
}
