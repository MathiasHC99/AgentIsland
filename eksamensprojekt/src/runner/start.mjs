import { createRunner } from './server.mjs';
import { makeCodingAgent } from './coding-agent.mjs';

const env=process.env;
for (const name of ['GITHUB_TOKEN','GITHUB_OWNER','GITHUB_REPO','FACTORY_MODEL']) {
  if (!env[name]?.trim()) throw new Error('Set '+name+' in .env');
}
const port = Number(env.RUNNER_PORT || 4174);
const runner=createRunner({env,automated:true,agent:makeCodingAgent(env)});
runner.listen(port,'127.0.0.1',()=>console.log('AgentIsland Basic B runner on http://127.0.0.1:'+port));
