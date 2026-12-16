import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {largeLegalText} from '../upstream-limits.mjs';

test('statute directories do not queue behind full act text', () => {
  assert.equal(largeLegalText('/Legislation/ILCS/Chapters'),false);
  assert.equal(largeLegalText('/Legislation/ILCS/Acts'),false);
  assert.equal(largeLegalText('/Legislation/ILCS/details'),true);
  assert.equal(largeLegalText('/Legislation/ILCS/Articles'),true);
  assert.equal(largeLegalText('/agencies/JCAR/EntirePart'),true);
});

test('a schedule outage does not stop the site from publishing', () => {
  const dir=mkdtempSync(join(tmpdir(),'ogilga-build-'));mkdirSync(join(dir,'dist-ogilga'));
  const script=new URL('../scripts/build-schedules.mjs',import.meta.url).pathname;
  const run=spawnSync(process.execPath,['--input-type=module','-e',"globalThis.fetch=async()=>{throw Error('offline')};await import("+JSON.stringify(script)+")"],{cwd:dir,env:{...process.env,PUBLIC_FEED_ORIGIN:'https://feed.invalid'},encoding:'utf8',timeout:60000});
  assert.equal(run.status,0,run.stderr);
  assert.match(run.stderr,/will load it live/);
  assert.deepEqual(readdirSync(join(dir,'dist-ogilga')),[]);
});
