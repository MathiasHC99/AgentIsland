import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const workflows = ['01 AgentIsland Basic A - Refine an issue', '02-start', '03-track', '02b-start', '04-collect-results'].map(file =>
  JSON.parse(readFileSync(new URL('../n8n/' + file + '.json', import.meta.url), 'utf8')));
const [refine, start, track] = workflows;
const owner = { login: 'MathiasHC99' };
const issue = (state, extra = {}) => ({
  number: 7, state: 'open', title: 'Board', url: 'https://api.github.com/repos/MathiasHC99/AgentIsland/issues/7',
  body: 'Show the board.', labels: [{ name: state }, { name: 'documentation' }], user: owner, ...extra,
});
const items = values => values.map(json => ({ json }));
const itemList = values => ({
  all: () => items(values), first: () => items(values)[0], itemMatching: index => items(values)[index],
});

// Run the Code node stored in the import file with the same input and named-node data it uses in n8n.
function run(workflow, nodeName, input, previous = {}) {
  const node = workflow.nodes.find(node => node.name === nodeName);
  const execute = new Function('$input', '$', node.parameters.jsCode);
  return execute(itemList(input), name => itemList(previous[name])).map(item => item.json);
}

test('all imported nodes are reachable, and no exports contain instance credentials', () => {
  for (const w of workflows) {
    const visited = new Set();
    function visit(name) {
      if (visited.has(name)) return;
      const node = w.nodes.find(node => node.name === name);
      assert.ok(node, name);
      visited.add(name);
      assert.equal(node.credentials, undefined);
      for (const branch of w.connections[name]?.main ?? []) {
        for (const edge of branch) visit(edge.node);
      }
    }
    visit(w.nodes.find(node => node.type.endsWith('.scheduleTrigger')).name);
    assert.equal(visited.size, w.nodes.length);
    assert.equal(w.active, false);
  }
});

test('refinement handles a retry after posting and includes feedback that arrived during a model call', () => {
  const task = issue('Refining');
  const comment = (id, body) => ({ id, body, user: owner, issue_url: task.url });
  const draft = comment(20, '<!-- agentisland:refine:7:0 -->\nFirst draft');
  const plan = comments => run(refine, 'Plan refinement', [{ body: comments }], { 'Select issues for refinement': [task] });
  assert.equal(plan([draft])[0].posted, true);
  task.labels[0].name = 'Ready for approval';
  assert.deepEqual(plan([draft]), []);
  const [next] = plan([comment(18, 'Use keyboard controls.'), draft]);
  assert.equal(next.posted, false);
  assert.deepEqual(next.task.ownerFeedback, ['Use keyboard controls.']);
  assert.match(next.marker, /:7:18 -->$/);
});

test('only a complete structured Ollama reply becomes a GitHub comment', () => {
  const plan = { marker: '<!-- test -->' };
  const fields = { goal: 'Confirm access', task: 'Create issue', scope: 'One repo',
    acceptance: 'Issue has Ideas label', questions: 'None' };
  const result = { done: true, done_reason: 'stop', message: { content: JSON.stringify(fields) } };
  const prepare = reply => run(refine, 'Prepare draft comment', [reply], { 'Plan refinement': [plan] });
  assert.match(prepare(result)[0].body, /\*\*Acceptance criteria\*\*\nIssue has Ideas label/);
  assert.throws(() => prepare({ ...result, done_reason: 'length' }), /Incomplete/);
  assert.throws(() => prepare({ ...result, message: { content: '{}' } }), /Missing refinement field/);
});

test('a human changing state during refinement takes precedence over the pending handoff', () => {
  const plan = { number: 7, from: ['Refining'], to: 'Ready for approval', issueState: 'open' };
  const check = state => run(refine, 'Check current state for handoff', [issue(state)], { 'Plan handoff': [plan] });
  assert.deepEqual(check('Approved'), []);
  assert.deepEqual(check('Refining')[0].labels, ['documentation', 'Ready for approval']);
});

test('building requires the owner’s approval and a free build slot', () => {
  const task = issue('Approved');
  const find = tasks => run(start, 'Find approved issues', [{ body: tasks }]);
  assert.deepEqual(find([task, issue('Building', { number: 8 })]), []);
  assert.deepEqual(find([task]), [task]);
  const approve = actor => run(start, 'Verify owner approval', [{ body: [
    { event: 'labeled', actor, label: { name: 'Approved' }, id: 8, created_at: '2026-12-01' },
  ] }], { 'Find approved issues': [task] });
  assert.deepEqual(approve({ login: 'someone-else' }), []);
  assert.equal(approve(owner)[0].to, 'Building');
});

