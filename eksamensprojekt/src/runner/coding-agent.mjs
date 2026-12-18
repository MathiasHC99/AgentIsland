import {inspectChanges,verifyProject} from './verify-project.mjs';
import { execFile, spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile, lstat, cp, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import schema from './result.schema.json' with { type: 'json' };
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { createInterface } from 'node:readline';

import { applyEdits, editPrompt, projectFiles } from './project-edits.mjs';

const exec = promisify(execFile);
const allowedEnvironment = /^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|TMP|TEMP|TMPDIR|LANG|LC_ALL|HOME|USERPROFILE|APPDATA|LOCALAPPDATA)$/i;
const schemaPath = fileURLToPath(new URL('./result.schema.json', import.meta.url));
const terminalStatuses = new Set(schema.properties.status.enum);
export function parseAgentResult(value) {
  // Only accept one complete object. Never pick a winner among conflicting outcomes.
  const clean = value.trim();
  const first = clean.indexOf('{'), last = clean.lastIndexOf('}');
  if (first < 0 || last < first || /[\[\]{}]/.test(clean.slice(0, first) + clean.slice(last+1))) {
    throw new SyntaxError('Expected a single JSON object.');
  }
  const raw = clean.slice(first, last+1);
  const result = JSON.parse(raw);
  // Count separators outside strings because JSON.parse silently collapses duplicate keys.
  const separators = raw.replace(/"(?:[^"\\]|\\.)*"/g, '').match(/:/g);
  const edits = result.edits ?? [];
  if (!Array.isArray(edits) || result.edits===null || (edits.length && result.status!=='done') ||
      Object.keys(result).some(k=>!schema.required.includes(k)) ||
      separators?.length !== Object.keys(result).length + 3*edits.length || !terminalStatuses.has(result.status) ||
      typeof result.message !== 'string' || !result.message.trim()) {
    throw new Error('Invalid agent result; expected JSON with status and message.');
  }
  return {...(edits.length?{edits}:{}),status: result.status, message: result.message.trim().slice(0, 1800)};
}

export const projectRoot = 'eksamensprojekt/factory projects/';

async function isFolder(path) {
  const stat = await lstat(path).catch(e=>{ if (e.code!=='ENOENT') throw e; });
  if (stat && !stat.isDirectory()) throw new Error('Expected a directory');
  return Boolean(stat);
}

// New work stays outside the deliverable folder until the branch is ready for its PR.
async function prepareProject(cwd, issue, branch) {
  const projectDir = projectRoot+branch+'/';
  const destination = join(cwd,projectDir);
  if (await isFolder(destination)) return {projectDir, workDir:projectDir};
  const workDir = branch+'/';
  const work = join(cwd,workDir);
  // An existing project can seed a new issue, but it is never a write target.
  const source = issue.body?.match(/eksamensprojekt\/(?:factory projects|games)\/([a-z0-9][a-z0-9_-]*)\//i)?.[1];
  if (source) {
    for (const root of [projectRoot,'eksamensprojekt/games/']) {
      const original=join(cwd,root,source);
      if (await isFolder(original)) {
        await cp(original,work,{recursive:true,errorOnExist:true,force:false});
        return {projectDir,workDir};
      }
    }
    throw new Error('Missing source project');
  }
  await mkdir(work);
  return {projectDir,workDir};
}

export function canCommit(path, projectDir) {
  return path.startsWith(projectDir) && !path.includes('\\') && path.split('/').every(part =>
    part && !part.startsWith('.') && !/(?:^|[.-])(?:secret|credentials?)(?:[.-]|$)|\.(?:pem|pfx|key)$/i.test(part));
}

// Kill the CLI process group on timeout, not only its top-level process.
export function runCodex(file,args,{cwd,env,timeout,input}) {
  return new Promise((ok,fail)=>{
    const windows=process.platform==='win32';
    const child=spawn(file,args,{cwd,env,shell:false,detached:!windows,windowsHide:true,stdio:['pipe','pipe','ignore']});
    child.stdin.on('error',error=>{ if(error.code!=='EPIPE')fail(error); });
    child.stdin.end(input);
    const actions=[];
    createInterface({input:child.stdout}).on('line',line=>{
      // Record only event types and outcomes. Tool arguments and stdout can contain secrets.
      try {
        const {type,item}=JSON.parse(line);
        if (type==='item.completed' && actions.length<100 &&
            ['command_execution','file_change','tool_call','error'].includes(item?.type)) {
          actions.push({type:item.type,status:item.status,exitCode:item.exit_code});
        }
      } catch { /* Ignore non-event diagnostics. */ }
    });
    let expired=false;
    const timer=setTimeout(()=>{
      expired=true;
      if (!child.pid) return;
      if (windows) {
        execFile('taskkill',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,timeout:5000},()=>{
          if (child.exitCode===null) child.kill('SIGKILL');
        });
      } else {
        try { process.kill(-child.pid,'SIGKILL'); } catch { child.kill('SIGKILL'); }
      }
    },timeout);
    child.once('error',error=>{clearTimeout(timer);fail(error);});
    child.once('close',code=>{
      clearTimeout(timer);
      if (expired) fail(Object.assign(new Error('Coding agent timed out'),{code:'ETIMEDOUT'}));
      else if (code!==0) fail(new Error('Coding agent exited nonzero'));
      else ok(actions);
    });
  });
}

