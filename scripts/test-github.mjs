import { getRepository, getIssues } from '../src/server/github.mjs';

try {
  console.log('Connecting to GitHub...');
  const repository = await getRepository();
  console.log('Connection successful!');
  console.log('Repository:', repository.full_name);
  console.log('Private:', repository.private);
  const issues = await getIssues();
  console.log('Issues returned:', issues.length);
  for (const issue of issues) console.log('#' + issue.number + ' - ' + issue.title + ' [' + issue.state + ']');
  console.log('GitHub API test completed!');
} catch (error) {
  console.error('Test failed:', error.message);
  process.exitCode = 1;
}
