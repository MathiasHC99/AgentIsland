import {dockerAgent} from './docker-agent.mjs';
import {parseAgentResult} from './coding-agent.mjs';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const agent=dockerAgent(), model=process.env.FACTORY_MODEL;
await agent.verifyModel(model);
console.log('Loopback-only network and local model verified. Testing Codex...');
const folder=await mkdtemp(join(tmpdir(),'factory-smoke-'));
try {
  const file=join(folder,'reply.json');
  await agent.launch(null,['--model',model,'-o',file],{
    input:'Do not call tools. Return exactly {"status":"done","message":"OK","edits":[]}',timeout:300000});
  const result=parseAgentResult(await readFile(file,'utf8'));
  if (result.status!=='done'||result.message!=='OK'||result.edits?.length) throw Error('Unexpected smoke-test result');
  console.log('Docker agent OK. No GitHub issue used.');
} finally { await rm(folder,{recursive:true,force:true}); }
