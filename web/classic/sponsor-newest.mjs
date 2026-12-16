// Picks the most recently verified sponsor record. Kept apart from the 830 KB
// saved index so pages without bill lists never download that index.
export function newestSponsor(...candidates){
  return candidates.filter(item=>item?.summary&&item.summary.complete!==false).reduce((best,item)=>{
    const time=Date.parse(item.sponsorRetrievedAt||item.retrievedAt)||0;
    const previous=Date.parse(best?.sponsorRetrievedAt||best?.retrievedAt)||0;
    return !best||time>previous||(time===previous&&(item.summary.stageVersion||0)>=(best.summary.stageVersion||0))?item:best;
  },null);
}
