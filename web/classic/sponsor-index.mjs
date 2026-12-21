import floorSnapshot from './floor-index-data.mjs';
import snapshot from './current-sponsor-index.mjs';
import {currentAssembly} from './assembly-lifecycle.mjs';
const canonical=number=>String(number).replace(/^([A-Z]+)0*(\d+)$/,(_,type,n)=>type+n.padStart(4,'0'));
export function savedSponsor(number){
  // Only the current assembly's own saved sponsors: HB1 of a later assembly is a different bill.
  if(Number(snapshot.ga??104)!==currentAssembly())return null;
  const record=snapshot.records[canonical(number)];
  if(!record)return null;
  const [senate,house,senateId,houseId,status,both,at]=record,s=snapshot.strings;
  // The floor-stage overlay was captured for 104th bills only.
  const floor=currentAssembly()===104&&floorSnapshot.records[canonical(number)],fs=floorSnapshot.strings;
  if(floor&&Date.parse(fs[floor[5]])>=Date.parse(s[at]))return {summary:{stageVersion:2,senateSponsor:fs[floor[0]],houseSponsor:fs[floor[1]],senateSponsorId:fs[floor[2]],houseSponsorId:fs[floor[3]],billStatus:fs[floor[4]],bothChambers:floor[6]},retrievedAt:fs[floor[5]],stale:true};
  return {summary:{senateSponsor:s[senate],houseSponsor:s[house],senateSponsorId:s[senateId],houseSponsorId:s[houseId],billStatus:s[status],bothChambers:both},retrievedAt:s[at],stale:true};
}
// Compare verification times, never the time a visitor happened to receive data.
export {newestSponsor} from './sponsor-newest.mjs';
