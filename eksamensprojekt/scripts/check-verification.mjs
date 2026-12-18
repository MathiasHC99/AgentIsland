import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {verifyProject} from '../src/runner/verify-project.mjs';

const dir=await mkdtemp(join(tmpdir(),'factory-smoke-'));
try {
  for(const [html,expected] of [
    ['<script>const on=false;</script>',true],
    ['<script>const on=;</script>',false]
  ]) {
    await writeFile(join(dir,'index.html'),html);
    const result=await verifyProject(dir,60000);
    console.log(result.summary);
    assert.equal(result.pass,expected);
    if(!expected)assert.match(result.summary,/JavaScript syntax/);
  }
  console.log('Docker verification OK. Valid page accepted, invalid page rejected.');
} finally { await rm(dir,{recursive:true,force:true}); }
