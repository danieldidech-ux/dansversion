import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sourceUrl,safeSource,playbackMethod,rooms} from '../tools/av-test/model.mjs';
test('requires explicit public HTTPS sources without embedded credentials',()=>{
  for(const value of ['javascript:alert(1)','http://ilga.gov/video','https://name:secret@ilga.gov/video','https://localhost/test','https://127.0.0.1/test','https://[::1]/test','https://box.local/test','not a URL'])assert.throws(()=>sourceUrl(value));
  assert.equal(sourceUrl(' https://cdn.example.org/live.m3u8?token=secret '),'https://cdn.example.org/live.m3u8?token=secret');
});
test('reports omit signed query values and fragments',()=>{
  assert.equal(safeSource('https://cdn.example.org/live.m3u8?token=secret#private'),'https://cdn.example.org/live.m3u8?[redacted]');
});
test('native HLS preferred when available, explicit modes remain testable',()=>{
  assert.equal(playbackMethod('auto','https://example.org/live.m3u8?x=1',true),'native');
  assert.equal(playbackMethod('auto','https://example.org/live.m3u8',false),'hls');
  assert.equal(playbackMethod('auto','https://example.org/audio.mp3',false),'native');
  assert.equal(playbackMethod('hls','https://example.org/stream',true),'hls');
  assert.ok(rooms.House.includes('Stratton C-1 (audio)'));
});
