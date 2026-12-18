import { createServer } from 'node:http';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { approvedIssue, checkModel } from './checks.mjs';
import { approvedTask } from './factory.mjs';

async function readTask(req) {
  let body = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 4096) return null;
  }
  try { return JSON.parse(body); } catch { return null; }
}

export function createRunner({ env, agent, fetchImpl = fetch, automated = false, verifyModel = checkModel }) {
  if (!env.RUNNER_TOKEN?.trim()) throw new Error('Set RUNNER_TOKEN before starting the runner.');
  const expected = Buffer.from('Bearer ' + env.RUNNER_TOKEN.trim());
  const runs = new Map();
  const attempts = new Map();
  let busy = false;

  async function execute(run, approval) {
    const {issue} = approval;
    try {
      const problem = await verifyModel(run.model, env, fetchImpl);
      if (problem) {
        run.status = 'stuck';
        run.message = problem;
        return;
      }
      run.status = 'preparing';
      const task = automated ? await approvedTask(approval,env,fetchImpl) : undefined;
      if (automated && !task) {
        run.status='stuck';
        run.message='No approved specification found. Return this issue to refinement.';
        return;
      }
      run.status = 'running';
      const result = await agent({ issue, model: run.model, ...task && {task} });
      if (!['done', 'question', 'stuck'].includes(result?.status)
          || typeof result.message !== 'string' || !result.message.trim()) {
        throw new Error('Invalid agent result');
      }
      if (result.checks) run.checks=result.checks;
      if (result.flags?.length) run.flags=result.flags;
      if(env.AGENT_MODE==='docker' && result.status==='done' && result.checks?.pass!==true) {
        run.status='stuck';
        run.message='Runner tests missing or failed.';
        return;
      }
      run.status = result.status;
      run.message = result.message;
      if (result.branch === 'issue-' + run.issueNumber) run.branch = result.branch;
    } catch {
      run.message = run.status === 'checking' ? 'Cannot verify the model with local Ollama.' : 'Agent failed.';
      run.status = 'stuck';
    } finally {
      busy = false;
    }
  }

  async function startTask(issueNumber, model, approvalId) {
    let approved;
    try { approved = await approvedIssue(issueNumber, env, fetchImpl); }
    catch { return {code:502,error:'Could not verify issue approval with GitHub.'}; }
    if (!approved || (automated && (approved.approvalId!==approvalId ||
        !approved.issue.labels.some(l=>l.name==='Building')))) return {code:403,error:'Expected an open, owner-authored and approved issue.'};
    const key = issueNumber + ':' + approved.approvalId;
    const previous = attempts.get(key);
    if (previous) return previous.model === model ? {code:200,run:previous} :
      {code:409,error:'This approval already has a different model.'};
    if (busy) return {code:409,error:'Another task is active.'};
    const run = {id:randomUUID(),issueNumber,model,status:'checking'};
    busy = true;
    runs.set(run.id, run);
    attempts.set(key, run);
    void execute(run, approved);
    return {code:202,run};
  }
  const server = createServer(async (req, res) => {
    function send(code, body) {
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
    }
    const token = Buffer.from(req.headers.authorization || '');
    if (token.length !== expected.length || !timingSafeEqual(token, expected)) {
      return send(401, { error: 'Runner token required.' });
    }
    if (automated && req.method==='GET' && req.url==='/health') return send(200,{busy});
    const match = req.url.match(/^\/results\/(\d+)\/(\d+)$/);
    if (automated && req.method==='GET' && match) {
      return send(200, attempts.get(match[1]+':'+match[2]) ?? {status:'missing'});
    }
    if (req.method === 'GET' && req.url.startsWith('/runs/')) {
      const run = runs.get(req.url.slice('/runs/'.length));
      return run ? send(200, run) : send(404, { error: 'Unknown run.' });
    }
    if (req.method !== 'POST' || req.url !== '/runs') return send(404, { error: 'Unknown route.' });
    const task = await readTask(req).catch(() => null);
    const { issueNumber, approvalId } = task ?? {};
    const model = automated ? env.FACTORY_MODEL : task?.model;
    if (automated && !Number.isSafeInteger(approvalId)) return send(400,{error:'Missing approvalId.'});
    if (!Number.isSafeInteger(issueNumber) || issueNumber < 1 || typeof model !== 'string'
        || !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(model)) {
      return send(400, { error: 'Provide a positive issueNumber and an Ollama model.' });
    }
    const result = await startTask(issueNumber, model, approvalId);
    return send(result.code, result.run ?? {error:result.error});
  });
  return server;
}
