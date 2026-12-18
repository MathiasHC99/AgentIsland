import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {flagsFor,inspectChanges,verifyProject,bootstrap} from '../src/runner/verify-project.mjs';

// Trusted fixtures only. Production always invokes Docker.
async function fixture(t,content) {
  const dir=await mkdtemp(join(tmpdir(),'fixture-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  for(const [name,data] of Object.entries(content))await writeFile(join(dir,name),data);
  return dir;
}
function harness(t) {
  return async (args,timeout,input)=>{
    assert.ok(args.includes('--network=none')&&args.includes('--read-only'));
    assert.ok(!args.some(a=>['--mount','-v','--env','-e=GITHUB_TOKEN'].includes(a)));
    assert.equal(args.at(-1),bootstrap);
    const tmp=await fixture(t,{});
    const {NODE_TEST_CONTEXT,...env}=process.env;
    const result=promisify(execFile)(process.execPath,['-e',bootstrap.replace("'/tmp/check-'",JSON.stringify(join(tmp,'check-')))],{timeout,env});
    result.child.stdin.end(input);
    return (await result).stdout;
  };
}
test('isolated suite accepts valid scripts and executes a project test',async t=>{
  const dir=await fixture(t,{'index.html':'<script src="main.js"></script><script type="module">export const ok=true</script>',
    'main.js':'let bulb=false','toggle.test.mjs':"import test from 'node:test';test('works',()=>{})"});
  const result=await verifyProject(dir,30000,harness(t));
  assert.equal(result.pass,true,result.summary);
  assert.match(result.summary,/5 passed, 0 failed/);
});
test('Digit Cat regression: invalid inline script is rejected',async t=>{
  const dir=await fixture(t,{'cat.html':"<script>const rows=[' / "+String.fromCharCode(92)+"'];</script>const old = 1;</script>"});
  const result=await verifyProject(dir,30000,harness(t));
  assert.equal(result.pass,false);
  assert.match(result.summary,/2 failed/);
});
test('failing project test blocks a syntactically valid build',async t=>{
  const dir=await fixture(t,{'main.js':'let x=2','main.test.mjs':"import test from 'node:test';test('bad',()=>{throw Error('private data')})"});
  const result=await verifyProject(dir,30000,harness(t));
  assert.equal(result.pass,false);
  assert.match(result.summary,/1 failed/);
  assert.doesNotMatch(result.summary,/private data/);
});
test('chess regression suite reads the actual issue copy',async t=>{
  const dir=join(import.meta.dirname,'../factory projects/issue-12');
  const result=await verifyProject(dir,30000,harness(t));
  assert.equal(result.pass,true,result.summary);
  assert.match(result.summary,/chess suite/);
});
test('test timeout fails closed and removes only its job',async t=>{
  const dir=await fixture(t,{'index.html':'hello'});
  const calls=[];
  const result=await verifyProject(dir,30000,async args=>{calls.push(args);throw Error('timeout')});
  assert.equal(result.pass,false);
  assert.deepEqual(calls[1],['rm','-f',calls[0][calls[0].indexOf('--name')+1]]);
});
test('new tests are allowed; edits, deletions and .github changes are flagged across commits',async()=>{
  assert.deepEqual(flagsFor('A\0tests/new.js\0M\0main.js\0'),[]);
  assert.deepEqual(flagsFor('D\0src/x.spec.ts\0'),['existing tests']);
  const flags=await inspectChanges(async args=>({stdout:args[0]==='merge-base'?'base\n':
    args.includes('base')?'A\0.github/workflows/check.yml\0':'M\0issue-12/tests/a.js\0'}),'seed');
  assert.deepEqual(flags,['existing tests','.github/']);
});

test('module import error stays in local diagnostic, outside the GitHub summary',async t=>{
  const dir=await fixture(t,{'index.html':'<script>let n=1</script>', 'dice.test.mjs':"import './missing.mjs'"});
  let log;
  const result=await verifyProject(dir,30000,harness(t),d=>{log=d});
  assert.equal(result.pass,false);
  assert.match(result.summary,/4 passed, 1 failed/);
  assert.match(log.tap+log.stderr,/ERR_MODULE_NOT_FOUND/);
  assert.doesNotMatch(result.summary,/missing.mjs/);
});
