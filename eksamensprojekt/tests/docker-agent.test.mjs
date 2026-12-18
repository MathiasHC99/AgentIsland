import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {dockerAgent} from '../src/runner/docker-agent.mjs';

const info=(network='none')=>JSON.stringify({State:{Running:true},Id:'a'.repeat(64),HostConfig:{NetworkMode:network}});
test('rejects networked model containers before launch',async()=>{
  for (const net of ['bridge','host','default']) {
    await assert.rejects(dockerAgent(async args=>{
      assert.equal(args[0],'inspect');
      return info(net);
    }).verifyModel('qwen3.5:4b'),/network_mode none/);
  }
});
test('job gets prompt over stdin and no host mounts or credentials',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'docker-agent-test-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const dest=join(dir,'out');
  const agent=dockerAgent(async (args,timeout,input)=>{
    if(args[0]==='inspect')return info();
    assert.equal(args[args.indexOf('--network')+1],'container:'+'a'.repeat(64));
    assert.ok(args.includes('--read-only') && args.includes('--cap-drop=ALL'));
    assert.equal(args[args.indexOf('--user')+1],'1000:1000');
    assert.ok(!args.some(a=>/^(-e|-v|--mount|--env|--volume|--privileged)/.test(a)));
    assert.ok(!args.join(' ').includes(dir) && !args.join(' ').includes('secret'));
    if(args.at(-2)==='check')return '{"ready":true}';
    assert.equal(input,'prompt');
    return '{"status":"done","message":"OK","edits":[]}';
  });
  assert.equal(await agent.verifyModel('qwen3.5:4b'),null);
  await agent.launch('local.exe',['--model','qwen3.5:4b','-o',dest],{
    cwd:dir,env:{GITHUB_TOKEN:'secret',RUNNER_TOKEN:'secret'},input:'prompt',timeout:5000});
  assert.equal(JSON.parse(await readFile(dest,'utf8')).message,'OK');
});
test('timeout removes only the named job and never retries on host',async()=>{
  let job,removed;
  const agent=dockerAgent(async args=>{
    if(args[0]==='inspect')return info();
    if(args[0]==='run'){
      job=args[args.indexOf('--name')+1];
      throw Object.assign(Error('late'),{killed:true});
    }
    removed=args;
  });
  await assert.rejects(agent.verifyModel('qwen3.5:4b'),{code:'ETIMEDOUT'});
  assert.match(job,/^agentisland-job-/);
  assert.deepEqual(removed,['rm','-f',job]);
});