test('review follows the issue branch and completion follows a merge or issue closure', () => {
  const pr = { base: { ref: 'main' }, head: { ref: 'issue-7', repo: { full_name: 'MathiasHC99/AgentIsland' } },
    state: 'open', draft: false, updated_at: '2026-12-01' };
  const match = (task, pulls) => run(track, 'Match issue branches', [{ body: pulls }],
    { 'Find tasks to track': [{ issues: [task] }] });
  assert.deepEqual(match(issue('Building'), [{ ...pr, head: { ...pr.head, ref: 'issue-71' } }]), []);
  assert.deepEqual(match(issue('Building'), [{ ...pr, draft: true }]), []);
  assert.equal(match(issue('Building'), [pr])[0].to, 'Your QA');
  assert.deepEqual(match(issue('Your QA'), [{ ...pr, state: 'closed' }]), []);
  assert.equal(match(issue('Your QA'), [{ ...pr, merged_at: '2026-12-02' }])[0].to, 'Done');
  assert.equal(match(issue('Ideas', { state: 'closed' }), [])[0].to, 'Done');
});

const [,,,dispatch,collect] = workflows;
test('Basic B dispatches one approved job over the private gateway and blocks on Building',()=>{
  for(const w of [dispatch,collect]){
    for(const node of w.nodes){
      if(node.parameters.jsCode) new Function('$input','$',node.parameters.jsCode);
      if(node.parameters.genericAuthType==='httpHeaderAuth')
        assert.match(node.parameters.url,/^=?http:\/\/172\.18\.0\.1:4174\//);
    }
  }
  assert.equal(run(dispatch,'Find approved issues',[{body:[issue('Approved'),issue('Building')]}]).length,0);
  const eligible=run(dispatch,'Find approved issues',[{body:[issue('Approved')]}]);
  const [plan]=run(dispatch,'Verify owner approval',[{body:[{event:'labeled',id:71,created_at:'2026',actor:owner,label:{name:'Approved'}}]}],
    {'Find approved issues':eligible});
  assert.equal(plan.approvalId,71);
  assert.equal(plan.to,'Building');
});
test('Basic B opens the matching PR, handles questions, failure and owner-only resumption',()=>{
  const plan={number:7,approvalId:71,built:'2026-01-01'};
  const outcome=status=>run(collect,'Plan outcome',[{status,message:'summary',branch:'issue-7'}],{'Match approval':[plan]})[0];
  assert.equal(outcome('running'),undefined);
  assert.equal(outcome('stuck').to,'Stuck');
  const q=outcome('question');
  assert.equal(q.to,'Waiting for you');
  const resume=user=>run(refine,'Owner replied',[{body:[{user:owner,id:1,body:q.tag},{user,id:2,body:'blue'}]}],{'Waiting issues':[issue('Waiting for you')]});
  assert.equal(resume({login:'guest'}).length,0);
  assert.equal(resume(owner)[0].to,'Approved');
  const ok=outcome('done');
  assert.equal(ok.to,'Your QA');
  const [pr]=run(collect,'Prepare PR',[{body:[]}],{'Successful build':[ok],'Refresh build':[issue('Building')]});
  assert.equal(pr.payload.head,'issue-7');
  assert.equal(pr.payload.base,'main');
  assert.match(pr.payload.body,/Closes #7/);
});

test('runner report, warning, additive PR label and Stuck issue label',()=>{
  const plan={number:7,approvalId:4,built:'2026-01-01'};
  const outcome=pass=>run(collect,'Plan outcome',[{status:'done',branch:'issue-7',message:'Summary',
    flags:['existing tests'],checks:{pass,summary:'4 passed'}}],{'Match approval':[plan]})[0];
  const ok=outcome(true);
  assert.equal(ok.to,'Your QA');
  const prev={'Successful build':[ok],'Refresh build':[issue('Building')]};
  const [pr]=run(collect,'Prepare PR',[{body:[]}],prev);
  assert.match(pr.payload.body,/Flagged.*existing tests/);
  assert.match(pr.payload.body,/Runner checks[\s\S]*4 passed/);
  assert.deepEqual(run(collect,'Flagged PR only',[{number:15}],prev),[{number:15}]);
  assert.deepEqual(run(collect,'Flagged PR only',[{number:15}],{'Successful build':[{warning:''}]}),[]);
  const failed=outcome(false);
  assert.equal(failed.to,'Stuck');
  for(const [name,source,item] of [['QA','PR ready',ok],['report','Report posted',failed]]){
    const [next]=run(collect,'Check '+name+' transition',[issue('Building')],{[source]:[item]});
    assert.deepEqual(next.labels,['documentation','Flagged',item.to]);
  }
});
