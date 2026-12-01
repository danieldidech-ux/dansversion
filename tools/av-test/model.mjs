export const rooms={
  House:['Chamber','Capitol 114','Capitol 115','Capitol 118','Capitol 122','Chicago-Bilandic','Virtual 1','Virtual 2','Virtual 3','Virtual 4','Virtual 5','Virtual 6','Stratton 413 (audio)','Stratton C-1 (audio)','Stratton D-1 (audio)'],
  Senate:['Chamber','Chicago-Bilandic','Virtual 1','Virtual 2','Virtual 3','Virtual 4','Virtual 5','Virtual 6','Capitol 212 (audio)','Capitol 400 (audio)','Capitol 409 (audio)','Stratton A-1 (audio)']
};
// Test inputs are explicit, browser-only destinations. No arbitrary server proxy.
export function sourceUrl(value){
  const url=new URL(value.trim());
  if(url.protocol!=='https:'||url.username||url.password) throw Error('Use an HTTPS source without embedded credentials.');
  const host=url.hostname.toLowerCase();
  if(!host.includes('.')||host.endsWith('.localhost')||host.endsWith('.local')||host.endsWith('.internal')||/^[\d.]+$/.test(host)||host.includes(':')) throw Error('Use a public broadcast hostname.');
  return url.href;
}
export function safeSource(value){
  try{const u=new URL(value);return u.origin+u.pathname+(u.search?'?[redacted]':'');}catch{return '[invalid source]';}
}
export function playbackMethod(mode,url,nativeHls){
  if(mode!=='auto')return mode;
  return /\.m3u8(?:$|[?#])/i.test(url)?(nativeHls?'native':'hls'):'native';
}
