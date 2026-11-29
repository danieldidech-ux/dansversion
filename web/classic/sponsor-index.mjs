import snapshot from './sponsor-index-data.mjs';
const canonical=number=>String(number).replace(/^([A-Z]+)0*(\d+)$/,(_,type,n)=>type+n.padStart(4,'0'));
export function savedSponsor(number){
  const record=snapshot.records[canonical(number)];
  if(!record)return null;
  const [senate,house,senateId,houseId,status,both,at]=record,s=snapshot.strings;
  return {summary:{senateSponsor:s[senate],houseSponsor:s[house],senateSponsorId:s[senateId],houseSponsorId:s[houseId],billStatus:s[status],bothChambers:both},retrievedAt:s[at],stale:true};
}
// Compare verification times, never the time a visitor happened to receive data.
export function newestSponsor(...candidates){
  return candidates.filter(item=>item?.summary&&item.summary.complete!==false).reduce((best,item)=>{
    const time=Date.parse(item.sponsorRetrievedAt||item.retrievedAt)||0;
    const previous=Date.parse(best?.sponsorRetrievedAt||best?.retrievedAt)||0;
    return !best||time>=previous?item:best;
  },null);
}
