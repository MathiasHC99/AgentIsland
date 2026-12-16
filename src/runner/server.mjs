import { createServer } from 'node:http';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { approvedIssue, checkModel } from './checks.mjs';

async function readTask(req) {
  let body = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 4096) return null;
  }
  try { return JSON.parse(body); } catch { return null; }
}

export function createRunner({ env, agent, fetchImpl = fetch }) {
  if (!env.RUNNER_TOKEN?.trim()) throw new Error('Set RUNNER_TOKEN before starting the runner.');
  const expected = Buffer.from('Bearer ' + env.RUNNER_TOKEN.trim());
  const runs = new Map();
  const attempts = new Map();
  let busy = false;

  async function execute(run, issue) {
    try {
      const problem = await checkModel(run.model, env, fetchImpl);
      if (problem) {
        run.status = 'stuck';
        run.message = problem;
        return;
      }
      run.status = 'running';
      const result = await agent({ issue, model: run.model });
      if (!['done', 'question', 'stuck'].includes(result?.status)
          || typeof result.message !== 'string' || !result.message.trim()) {
        throw new Error('Invalid agent result');
      }
      run.status = result.status;
      run.message = result.message;
    } catch {
      run.message = run.status === 'checking' ? 'Cannot verify the model with local Ollama.' : 'Agent failed.';
      run.status = 'stuck';
    } finally {
      busy = false;
    }
  }

  return createServer(async (req, res) => {
    function send(code, body) {
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
    }
    const token = Buffer.from(req.headers.authorization || '');
    if (token.length !== expected.length || !timingSafeEqual(token, expected)) {
      return send(401, { error: 'Runner token required.' });
    }
    if (req.method === 'GET' && req.url.startsWith('/runs/')) {
      const run = runs.get(req.url.slice('/runs/'.length));
      return run ? send(200, run) : send(404, { error: 'Unknown run.' });
    }
    if (req.method !== 'POST' || req.url !== '/runs') return send(404, { error: 'Unknown route.' });
    const task = await readTask(req).catch(() => null);
    const { issueNumber, model } = task ?? {};
    if (!Number.isSafeInteger(issueNumber) || issueNumber < 1 || typeof model !== 'string'
        || !/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(model)) {
      return send(400, { error: 'Provide a positive issueNumber and an Ollama model.' });
    }
    let approved;
    try { approved = await approvedIssue(issueNumber, env, fetchImpl); }
    catch { return send(502, { error: 'Could not verify issue approval with GitHub.' }); }
    if (!approved) return send(403, { error: 'Expected an open, owner-authored and approved issue.' });

    // Keep lookup and reservation synchronous, even when two GitHub checks finish together.
    const key = issueNumber + ':' + approved.approvalId;
    const previous = attempts.get(key);
    if (previous) {
      if (previous.model !== model) return send(409, { error: 'This approval already has a different model.' });
      return send(200, previous);
    }
    if (busy) return send(409, { error: 'Another task is active.' });
    const run = { id: randomUUID(), issueNumber, model, status: 'checking' };
    busy = true;
    runs.set(run.id, run);
    attempts.set(key, run);
    send(202, run);
    void execute(run, approved.issue);
  });
}
