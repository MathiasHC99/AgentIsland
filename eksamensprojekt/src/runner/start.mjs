import { ensureLabel } from '../server/github.mjs';
import { createRunner } from './server.mjs';
import { makeCodingAgent } from './coding-agent.mjs';
import { dockerAgent } from './docker-agent.mjs';

const env=process.env;
for (const name of ['GITHUB_TOKEN','GITHUB_OWNER','GITHUB_REPO','FACTORY_MODEL']) {
  if (!env[name]?.trim()) throw new Error('Set '+name+' in .env');
}
const port = Number(env.RUNNER_PORT || 4174);
const mode=env.AGENT_MODE ?? 'local';
if (!['docker','local'].includes(mode)) throw new Error('Invalid AGENT_MODE');
const runtime=mode==='docker' ? dockerAgent() : {};
if (runtime.verifyModel) {
  await runtime.verifyModel(env.FACTORY_MODEL);
  await ensureLabel('Flagged','B60205',env);
}
const runner=createRunner({env,automated:true,agent:makeCodingAgent(env,runtime),verifyModel:runtime.verifyModel});
runner.listen(port,'127.0.0.1',()=>console.log('AgentIsland runner ('+mode+') on http://127.0.0.1:'+port));
