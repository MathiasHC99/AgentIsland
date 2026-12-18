import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {promisify} from 'node:util';

const exec=promisify(execFile);
const modelContainer='agentisland-ollama';
const image='agentisland-codex:0.178.0';

// Docker CLI runs on the trusted host. No host paths, inherited CLI arguments
// or credentials are passed into the agent container.
export async function docker(args,timeout,input='') {
  const pending=exec('docker',args,{timeout,windowsHide:true,maxBuffer:1024*1024});
  pending.child.stdin.on('error',()=>{});
  pending.child.stdin.end(input);
  return (await pending).stdout;
}

export function dockerAgent(call=docker) {
  async function run(action,model,input,timeout) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(model)) throw Error('Invalid model');
    const deadline=Date.now()+timeout;
    const info=JSON.parse(await call(['inspect','--type','container','--format',
      '{{json .}}',modelContainer],Math.min(timeout,5000)));
    if (!info.State?.Running || info.HostConfig?.NetworkMode!=='none' ||
        !/^[a-f0-9]{64}$/.test(info.Id)) throw Error('Expected running Ollama with network_mode none');
    const remaining=deadline-Date.now();
    if (remaining<=0) throw Object.assign(Error('Timeout'),{code:'ETIMEDOUT'});
    const name='agentisland-job-'+randomUUID();
    try {
      return await call(['run','--rm','--pull=never','--name',name,'-i',
        '--network','container:'+info.Id,'--read-only','--user','1000:1000',
        '--cap-drop=ALL','--security-opt=no-new-privileges','--pids-limit=128',
        '--memory=1g','--tmpfs','/tmp:rw,nosuid,nodev,size=128m,mode=1777',
        '--tmpfs','/home/node:rw,nosuid,nodev,size=128m,mode=0700,uid=1000,gid=1000',
        image,action,model],remaining,input);
    } catch (error) {
      // Killing the CLI alone may leave the job running in Docker Desktop.
      await call(['rm','-f',name],5000).catch(()=>{});
      if (error.killed) error.code='ETIMEDOUT';
      throw error;
    }
  }
  return {
    async verifyModel(model) {
      const data=JSON.parse(await run('check',model,'',30000));
      if (data.ready!==true) throw Error('Model or network check failed');
      return null;
    },
    async launch(_file,args,{input,timeout}) {
      const output=await run('edit',args[args.indexOf('--model')+1],input,timeout);
      await writeFile(args[args.indexOf('-o')+1],output,{flag:'wx',mode:0o600});
      return [];
    }
  };
}