export function makeCodingAgent(env, {runFile = exec, launch = runCodex, verify = env.AGENT_MODE==='docker' ? verifyProject : null,
  logDir = resolve('.agentisland-factory')} = {}) {
  const childEnv = Object.fromEntries(Object.entries(env).filter(([key]) => allowedEnvironment.test(key)));
  const repo = 'https://github.com/' + encodeURIComponent(env.GITHUB_OWNER) + '/' + encodeURIComponent(env.GITHUB_REPO) + '.git';
  const gitAuth = {...childEnv, GIT_TERMINAL_PROMPT:'0', GIT_CONFIG_COUNT:'1',
    GIT_CONFIG_KEY_0:'http.https://github.com/.extraheader',
    GIT_CONFIG_VALUE_0:'Authorization: Basic ' + Buffer.from('x-access-token:' + env.GITHUB_TOKEN).toString('base64')};
  return async ({issue, model, task}) => {
    if (!task?.specification) return {status:'stuck', message:'No approved specification found; refine and approve again.'};
    const temp = await mkdtemp(join(tmpdir(), 'agentisland-'));
    const cwd = join(temp, 'repo');
    const branch = 'issue-' + issue.number;
    const deadline = Date.now() + 30 * 60_000;
    const left = () => Math.max(0, deadline - Date.now());
    const git = async (args, {network = false, ...options} = {}) => {
      if (!left()) throw new Error('Timed out after 30 minutes.');
      return runFile('git', args, {cwd, env:network ? gitAuth : {...childEnv, GIT_TERMINAL_PROMPT:'0'},
        timeout:Math.min(left(), 60_000), maxBuffer:2_000_000, ...options});
    };
    let codexHome;
    let flags=[];
    try {
      await git(['clone','--no-tags','--single-branch','--branch','main',repo,cwd],
        {cwd:temp, network:true});
      const {stdout: refs} = await git(['ls-remote','--heads','origin','refs/heads/'+branch],{network:true});
      if (refs.trim()) {
        await git(['fetch','--no-tags','origin','refs/heads/'+branch],{network:true});
        await git(['checkout','-b',branch,'FETCH_HEAD']);
      } else {
        await git(['checkout','-b',branch]);
      }
      const before = (await git(['rev-parse','HEAD'])).stdout.trim();
      let projectDir, workDir;
      try { ({projectDir,workDir} = await prepareProject(cwd,issue,branch)); }
      catch { return {status:'stuck',message:'Could not prepare the issue workspace. Check the source project path.'}; }
      const projectPath = join(cwd,workDir);
      // Include copied input in the baseline so an unchanged copy never triggers a PR.
      await git(['add','--',workDir]);
      const baseline = (await git(['write-tree'])).stdout.trim();
      const last = join(temp,'result.json');
      // On Windows, Codex refuses to create helper binaries under the system temp folder.
      await mkdir(logDir,{recursive:true,mode:0o700});
      codexHome = await mkdtemp(join(logDir,'codex-'));
      let sources;
      try { sources=await projectFiles(projectPath); }
      catch { return {status:'stuck',message:'Cannot read project. Check file sizes, permissions and symbolic links.'}; }
      const prompt=editPrompt(sources,issue,task);
      let actions;
      try {
        actions = await launch(env.CODEX_BIN || (process.platform==='win32'?'codex.exe':'codex'), ['exec','--json','--oss','--local-provider','ollama','--model',model,
          '--sandbox','read-only','-c','approval_policy="never"','--ignore-user-config','--ephemeral',
          '--output-schema',schemaPath,'-o',last,'-'],
          {cwd:projectPath,input:prompt, env:{...childEnv, CODEX_HOME:codexHome, CODEX_OSS_BASE_URL:new URL(env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').origin+'/v1'},
            timeout:Math.max(1,left())});
      } catch (error) {
        return {status:'stuck',message:(!left() || error.code==='ETIMEDOUT') ? 'The coding agent exceeded the 30-minute limit.' :
          env.AGENT_MODE==='docker' ? 'Docker agent failed. Run npm run docker:check on the runner host.' :
          error.code === 'ENOENT' ? 'Codex CLI not found; set CODEX_BIN to its executable.' : 'Codex exited without a usable result; check the local setup and model.'};
      }
      let raw = '', result;
      async function rejectResult(reason) {
        const name = 'issue-'+issue.number+'-last-error.json';
        try {
          let preview = raw;
          for (const secret of [env.GITHUB_TOKEN, env.RUNNER_TOKEN, gitAuth.GIT_CONFIG_VALUE_0]) {
            if (secret) preview = preview.replaceAll(secret,'[redacted]');
          }
          await mkdir(logDir,{recursive:true,mode:0o700});
          await writeFile(join(logDir,name),JSON.stringify({
            time:new Date().toISOString(),model,projectDir,reason,actions,preview:preview.slice(0,8000)
          },null,2),{mode:0o600});
          console.error('Agent response rejected:', reason, join(logDir,name));
        } catch { console.error('Could not write local agent diagnostic:', name); }
        return {status:'stuck',message:reason+'. Check the local runner log. No changes were pushed.'};
      }
      try {
        raw = await readFile(last,'utf8');
        result = parseAgentResult(raw);
      } catch (error) {
        return await rejectResult(!raw.trim() ? 'Missing or empty final response' :
          error instanceof SyntaxError ? 'Invalid or ambiguous JSON' : 'Invalid status or message');
      }
      if (result.status !== 'done') return result;
      if ((await git(['rev-parse','HEAD'])).stdout.trim() !== before) {
        return {status:'stuck',message:'The agent committed or changed HEAD; review manually.'};
      }
      if ((await git(['branch','--show-current'])).stdout.trim() !== branch) {
        return {status:'stuck',message:'The agent changed branches; review manually.'};
      }
      if (result.edits) {
        if (verify && result.edits.some(e=>/(^|[\\/])\.github([\\/]|$)/i.test(e?.path))) {
          return {status:'stuck',message:'Blocked a protected .github/ edit. Nothing was pushed.',flags:['.github/']};
        }
        try { await applyEdits(projectPath,sources,result.edits,Boolean(verify)); }
        catch (error) {
          if (error.editNumber) return await rejectResult('Edit '+error.editNumber+' did not match exactly one source fragment');
          return await rejectResult(error.stderr ? 'JavaScript syntax check failed' :
            'Invalid edit path, missing source file or file write failed');
        }
      }
      await git(['add','--all']);
      const changes = async ref => (await git(['diff','--cached','--name-only','-z','--no-renames',ref])).stdout.split('\0').filter(Boolean);
      const files = await changes(baseline);
      if (!files.length) return await rejectResult('The agent reported done but Git found no file changes');
      if(verify) flags=await inspectChanges(git,baseline);
      if (!files.every(path => canCommit(path, workDir))) return {...await rejectResult('The agent changed a restricted path'),flags};
      if (workDir!==projectDir) {
        await mkdir(join(cwd,projectRoot),{recursive:true});
        await rename(projectPath,join(cwd,projectDir));
        await git(['add','--all']);
      }
      const deliverables = await changes('HEAD');
      if (!deliverables.length) return await rejectResult('No project files to submit');
      if (!deliverables.every(path => canCommit(path, projectDir))) return {status:'stuck',message:'The agent changed a restricted path; no changes were pushed.'};
      const modeDiff=(await git(['diff','--cached','--raw'])).stdout;
      if (/(?:^|\s)(?:120000|160000)(?:\s|$)/m.test(modeDiff)) {
        return {status:'stuck',message:'Symbolic links and submodule changes require manual review.'};
      }
      let checks;
      if(verify) {
        checks=await verify(join(cwd,projectDir),left(),undefined,async diagnostic=>{
          const file=join(logDir,'issue-'+issue.number+'-test-failure.json');
          try {
            let text=JSON.stringify({time:new Date().toISOString(),...diagnostic},null,2);
            for(const token of [env.RUNNER_TOKEN,env.GITHUB_TOKEN,gitAuth.GIT_CONFIG_VALUE_0]){
              if(token)text=text.replaceAll(token,'[redacted]');
            }
            await writeFile(file,text,{mode:0o600});
            console.error('Test failure (local only):',file);
          } catch { console.error('Could not write test diagnostic'); }
        });
        if(checks?.pass!==true || !checks.summary) {
          return {status:'stuck',message:checks?.summary || 'Missing test result.',checks,flags};
        }
      }
      await git(['-c','user.name=AgentIsland runner','-c','user.email=agentisland-runner@users.noreply.github.com',
        '-c','core.hooksPath='+resolve(temp,'no-hooks'),'commit','-m','Implement issue #'+issue.number]);
      // Use the fixed HTTPS URL and never force-push; a competing change is a failure.
      await git(['-c','core.hooksPath='+resolve(temp,'no-hooks'),'push',repo,'HEAD:refs/heads/'+branch],{network:true});
      return {status:'done',message:result.message,branch,...(verify?{checks,flags}:{})};
    } catch (error) {
      console.error('[Basic B] Byggefejl:', error?.message ?? 'Ukendt fejl');
      return {status:'stuck',flags,message:!left() ? 'The task exceeded the 30-minute limit.' :
        'The approved task could not be completed; check Git, the CLI and repository permissions.'};
    } finally {
      if (codexHome) await rm(codexHome,{recursive:true,force:true}).catch(()=>{});
      await rm(temp,{recursive:true,force:true}).catch(()=>{});
    }
  };
}
