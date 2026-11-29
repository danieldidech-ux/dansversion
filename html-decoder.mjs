// Honor byte order marks before HTTP or document metadata, as browsers do.
export function decodeHtml(buffer,contentType=''){
 const bytes=new Uint8Array(buffer);let encoding;
 if(bytes[0]===0xff&&bytes[1]===0xfe)encoding='utf-16le';
 else if(bytes[0]===0xfe&&bytes[1]===0xff)encoding='utf-16be';
 else if(bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf)encoding='utf-8';
 else encoding=/charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1]||/charset\s*=\s*["']?([\w-]+)/i.exec(new TextDecoder().decode(bytes.subarray(0,2048)))?.[1]||'utf-8';
 try{return new TextDecoder(encoding).decode(bytes);}catch{return new TextDecoder().decode(bytes);}
}
