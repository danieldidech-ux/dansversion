// A document must be linked by the verified bill record (or one of its
// directly linked indexes). This is not an arbitrary upstream URL proxy.
function key(value) {
  const url=new URL(value);url.hostname='ilga.gov';url.pathname=url.pathname.toLowerCase();url.hash='';
  const p=new URLSearchParams();
  for(const [k,v] of url.searchParams) {
    // ILGA omits these default selectors in witness-position links.
    if(['specsess','session'].includes(k.toLowerCase()) && /^(?:0*|)$/.test(v))continue;
    p.set(k.toLowerCase(),v);
  }
  p.sort();url.search=p;return url.href;
}
function linked(html,base,target) {
  const allowed=links(html,base),url=new URL(target);
  if(url.protocol!=='https:' || !['ilga.gov','www.ilga.gov','lrb.ilga.gov'].includes(url.hostname) || url.username || url.password || url.port)return false;
  if(allowed.has(key(url)))return true;
  if(/\/BillStatus\/WitnessSlips$/i.test(url.pathname) && ['prop','opp','nopos'].includes(url.searchParams.get('tabname'))) {
    url.searchParams.delete('tabname');return allowed.has(key(url));
  }
  return false;
}
function links(html,base) {
  const out=new Set();
  for (const match of html.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["']/gi)) {
    try {
      const url=new URL(match[1].replace(/&amp;/gi,'&'),base);
      if (url.protocol==='https:' && ['ilga.gov','www.ilga.gov','lrb.ilga.gov'].includes(url.hostname) && !url.username && !url.password && !url.port) {url.hash='';out.add(key(url));}
    } catch {}
  }
  return out;
}
function content(page) {
  const main=page.html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1];
  const body=main || page.html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1];
  if (!body) throw Error('Bill content unavailable');
  return {markup:body.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,''),officialUrl:page.officialUrl,retrievedAt:page.retrievedAt};
}
export async function billRecord(bill,params,loadPage,reader) {
  const page=await loadPage(bill.url);
  const target=params.get('document'),parent=params.get('parent');
  if (target) {
    let source=page;
    if (!linked(page.html,page.officialUrl,target)) {
      if (!parent || !linked(page.html,page.officialUrl,parent)) throw Error('Document index not linked from bill');
      source=await loadPage(parent);
      if (!linked(source.html,source.officialUrl,target)) throw Error('Document not linked from bill');
    }
    const document=await loadPage(target),result=content(document);
    if (/\/BillStatus\/WitnessSlips$/i.test(new URL(target).pathname)) {
      const stream=document.html.match(/fetch\(['"](\/Legislation\/BillStatus\/WitnessSlipsStream\?[^'"]+)['"]\)/i)?.[1];
      if (!stream) throw Error('Witness slips unavailable');
      const url=new URL(stream,document.officialUrl);
      result.witnessMarkup=(await loadPage(url.href)).html;
    }
    return {...result,number:bill.number,title:bill.title};
  }
  const summary=await reader.summary(bill.url);
  return {...content(page),number:bill.number,title:bill.title,summary:summary.summary};
}
