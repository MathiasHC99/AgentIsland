import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createRunner } from '../src/runner/server.mjs';

const owner = { login: 'owner' };
const other = { login: 'guest' };
const model = 'qwen3.5:4b';
const label = (name, id, actor = owner) => ({ event: 'labeled', label: { name }, actor, id });
const done = { status: 'done', message: 'Simulated.' };

async function fixture(t, agent = async () => done) {
  const state = {
    issue: { user: owner, state: 'open', labels: [{ name: 'Approved' }] },
    events: [label('Approved', 1)], calls: [], models: [],
    show: () => Response.json({ capabilities: ['completion', 'tools'] }),
  };
  const env = { GITHUB_TOKEN: 'github', GITHUB_OWNER: 'owner', GITHUB_REPO: 'example', RUNNER_TOKEN: 'runner' };
  const server = createRunner({
    env,
    agent(task) { state.calls.push(task); return agent(task); },
    async fetchImpl(url, options) {
      if (url === 'http://127.0.0.1:11434/api/show') {
        assert.equal(options.headers.Authorization, undefined);
        state.models.push(JSON.parse(options.body).model);
        return state.show();
      }
      assert.equal(options.headers.Authorization, 'Bearer github');
      const { pathname, searchParams } = new URL(url);
      if (pathname.endsWith('/events')) {
        const offset = (Number(searchParams.get('page')) - 1) * 100;
        return Response.json(state.events.slice(offset, offset + 100));
      }
      return Response.json({ ...state.issue, number: Number(pathname.split('/').at(-1)) });
    },
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); server.closeAllConnections(); });
  const root = 'http://127.0.0.1:' + server.address().port + '/runs';
  const headers = { Authorization: 'Bearer runner', 'Content-Type': 'application/json' };
  state.post = (issueNumber = 5, chosen = model, extra = {}) => fetch(root, {
    method: 'POST', headers, body: JSON.stringify({ issueNumber, model: chosen, ...extra }),
  });
  state.get = id => fetch(root + '/' + id, { headers });
  state.finish = async id => {
    for (let i = 0; i < 50; i++) {
      const run = await (await state.get(id)).json();
      if (!['checking', 'running'].includes(run.status)) return run;
      await delay(5);
    }
    assert.fail('Run did not finish');
  };
  return Object.assign(state, { root });
}

test('requires a runner secret at startup, submission and polling', async t => {
  assert.throws(() => createRunner({ env: {} }), /RUNNER_TOKEN/);
  const f = await fixture(t);
  assert.equal((await fetch(f.root, { method: 'POST' })).status, 401);
  assert.equal((await fetch(f.root + '/id')).status, 401);
  assert.equal((await f.get('missing')).status, 404);
  assert.equal((await f.post(-1)).status, 400);
  assert.equal((await f.post(1, '')).status, 400);
  assert.deepEqual(f.calls, []);
});

test('checks GitHub author, status and latest approval independently of caller claims', async t => {
  const f = await fixture(t);
  const original = f.issue;
  for (const change of [{ user: other }, { state: 'closed' }, { pull_request: {} },
    { labels: [{ name: 'Ideas' }] }, { labels: [{ name: 'Approved' }, { name: 'Stuck' }] }]) {
    f.issue = { ...original, ...change };
    assert.equal((await f.post(5, model, { approved: true, user: owner })).status, 403);
  }
  f.issue = original;
  f.events = [label('Approved', 1), ...Array(99).fill({ event: 'commented' }), label('Approved', 2, other)];
  assert.equal((await f.post()).status, 403);
  f.issue.labels = [{ name: 'Building' }];
  f.events = [label('Building', 3)];
  assert.equal((await f.post()).status, 403);
  assert.deepEqual(f.models, []);
});

test('reserves one slot, deduplicates concurrent deliveries and pins the model per approval', async t => {
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  const f = await fixture(t, () => wait);
  const responses = await Promise.all([f.post(), f.post()]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 202]);
  const [first, second] = await Promise.all(responses.map(r => r.json()));
  assert.equal(first.id, second.id);
  assert.equal((await f.post(6)).status, 409);
  assert.equal((await f.post(5, 'qwen3:8b')).status, 409);
  assert.equal((await (await f.get(first.id)).json()).status, 'running');
  assert.equal(f.calls[0].model, model);
  assert.equal(f.calls[0].issue.number, 5);
  release(done);
  assert.equal((await f.finish(first.id)).status, 'done');
  f.issue.labels = [{ name: 'Building' }];
  f.events.push({ ...label('Approved', 2), event: 'unlabeled' }, label('Building', 3));
  assert.equal((await (await f.post()).json()).id, first.id);
  assert.equal(f.calls.length, 1);
  f.events.push(label('Approved', 4), label('Building', 5));
  const retry = await (await f.post(5, 'qwen3:8b')).json();
  assert.notEqual(retry.id, first.id);
  assert.equal((await f.finish(retry.id)).status, 'done');
  assert.deepEqual(f.models, [model, 'qwen3:8b']);
});

test('missing, unreachable, remote or unsupported models never launch an agent or fall back', async t => {
  const f = await fixture(t);
  for (const [index, [show, pattern]] of [
    [() => new Response(null, { status: 404 }), /not installed/],
    [() => { throw new Error('offline'); }, /Cannot verify/],
    [() => Response.json({ remote_host: 'cloud' }), /local/],
    [() => Response.json({ capabilities: ['embedding'] }), /tool calls/],
  ].entries()) {
    f.show = show;
    const run = await f.finish((await (await f.post(index + 1)).json()).id);
    assert.equal(run.status, 'stuck');
    assert.match(run.message, pattern);
  }
  assert.deepEqual(f.calls, []);
  assert.deepEqual(f.models, Array(4).fill(model));
});

test('reports questions and failures and releases the slot after each result', async t => {
  const f = await fixture(t, ({ issue }) => {
    if (issue.number === 1) return { status: 'question', message: 'Which colour?' };
    if (issue.number === 2) throw new Error('private error');
    return { status: 'stuck', message: 'Cannot continue.' };
  });
  for (const [number, status, message] of [[1, 'question', 'Which colour?'], [2, 'stuck', 'Agent failed.'],
    [3, 'stuck', 'Cannot continue.']]) {
    const run = await f.finish((await (await f.post(number)).json()).id);
    assert.equal(run.status, status);
    assert.equal(run.message, message);
  }
});
