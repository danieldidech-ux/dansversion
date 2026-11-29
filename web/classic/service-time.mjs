// ILGA profiles generally publish service dates to the month. Merge overlapping
// intervals and exclude gaps when a member left and later returned.
const months = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const month = '(?:(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?\\s+)?';
const date = month+'(?:\\d{1,2}(?:st|nd|rd|th)?[,]?\\s+)?((?:19|20)\\d{2})';
const ranges = new RegExp('\\b'+date+'\\s*(?:[-–—]|to)\\s*(?:(present|current)|'+date+')\\b','gi');
function dateIndex(name,year) {
  return Number(year)*12 + (name ? months.indexOf(name.slice(0,3).toLowerCase()) : 0);
}
export function serviceMonths(periods, now=new Date()) {
  const current=now.getUTCFullYear()*12+now.getUTCMonth();
  const spans=[];
  for (const line of periods) for (const match of line.replace(/(\d{4})\s*[-–—]\s*(?=$|[;,])/g,'$1 - Present').matchAll(ranges)) {
    const start=dateIndex(match[1],match[2]);
    const end=match[3]?current:Math.min(current,dateIndex(match[4],match[5]));
    if (start<=end) spans.push([start,end]);
  }
  if (!spans.length) return null;
  spans.sort((a,b)=>a[0]-b[0]);
  let total=0, previous=0;
  for (const [start,end] of spans) {
    total+=Math.max(0,end-Math.max(start,previous));
    previous=Math.max(previous,end);
  }
  return total;
}
export function tenureValue(periods) {
  const value=serviceMonths(periods);
  const approximate=periods.some(line=>[...line.matchAll(ranges)].some(match=>!match[1]||(!match[3]&&!match[4])));
  return {months:approximate && value!==null ? Math.floor(value/12)*12 : value,approximate};
}

// January 2019 appointments straddled the January 9 inauguration. The
// official directory rounds all three starts to January. House Journal,
// January 7 (HJ100152R), and the 101st GA opening-day transcript.
export function oathOrder(member) {
  // Rosenthal served Jan 12, 2011–Jan 19, 2015 and returned Jan 11, 2023.
  // His 1,468 prior days put him ahead of Gong-Gershowitz in the month tie.
  // House Journals HJ097001R, HJ099011R, HJ103001R:
  // https://ilga.gov/Documents/House/journals/97/2011/HJ097001R.pdf
  // https://ilga.gov/documents/House/journals/99/2015/HJ099011R.pdf
  // https://ilga.gov/documents/house/journals/103/2023/HJ103001R.pdf
  if (member.url.endsWith('/House/Members/Details/3434')) return -2;
  if (member.url.endsWith('/House/Members/Details/3352')) return -1;
  if (member.url.endsWith('/House/Members/Details/3366')) return 1;
  return 0;
}


// Keep the chamber labels attached to their date ranges, including grouped
// House terms such as "2009-2011, 2019-2024 House; 2024-Present (Senate)".
function chamberPeriods(periods,chamber) {
  const selected=[];
  for(const line of periods) for(const group of line.split(';')) {
    const text=group.replace(/(\d{4})\s*[-–—]\s*$/g,'$1 - Present');
    const labels=[...new Set([...text.matchAll(/\b(House|Senate)\b/gi)].map(m=>m[1].toLowerCase()))];
    const matches=[...text.matchAll(ranges)];
    for(const [i,match] of matches.entries()) {
      const before=text.slice(i?matches[i-1].index+matches[i-1][0].length:0,match.index);
      const after=text.slice(match.index+match[0].length,matches[i+1]?.index??text.length);
      const label=labels.length===1?labels[0]:
        (after.match(/^\s*\(?\s*(House|Senate)\b/i)?.[1] ||
         before.match(/\b(House|Senate)\s*:?\s*$/i)?.[1] || 'Senate').toLowerCase();
      if(label===chamber.toLowerCase())selected.push(match[0]);
    }
  }
  return selected;
}
export function memberTenure(periods,chamber) {
  if(chamber!=='Senate')return {...tenureValue(periods),houseMonths:0};
  return {...tenureValue(chamberPeriods(periods,'Senate')),
    houseMonths:tenureValue(chamberPeriods(periods,'House')).months??0};
}
