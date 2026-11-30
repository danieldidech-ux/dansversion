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
