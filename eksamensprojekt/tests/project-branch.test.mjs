import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {makeCodingAgent,projectRoot} from '../src/runner/coding-agent.mjs';

const exec=promisify(execFile);
test('real local branches keep the original and publish only changed issue projects',async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'factory-branch-'));
  t.after(()=>rm(tmp,{recursive:true,force:true}));
  const git=async (...args)=>(await exec('git',args,{cwd:tmp})).stdout.trim();
  await git('init','-b','main');
  await mkdir(join(tmp,'eksamensprojekt/games/chess'),{recursive:true});
  await writeFile(join(tmp,'eksamensprojekt/games/chess/index.html'),'old');
  await git('add','.');
  await git('-c','user.name=Test','-c','user.email=test@example.com','commit','-m','Initial');
  const env={GITHUB_TOKEN:'fake',GITHUB_OWNER:'owner',GITHUB_REPO:'test'};
  let number=12,change=false,verified=0;
  const agent=makeCodingAgent(env,{
    logDir:join(tmp,'logs'),
    runFile(file,args,opts){
      // Route both clone and push to a disposable local repository.
      return exec(file,args.map(arg=>arg==='https://github.com/owner/test.git'?tmp:arg),opts);
    },
    async launch(file,args,{cwd,input}){
      assert.equal((await exec('git',['branch','--show-current'],{cwd})).stdout.trim(),'issue-'+number);
      if(number===12)assert.equal(await readFile(join(cwd,'index.html'),'utf8'),'old');
      assert.equal(args[args.indexOf('--sandbox')+1],'read-only');
      if(number===12)assert.match(input,/FILE index.html\nold/);
      const edits=change?[{path:'index.html',search:number===12?'old':'',replace:'new'}]:[];
      await writeFile(args[args.indexOf('-o')+1],JSON.stringify({status:'done',message:'ok',edits}));
      verified++;
    }
  });
  const run=()=>agent({issue:{number,body:number===12?'Use eksamensprojekt/games/chess/':''},model:'test',task:{specification:'Update'}});
  assert.match((await run()).message,/no file changes/);
  assert.equal(await git('branch','--list','issue-12'),'');
  change=true;
  for(number of [12,13]){
    const result=await run();
    assert.equal(result.status,'done',result.message);
    assert.equal(await git('diff','--name-only','main','issue-'+number),projectRoot+'issue-'+number+'/index.html');
    assert.equal(await git('show','issue-'+number+':eksamensprojekt/games/chess/index.html'),'old');
    assert.equal(await git('show','issue-'+number+':'+projectRoot+'issue-'+number+'/index.html'),'new');
  }
  assert.equal(verified,3);
  assert.equal(await git('ls-tree','-r','--name-only','main'),'eksamensprojekt/games/chess/index.html');
});
