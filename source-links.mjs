export function sourceLinks(markup,base){
 const decode=value=>value.replace(/&(?:amp|quot|apos|lt|gt|#x[0-9a-f]+|#\d+);/gi,entity=>{
  const code=entity.slice(1,-1).toLowerCase();if(code[0]==='#'){const n=code[1]==='x'?parseInt(code.slice(2),16):Number(code.slice(1));return n<=0x10ffff?String.fromCodePoint(n):'�';}
  return {amp:'&',quot:'"',apos:"'",lt:'<',gt:'>'}[code];
 });
 const links=[];for(const m of markup.matchAll(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)){try{const url=new URL(decode(m[1]??m[2]??m[3]),base);if(url.protocol==='https:'&&['ilga.gov','www.ilga.gov','lrb.ilga.gov'].includes(url.hostname))links.push(url);}catch{}}
 return links;
}
