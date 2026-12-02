// Track the underlying bill, not referrals or votes on individual amendments.
export function pendingFloor(actions,origin){
 let chamber='';
 for(const cells of [...actions].sort((a,b)=>Date.parse(a[0])-Date.parse(b[0]))){
  const text=cells.slice(2).join(' ');
  if(/Amendment|Added|Removed.*Sponsor/i.test(text))continue;
  if(/(?:Assigned|Re-assigned|Referred|Re-referred) to /i.test(text)||/^(?:Arrive in|First Reading|Tabled|Session Sine Die|Passed Both|Sent to the Governor|Governor|Third Reading.*(?:Passed|Lost)|Resolution Adopted|Adopted Both)/i.test(text))chamber='';
  else if(/^(?:Do Pass|Be Adopted|Placed on Calendar|Second Reading|Third Reading|Recalled to Second Reading|Placed on (?:the )?Order of (?:Concurrence|Non-Concurrence))/i.test(text))chamber=cells[1];
 }
 return chamber?(chamber===origin?'floor':'floor-both'):'';
}
