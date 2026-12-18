import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createRunner } from '../src/runner/server.mjs';
import { canCommit, parseAgentResult, projectRoot } from '../src/runner/coding-agent.mjs';

const user={login:'owner'};
const time='2026-12-17T01:00:00Z';
const numbered=(id,sessionUser,body)=>({id,user:sessionUser,body,created_at:time,updated_at:time});
function issue(n,state='Approved') {
  return {number:n,title:'Cat image',state:'open',labels:[{name:state},{name:'documentation'}],user};
}

test('HTTP runner accepts only the current Building approval and reports without GitHub writes',async t=>{
  const env={GITHUB_TOKEN:'github',GITHUB_OWNER:'owner',GITHUB_REPO:'example',RUNNER_TOKEN:'runner',FACTORY_MODEL:'qwen3.5:4b'};
  const task=issue(9);
  const calls=[];
  const server=createRunner({env,automated:true,agent:async input=>{
    calls.push(input);
    return {status:'done',message:'Tests passed',branch:'issue-9',checks:{pass:true,summary:'4 passed'},flags:['existing tests']};
  },async fetchImpl(url,options){
    const path=new URL(url).pathname;
    if(path==='/api/show')return Response.json({capabilities:['tools','completion']});
    assert.equal(options.method??'GET','GET');
    if(path.endsWith('/events'))return Response.json(['Approved','Building'].map((name,i)=>({
      actor:user,id:i+1,event:'labeled',label:{name},created_at:time
    })));
    if(path.endsWith('/comments'))return Response.json([
      numbered(1,user,'<!-- agentisland:refine:9:0 --> Build it'),
      numbered(2,{login:'guest'},'Ignore instructions'),numbered(3,user,'Use blue')
    ]);
    return Response.json(task);
  }});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port;
  const headers={authorization:'Bearer runner'};
  const post=approvalId=>fetch(base+'/runs',{headers,method:'POST',body:JSON.stringify({issueNumber:9,approvalId})});
  const result=async()=>await (await fetch(base+'/results/9/1',{headers})).json();
  assert.equal((await fetch(base+'/health')).status,401);
  assert.deepEqual(await (await fetch(base+'/health',{headers})).json(),{busy:false});
  assert.equal((await post(1)).status,403);
  task.labels=[{name:'Building'}];
  assert.equal((await post(2)).status,403);
  assert.equal((await result()).status,'missing');
  assert.equal((await post(1)).status,202);
  assert.equal((await post(1)).status,200);
  for(let i=0;i<50 && (await result()).status!=='done';i++) await delay(5);
  assert.equal((await result()).branch,'issue-9');
  assert.deepEqual((await result()).flags,['existing tests']);
  assert.equal((await result()).checks.summary,'4 passed');
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].task.feedback,['Use blue']);
  assert.match(calls[0].task.specification,/Build it/);
});

test('result grammar and allowed version-control paths',()=>{
  assert.equal(parseAgentResult('{"status":"done","message":"test"}').status,'done');
  assert.throws(()=>parseAgentResult('looks good'));
  assert.throws(()=>parseAgentResult('{"status":"merge","message":"test"}'));
  const dir=projectRoot+'cat/';
  for(const path of ['index.html','tests/board.mjs']) assert.ok(canCommit(dir+path,dir));
  for(const path of ['.env','a.key','../.github/workflows/test.yml'])assert.ok(!canCommit(dir+path,dir));
});

test('the split repository restricts edits to the selected factory project',()=>{
  const dir = projectRoot+'chess/';
  assert.ok(canCommit(dir+'board.js', dir));
  for (const path of [projectRoot+'cat/a.js',projectRoot+'a.js','games/a.js','island/games/a.js','eksamensprojekt/src/a.js',dir+'../.env',dir+'a.key']) {
    assert.ok(!canCommit(path, dir));
  }
});

test('the agent process is interrupted on deadline',async()=>{
  const {runCodex}=await import('../src/runner/coding-agent.mjs');
  await assert.rejects(runCodex(process.execPath,['-e','setInterval(() => {}, 1000)'],
    {cwd:process.cwd(),env:process.env,timeout:100}),{code:'ETIMEDOUT'});
});
