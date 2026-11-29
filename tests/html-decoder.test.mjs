import {test} from 'node:test';import assert from 'node:assert/strict';import {decodeHtml} from '../html-decoder.mjs';
test('Constitution UTF-16 and legacy punctuation decode without losing legal text',()=>{
 const text='<body>Amendments — proposed</body>';
 assert.equal(decodeHtml(Buffer.from(text)),text);
 const le=Buffer.concat([Buffer.from([255,254]),Buffer.from(text,'utf16le')]);assert.equal(decodeHtml(le,'text/html; charset=utf-8'),text);
 assert.equal(decodeHtml(Buffer.from(le).swap16()),text);
 assert.equal(decodeHtml(Buffer.from([147,108,97,119,148]),'text/html; charset=windows-1252'),'“law”');
});
