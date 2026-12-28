// The closing reports of the 93rd through 103rd General Assemblies cut the same bill's title
// in different ways: the sponsor listings break words in the middle ('ELECTR ONIC'), and the
// committee reports drop the last letter or two of a wide one. Read together, they give each
// bill its whole title, and show which committee rows belong to a special session.
const bare=s=>s.replace(/\s/g,''),plain=n=>n.replace(/ [a-z]$/,'');
function rows(report){
 const out=[];
 for(const b of report?.blocks||[])if(b.k==='table'&&b.head){const bill=b.head.indexOf('Bill'),title=b.head.findIndex(h=>h==='Description'||h==='Short Title');if(bill>=0&&title>=0)for(const row of b.rows)if(row.length>1)out.push([row,bill,title]);}
 return out;
}
export function mendTitles(reports){
 const titles=new Map(),all=Object.entries(reports);
 for(const [id,report] of all)if(/^(?:status|public)/.test(id))for(const [row,b,t] of rows(report))if(!titles.has(plain(row[b])))titles.set(plain(row[b]),row[t]);
 // A title printed on one line has the right spacing.
 for(const [id,report] of all)if(/^(?:committee|public)/.test(id))for(const [row,b,t] of rows(report)){
  const known=titles.get(plain(row[b]));if(!known||!row[t])continue;
  const whole=bare(known),part=bare(row[t]);if(whole.startsWith(part)&&whole.length-part.length<=3)titles.set(plain(row[b]),row[t]+whole.slice(part.length));
 }
 let other=0;
 for(const [id,report] of all)for(const [row,b,t] of rows(report)){
  const known=titles.get(plain(row[b]));if(!known)continue;
  if(bare(known).startsWith(bare(row[t])))row[t]=known;
  // Special sessions number their bills from 1 again; this report does not say which.
  else if(id.startsWith('committee')&&/^[A-Z]+00\d\d$/.test(row[b])){row[b]+=' · Special Session';other++;}
 }
 return other;
}
