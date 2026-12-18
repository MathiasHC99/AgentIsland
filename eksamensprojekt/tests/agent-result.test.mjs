import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { makeCodingAgent, parseAgentResult } from '../src/runner/coding-agent.mjs';
import {applyEdits,projectFiles} from '../src/runner/project-edits.mjs';

test('model edits stay inside the project, require unique text and valid JavaScript', async t=>{
  const root=await mkdtemp(join(tmpdir(),'factory-edits-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  await writeFile(join(root,'board.js'),'let moves = 0; // 0');
  await writeFile(join(root,'.env'),'private');
  const files=await projectFiles(root);
  assert.deepEqual([...files.keys()],['board.js']);
  const edit={path:'board.js',search:'moves = 0',replace:'moves = 1'};
  for(const path of ['../leak.js','C:/leak.js','nested/.env','a\\b.js','CON.js']){
    await assert.rejects(applyEdits(root,files,[{path,search:'',replace:'bad'}]));
  }
  for(const search of ['0','missing',''])await assert.rejects(applyEdits(root,files,[{...edit,search}]));
  await applyEdits(root,files,[edit]);
  assert.equal(await readFile(join(root,'board.js'),'utf8'),'let moves = 1; // 0');
  await assert.rejects(applyEdits(root,files,[{path:'broken.js',search:'',replace:'let = ;'}]));
});

test('one wrapped result is recognized, including escapes and braces inside a message',()=>{
  const result={message:'Which "colour" for {board}?',status:'question'};
  const json=JSON.stringify(result,null,2);
  for (const raw of [json,'Result:\n'+json+'\n','```json\n'+json+'\n```']) {
    assert.deepEqual(parseAgentResult(raw),result);
  }
});

test('ambiguous and malformed outcomes never count as success',()=>{
  const ok='{"status":"done","message":"ok"}';
  for (const raw of ['',ok+ok,'['+ok+']',ok.slice(0,-1),
    '{"status":"stuck","status":"done","message":"ok"}',
    '{"status":"done","message":"  "}','{"status":"done","message":42}',
    '{"status":"done","message":"ok","push":true}']) {
    assert.throws(()=>parseAgentResult(raw));
  }
});

test('CLI receives schema, invalid output stays local, no git push on error or question',async t=>{
  const logDir=await mkdtemp(join(tmpdir(),'factory-log-'));
  t.after(()=>rm(logDir,{recursive:true,force:true}));
  const env={GITHUB_TOKEN:'fake-credential',RUNNER_TOKEN:'fake-header',GITHUB_OWNER:'owner',GITHUB_REPO:'test'};
  const calls=[];
  let output;
  const agent=makeCodingAgent(env,{logDir,
    async runFile(file,args){if(args[0]==='clone')await mkdir(args.at(-1));calls.push(args);return {stdout:args.includes('--show-current')?'issue-10':''};},
    async launch(file,args){
      const schema=JSON.parse(await readFile(args[args.indexOf('--output-schema')+1],'utf8'));
      assert.deepEqual(schema.properties.status.enum,['done','question','stuck']);
      if(output!==undefined)await writeFile(args[args.indexOf('-o')+1],output);
    }
  });
  const run=()=>agent({issue:{number:10},model:'test',task:{specification:'Test only'}});
  assert.match((await run()).message,/Missing or empty/);
  output='Bad reply fake-credential fake-header';
  const bad=await run();
  assert.equal(bad.status,'stuck');
  assert.match(bad.message,/Invalid or ambiguous JSON/);
  assert.doesNotMatch(bad.message,/Bad reply/);
  assert.deepEqual(await readdir(logDir),['issue-10-last-error.json']);
  const log=JSON.parse(await readFile(join(logDir,'issue-10-last-error.json'),'utf8'));
  assert.equal(log.preview,'Bad reply [redacted] [redacted]');
  output='Result: {"status":"question","message":"Which colour?"}';
  assert.equal((await run()).status,'question');
  output='{"status":"done","message":"Claimed success"}';
  assert.match((await run()).message,/no file changes/);
  const noChanges=JSON.parse(await readFile(join(logDir,'issue-10-last-error.json'),'utf8'));
  assert.equal(noChanges.preview,output);
  assert.equal(noChanges.projectDir,'eksamensprojekt/factory projects/issue-10/');
  assert.ok(calls.every(args=>!args.includes('push')&&!args.includes('commit')));
});

test('issue branch comes first and the PR contains only its own folder',async t=>{
  const logDir=await mkdtemp(join(tmpdir(),'factory-test-'));
  t.after(()=>rm(logDir,{recursive:true,force:true}));
  const env={GITHUB_TOKEN:'fake',GITHUB_OWNER:'owner',GITHUB_REPO:'test'};
  let repo,folder,changed='issue-16/index.html',pushes=0;
  const agent=makeCodingAgent(env,{logDir,
    async runFile(file,args){
      if(args[0]==='clone'){repo=args.at(-1);await mkdir(repo);}
      if(args.includes('push'))pushes++;
      if(args.includes('--show-current'))return {stdout:'issue-16'};
      if(args.includes('--name-only'))return {stdout:(args.at(-1)==='HEAD'?'eksamensprojekt/factory projects/issue-16/index.html':changed)+'\0'};
      return {stdout:''};
    },
    async launch(file,args,{cwd}){
      assert.deepEqual(await readdir(repo),['issue-16']);
      folder=relative(repo,cwd).split(sep).join('/');
      await writeFile(join(cwd,'index.html'),'timer');
      await writeFile(args[args.indexOf('-o')+1],'{"status":"done","message":"Added timer"}');
      return [{type:'file_change',status:'completed'}];
    }
  });
  const run=()=>agent({issue:{number:16,title:'[timer] Add timer'},model:'test',task:{specification:'Build timer'}});
  assert.equal((await run()).status,'done');
  assert.equal(folder,'issue-16');
  changed='eksamensprojekt/factory projects/chess/index.html';
  assert.equal((await run()).status,'stuck');
  assert.equal(pushes,1);
});

test('runner stops before commit on failed checks and returns real results on success',async t=>{
  const logDir=await mkdtemp(join(tmpdir(),'factory-checks-'));
  t.after(()=>rm(logDir,{recursive:true,force:true}));
  const calls=[];
  let pass=false;
  const agent=makeCodingAgent({GITHUB_TOKEN:'fake',GITHUB_OWNER:'owner',GITHUB_REPO:'test',AGENT_MODE:'docker'},{
    logDir,
    async runFile(file,args){
      if(args[0]==='clone')await mkdir(args.at(-1));
      if(args.includes('--show-current'))return {stdout:'issue-16'};
      if(args[0]==='merge-base')return {stdout:'base'};
      if(args.includes('--name-status'))return {stdout:'M\0tests/check.test.js\0'};
      if(args.includes('--name-only'))return {stdout:(args.at(-1)==='HEAD'?'eksamensprojekt/factory projects/issue-16/index.html':'issue-16/index.html')+'\0'};
      if(args.includes('commit'))calls.push('commit');
      if(args.includes('push'))calls.push('push');
      return {stdout:''};
    },
    async launch(file,args,{cwd}){
      await writeFile(join(cwd,'index.html'),'test');
      await writeFile(args[args.indexOf('-o')+1],'{"status":"done","message":"I passed"}');
    },
    async verify(){calls.push('test');return {pass,summary:pass?'PASS':'FAIL'};}
  });
  const run=()=>agent({issue:{number:16},model:'test',task:{specification:'Build'}});
  const bad=await run();
  assert.equal(bad.status,'stuck');
  assert.equal(bad.message,'FAIL');
  assert.deepEqual(calls,['test']);
  pass=true;
  const ok=await run();
  assert.equal(ok.status,'done');
  assert.deepEqual(ok.flags,['existing tests']);
  assert.equal(ok.checks.summary,'PASS');
  assert.deepEqual(calls,['test','test','commit','push']);
});
