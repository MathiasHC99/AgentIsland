import {networkInterfaces} from 'node:os';
import {existsSync,readFileSync,mkdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const [action,model]=process.argv.slice(2);
if (!['check','edit'].includes(action) || !model) throw Error('Expected check or edit and model');
if (Object.keys(networkInterfaces()).some(key=>key!=='lo') || process.getuid()===0 ||
    process.env.GITHUB_TOKEN || process.env.RUNNER_TOKEN || existsSync('/var/run/docker.sock')) {
  throw Error('Agent isolation check failed');
}
mkdirSync(process.env.CODEX_HOME,{recursive:true});
if (action==='check') {
  const response=await fetch('http://127.0.0.1:11434/api/show',{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model}),
    redirect:'error',signal:AbortSignal.timeout(15000)
  });
  if (!response.ok) throw Error('Cannot open model '+model);
  const info=await response.json();
  if (info.remote_host || info.remote_model ||
      !['completion','tools'].every(c=>info.capabilities?.includes(c))) throw Error('Unsupported model');
  console.log(JSON.stringify({ready:true}));
} else {
  const result=spawnSync('codex',['exec','--oss','--local-provider','ollama','--model',model,
    '--skip-git-repo-check','--sandbox','read-only','-c','approval_policy="never"',
    '--ignore-user-config','--ephemeral','--output-schema','/agent/result.schema.json',
    '-o','/tmp/result.json','-'],{stdio:['inherit','ignore','inherit']});
  if (result.status!==0) throw Error('Codex failed');
  process.stdout.write(readFileSync('/tmp/result.json'));
}
