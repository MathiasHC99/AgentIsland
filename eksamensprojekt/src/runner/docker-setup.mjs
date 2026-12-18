import {execFileSync} from 'node:child_process';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {statSync} from 'node:fs';

const models=process.env.AGENT_MODELS || join(homedir(),'.ollama','models');
if(!statSync(models).isDirectory()) throw Error('Set AGENT_MODELS to your Ollama models directory');
const compose=(...args)=>execFileSync('docker',['compose','-f','compose.agent.yaml','--profile','build',...args],{
  stdio:'inherit',env:{...process.env,AGENT_MODELS:models,COMPOSE_DISABLE_ENV_FILE:'1'}
});
compose('config','--quiet');
compose('build','agent');
compose('up','--wait','-d','ollama');
await import('./docker-check.mjs');
