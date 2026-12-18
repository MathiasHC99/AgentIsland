import { createIssue, ensureLabel, githubRequest } from '../src/server/github.mjs';

const colors = {
  Flagged: 'B60205',
  Ideas: 'BFDADC',
  Refining: 'D4C5F9',
  'Ready for approval': 'FBCA04',
  Approved: '0E8A16',
  Building: '1D76DB',
  'Your QA': 'F9D0C4',
  Done: '006B75',
};
const marker = '<!-- agentisland:github-issue-test-1.3 -->';
const testBody = 'Verify that AgentIsland can create a GitHub issue with the initial Basic A label `Ideas`.\n\n' + marker;

async function findTestIssue() {
  for (let page = 1; ; page++) {
    const issues = await githubRequest('/issues?state=all&per_page=100&page=' + page);
    const match = issues.find(issue => !issue.pull_request && issue.body?.includes(marker));
    if (match || issues.length < 100) return match;
  }
}

try {
  for (const [status, color] of Object.entries(colors)) {
    const label = await ensureLabel(status, color);
    console.log('Label ready:', label.name);
  }

  let issue = await findTestIssue();
  if (!issue) {
    issue = await createIssue({
      title: 'Verify GitHub issue creation for AgentIsland',
      body: testBody,
      labels: ['Ideas'],
    });
  }
  const saved = await githubRequest('/issues/' + issue.number);
  const states = saved.labels.filter(label => Object.hasOwn(colors, label.name));
  if (states.length !== 1) {
    throw new Error('Expected one Basic A state on test issue #' + saved.number);
  }
  console.log('Verified test issue:', saved.html_url, '(' + states[0].name + ')');
} catch (error) {
  console.error('Test failed:', error.message);
  process.exitCode = 1;
}
