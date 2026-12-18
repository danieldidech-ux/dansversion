// Match Public Act identifiers only inside source notes, never effective dates
// or section numbers. Offsets preserve the official text across inline markup.
export function publicActReferences(text){
 const found=[];
 for(const source of text.matchAll(/\(Source:\s*([^)]*)\)/gi)){
  if(!/\bP\.?\s*A\.?\s*\d/i.test(source[1]))continue;
  const start=source.index+source[0].indexOf(source[1]);
  for(const m of source[1].matchAll(/(^|[^\d-])(\d{2,3})\s*-\s*(\d{1,4})(?![\d-])/g)){
   const ga=Number(m[2]),number=Number(m[3]);if(ga<1||number<1)continue;
   const from=start+m.index+m[1].length;found.push({start:from,end:from+m[0].length-m[1].length,id:String(ga).padStart(3,'0')+'-'+String(number).padStart(4,'0')});
  }
 }
 return found;
}
export function linkPublicActSources(root){
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),nodes=[];let text='',node;
 while(node=walker.nextNode()){const start=text.length;text+=node.data;nodes.push({node,start,end:text.length});}
 const at=(offset,inclusive)=>{let low=0,high=nodes.length;while(low<high){const mid=(low+high)>>>1;if(inclusive?nodes[mid].end>=offset:nodes[mid].end>offset)high=mid;else low=mid+1;}return nodes[low];};
 for(const ref of publicActReferences(text).reverse()){
  const first=at(ref.start,false),last=at(ref.end,true);if(!first||!last||first.node.parentElement.closest('a'))continue;
  const range=document.createRange();range.setStart(first.node,ref.start-first.start);range.setEnd(last.node,ref.end-last.start);
  const a=document.createElement('a');a.href='?'+new URLSearchParams({view:'publicact',number:ref.id});a.title='Public Act '+ref.id;a.append(range.extractContents());range.insertNode(a);
 }
}

// Title for one "Sections in this text" entry, in ILGA's own words. `texts` is
// the text of each <code> element that follows the citation, up to the next
// citation. ILGA puts a section's heading in the <code> right after "Sec. N."
// (older sections put one blank <code> before it). A section with no heading
// has two blank <code>s there, so body text is never read as a title.
// Article, Division and Part heading entries take the words after the label.
// Returns '' when no title can be found, so the citation stands alone.
const squash=text=>text.replace(/\s+/g,' ').trim();
const sectionLine=/^(?:Sec\.|Section)\s*[^\s]+$/;
const sectionWithTitle=/^(?:Sec\.|Section)\s*[^\s]+\.\s+(.+)$/;
const headingLabel=/^(?:ARTICLE|SUBARTICLE|DIVISION|SUBDIVISION|PART|SUBPART|TITLE|CHAPTER|SUBCHAPTER)\s+[\w.-]+\.?$/i;
const headingStop=/^\((?:Source:|The .* (?:is|are) compiled|Text of|from Ch\.)|^(?:Sec\.|Section)\s/i;
function fit(title){
 const t=squash(title);
 return t.length<=300?t:'';
}
// A few older sections have no heading slot and start their body right after
// "Sec. N."; that text reads as sentences, not as a heading.
const bodyText=new RegExp([
 /[a-z\d)]{2}\.\s+["(A-Z]/,
 /\b(?:shall|hereby|is amended by)\b/,
 /^This (?:Act|Code|Article|Section|Division|Part|amendatory)\b/,
 /^"[^"]+" means\b/,
 /^\(\w{1,4}\)\s/,
 // A long sentence that opens like statute text and has a main verb.
 /^(?:The|This|To|An?|In|No|Any|Every|All|Each|If|When|Whenever)\s(?=(?:\S+\s+){14})(?=.*\b(?:may|must|is|are|means)\b)/,
].map(r=>r.source).join('|'));
function sectionTitle(title){
 const t=fit(title);
 if(!/[.)]$/.test(t))return '';
 return bodyText.test(t.replace(/^Article [\w.-]+\.\s+/,''))?'':t;
}
export function statuteEntryTitle(citation,texts){
 if(/\bheading$/i.test(squash(citation))){
  const words=texts.map(squash).filter(Boolean);
  const parts=[];
  for(const [i,text] of words.entries()){
   if(i===0&&headingLabel.test(text))continue;
   if(headingStop.test(text)||parts.length===4)break;
   parts.push(text);
  }
  return fit(parts.join(' '));
 }
 for(const [i,raw] of texts.slice(0,16).entries()){
  const text=squash(raw);
  if(!text)continue;
  let title,at=i;
  if(sectionLine.test(text)){
   const [first='',second='',third='']=texts.slice(i+1,i+4).map(squash);
   // Older sections write the heading as "Heading.) Body text", sometimes
   // after two blank <code>s.
   if(first){title=first;at=i+1;}
   else if(second){title=second;at=i+2;}
   else if(/^.+?\.\)(?:\s|$)/.test(third))title=third;
   else return '';
  }else{const m=sectionWithTitle.exec(text);if(!m)continue;title=m[1];}
  const older=/^(.+?\.)\)(?:\s|$)/.exec(title);
  if(older)return sectionTitle(older[1]);
  // A heading is never the whole section: body text follows it before the
  // source note. Only notes like "(Repealed)." stand alone.
  if(!/^\(.*\)\.?$/.test(title)){
   const after=texts.slice(at+1).map(squash).filter(Boolean);
   if(!after.length||/^\(Source:/i.test(after[0]))return '';
  }
  return sectionTitle(title);
 }
 return '';
}
