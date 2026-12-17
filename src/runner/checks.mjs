import { githubRequest } from '../server/github.mjs';

const states = new Set(['Ideas', 'Refining', 'Ready for approval', 'Approved', 'Building',
  'Your QA', 'Done', 'Waiting for you', 'Stuck']);

// Basic A replaces Approved with Building before handing the task to the runner.
// Use the original approval event as the identity of this attempt in both states.
export async function approvedIssue(number, env, fetchImpl = fetch) {
  const get = path => githubRequest(path, {}, env, fetchImpl);
  const path = '/issues/' + number;
  const issue = await get(path);
  const owned = user => user?.login?.toLowerCase() === env.GITHUB_OWNER.trim().toLowerCase();
  const labels = issue.labels.map(label => label.name).filter(name => states.has(name));
  if (issue.number !== number || issue.pull_request || issue.state !== 'open' || !owned(issue.user)
      || labels.length !== 1 || !['Approved', 'Building'].includes(labels[0])) return null;

  let approval, building;
  for (let page = 1; ; page++) {
    const events = await get(path + '/events?per_page=100&page=' + page);
    for (const event of events) {
      if (event.event === 'closed' || event.event === 'reopened') {
        approval = building = null;
      } else if (event.event === 'labeled' && states.has(event.label.name)) {
        if (event.label.name === 'Building') building = event;
        else {
          approval = event.label.name === 'Approved' ? event : null;
          building = null;
        }
      }
    }
    if (events.length < 100) break;
  }
  if (!approval?.id || !owned(approval.actor)) return null;
  if (labels[0] === 'Building' && !owned(building?.actor)) return null;
  return { issue, approvalId: approval.id, approvedAt: approval.created_at };
}

export async function checkModel(model, env, fetchImpl = fetch) {
  const base = new URL(env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434');
  if (base.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) {
    throw new Error('Expected local Ollama');
  }
  const response = await fetchImpl(base.origin + '/api/show', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model }), redirect: 'error', signal: AbortSignal.timeout(5000),
  });
  if (response.status === 404) return 'Model is not installed in Ollama.';
  if (!response.ok) throw new Error('Ollama check failed');
  const info = await response.json();
  if (info.remote_host || info.remote_model) return 'Choose a local Ollama model.';
  if (!['completion', 'tools'].every(cap => info.capabilities?.includes(cap))) {
    return 'Model must support completion and tool calls.';
  }
  return null;
}
