import { githubRequest } from '../server/github.mjs';

// Resolve only the approved revision. Never trust a prompt supplied over HTTP.
export async function approvedTask({issue, approvedAt}, env, fetchImpl) {
  const comments = [];
  for (let page=1; page<=100; page++) {
    const rows = await githubRequest('/issues/'+issue.number+'/comments?per_page=100&page='+page, {}, env, fetchImpl);
    comments.push(...rows);
    if (rows.length<100) break;
    if (page===100) throw new Error('Too many comments');
  }
  const owned = comments.filter(c => c.user?.login?.toLowerCase()===env.GITHUB_OWNER.toLowerCase()
    && c.created_at<=approvedAt && c.updated_at<=approvedAt && c.body?.trim());
  const spec = owned.findLast(c => c.body.startsWith('<!-- agentisland:refine:'+issue.number+':'));
  if (!spec) return null;
  const feedback = owned.filter(c => c.id>spec.id && !c.body.trimStart().startsWith('<!-- agentisland:'));
  return {specification:spec.body.slice(0,20000), feedback:feedback.slice(-10).map(c=>c.body.slice(0,3000))};
}
