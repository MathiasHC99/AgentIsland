import { readFile, mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { ensureLabel, githubRequest } from '../server/github.mjs';
import { approvedIssue } from './checks.mjs';

const states = new Set(['Ideas','Refining','Ready for approval','Approved','Building','Waiting for you','Stuck','Your QA','Done']);
const terminal = new Set(['done','question','stuck']);
const marker = (id, type) => '<!-- agentisland:basic-b:' + type + ':' + id + ' -->';
const labelsOf = issue => issue.labels.map(label => label.name);
const has = (issue,label) => labelsOf(issue).includes(label);

export function createFactory({env, startTask, getRun, fetchImpl=fetch, stateFile}) {
  const file=stateFile || resolve(env.FACTORY_STATE_FILE || '.agentisland-factory/run.json');
  const owned = object => object?.login?.toLowerCase() === env.GITHUB_OWNER.trim().toLowerCase();
  const api=(endpoint, method='GET', value)=>githubRequest(endpoint,{method,
    ...(value===undefined ? {} : {body:JSON.stringify(value)})},env,fetchImpl);
  async function list(endpoint) {
    const all=[];
    for (let page=1; page<=100; page++) {
      const rows=await api(endpoint+(endpoint.includes('?')?'&':'?')+'per_page=100&page='+page);
      all.push(...rows);
      if (rows.length<100) return all;
    }
    throw new Error('GitHub pagination limit reached.');
  }
  async function load() {
    try { return JSON.parse(await readFile(file,'utf8')); }
    catch (error) { if (error.code==='ENOENT') return null; throw error; }
  }
  async function save(value) {
    await mkdir(dirname(file),{recursive:true,mode:0o700});
    await writeFile(file+'.tmp',JSON.stringify(value)+'\n',{mode:0o600});
    await rename(file+'.tmp',file);
  }
  async function label(issue,to) {
    if (['Waiting for you','Stuck'].includes(to)) await ensureLabel(to,to==='Stuck'?'b60205':'fbca04',env,fetchImpl);
    const fresh=await api('/issues/'+issue.number);
    if (fresh.state!=='open' || !owned(fresh.user)) return false;
    const from = labelsOf(issue).filter(x=>states.has(x));
    const current=labelsOf(fresh).filter(x=>states.has(x));
    if (current.length!==from.length || current.some(x=>!from.includes(x))) return false;
    await api('/issues/'+issue.number+'/labels','PUT',{labels:[...labelsOf(fresh).filter(x=>!states.has(x)),to]});
    return true;
  }
  const comments=number=>list('/issues/'+number+'/comments');
  async function report(number,id,type,message) {
    const tag=marker(id,type);
    if (!(await comments(number)).some(c=>owned(c.user)&&c.body?.startsWith(tag))) {
      await api('/issues/'+number+'/comments','POST',{body:tag+'\n\n'+message});
    }
  }
  const queue=()=>list('/issues?state=open&sort=created&direction=asc');
  const isOwnedIssue=i=>!i.pull_request&&owned(i.user);

  async function reapprove(issue) {
    const all=await comments(issue.number);
    const question=all.filter(c=>owned(c.user)&&/^<!-- agentisland:basic-b:question:[0-9a-f-]+ -->/.test(c.body||'')).at(-1);
    // A reply from the repository owner, after the question, is the owner's approval to resume.
    const reply=all.find(c=>owned(c.user)&&c.id>question?.id&&c.body?.trim()&&!c.body.trimStart().startsWith('<!-- agentisland:'));
    if (reply) await label(issue,'Approved');
  }

  async function dispatch() {
    const active=await load();
    if (active) return {status:'already-active',issue:active.number};
    const all=(await queue()).filter(isOwnedIssue);
    if (all.some(i=>has(i,'Building'))) return {status:'untracked-building',issue:all.find(i=>has(i,'Building')).number};
    for (const waiting of all.filter(i=>has(i,'Waiting for you'))) await reapprove(waiting);
    for (const candidate of (await queue()).filter(i=>isOwnedIssue(i)&&has(i,'Approved'))) {
      const approved=await approvedIssue(candidate.number,env,fetchImpl);
      if (!approved) continue;
      const allComments=await comments(candidate.number);
      const ownerComments=allComments.filter(c=>owned(c.user));
      const specs=ownerComments.filter(c=>c.body?.startsWith('<!-- agentisland:refine:'+candidate.number+':') &&
        (!approved.approvedAt || (c.created_at<=approved.approvedAt && c.updated_at<=approved.approvedAt)));
      const latest=specs.at(-1);
      const task={specification:latest?.body?.slice(0,20000),feedback:ownerComments.filter(c=>latest&&c.id>latest.id&&
        (!approved.approvedAt || (c.created_at<=approved.approvedAt && c.updated_at<=approved.approvedAt)) &&
        !c.body?.trimStart().startsWith('<!-- agentisland:')).slice(-10).map(c=>c.body.slice(0,3000))};
      if (!task.specification) {
        await report(candidate.number,approved.approvalId,'stuck','No approved specification found. Return this issue to refinement.');
        await label(approved.issue,'Stuck');
        return {status:'stuck',issue:candidate.number};
      }
      const model=env.FACTORY_MODEL?.trim();
      if (!model || !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(model)) throw new Error('Configure FACTORY_MODEL with an installed Ollama tag.');
      // Save before changing GitHub so a restart never loses a Building issue.
      const state={number:candidate.number,approvalId:approved.approvalId,model};
      await save(state);
      if (!await label(approved.issue,'Building')) { await save(null); return {status:'changed'}; }
      const started=await startTask(candidate.number, model, task);
      if (started.run) {
        await save({...state,id:started.run.id});
        return {status:'started',id:started.run.id,issue:candidate.number};
      }
      // Collector reports failure and frees the queue on the next tick.
      await save({...state,error:started.error});
      return {status:'dispatch-failed', issue:candidate.number};
    }
    return {status:'idle'};
  }

  async function collect() {
    const active=await load();
    if (!active) return {status:'idle'};
    const issue=await api('/issues/'+active.number);
    const run=active.id&&getRun(active.id);
    if (run&&!terminal.has(run.status)) return {status:run.status,issue:active.number};
    if (issue.state!=='open'||!owned(issue.user)||!has(issue,'Building')) {
      await save(null);
      return {status:'changed',issue:active.number};
    }
    const result=run||{status:'stuck',message:active.error||'Runner restarted before collection. Review the branch and reapprove to retry.'};
    const id=run?.id||active.approvalId;
    if (result.status==='done'&&result.branch==='issue-'+active.number) {
      const found=await list('/pulls?state=open&base=main&head='+encodeURIComponent(env.GITHUB_OWNER+':'+result.branch));
      const pull=found[0]||await api('/pulls','POST',{title:'Issue #'+active.number+': '+issue.title.slice(0,180),
        head:result.branch,base:'main',body:'Closes #'+active.number+'\n\n**Agent summary (verify in QA)**\n\n'+(result.message||'')});
      await label(issue,'Your QA');
      await save(null);
      return {status:'qa',url:pull.html_url};
    }
    const question=result.status==='question';
    await report(active.number,id,question?'question':'stuck',result.status==='done'?'Missing a pushed issue branch.':result.message);
    await label(issue,question?'Waiting for you':'Stuck');
    await save(null);
    return {status:question?'waiting':'stuck',issue:active.number};
  }

  let pending=false;
  return async endpoint=>{
    if (pending) return {status:'busy'};
    pending=true;
    try { return await (endpoint==='start'?dispatch():collect()); }
    finally {pending=false;}
  };
}
