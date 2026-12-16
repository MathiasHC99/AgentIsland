export async function githubRequest(endpoint = '', options = {}, env = process.env, fetchImpl = fetch) {
  const { GITHUB_TOKEN, GITHUB_OWNER, GITHUB_REPO } = env;
  if (!GITHUB_TOKEN?.trim() || !GITHUB_OWNER?.trim() || !GITHUB_REPO?.trim()) {
    throw new Error('Missing GitHub configuration');
  }
  if (endpoint && (!endpoint.startsWith('/') || endpoint.startsWith('//'))) throw new Error('Invalid GitHub endpoint');
  const url = 'https://api.github.com/repos/' + encodeURIComponent(GITHUB_OWNER) + '/' + encodeURIComponent(GITHUB_REPO) + endpoint;
  const response = await fetchImpl(url, {
    ...options,
    redirect: 'error',
    headers: {
      Authorization: 'Bearer ' + GITHUB_TOKEN.trim(),
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    },
    signal: options.signal ?? AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    const error = new Error('GitHub API error: ' + response.status + ' ' + response.statusText);
    error.status = response.status;
    throw error;
  }
  return response.status === 204 ? null : response.json();
}

export function getRepository(env = process.env, fetchImpl = fetch) {
  return githubRequest('', {}, env, fetchImpl);
}

export async function getIssues(env = process.env, fetchImpl = fetch) {
  const issues = await githubRequest('/issues?state=all&per_page=100', {}, env, fetchImpl);
  if (!Array.isArray(issues)) throw new Error('Unexpected GitHub issues response');
  return issues.filter(issue => !issue.pull_request);
}

export async function ensureLabel(name, color, env = process.env, fetchImpl = fetch) {
  const endpoint = '/labels/' + encodeURIComponent(name);
  try {
    return await githubRequest(endpoint, {}, env, fetchImpl);
  } catch (error) {
    if (error.status !== 404) throw error;
  }

  try {
    return await githubRequest('/labels', {
      method: 'POST',
      body: JSON.stringify({ name, color }),
    }, env, fetchImpl);
  } catch (error) {
    if (error.status !== 422) throw error;
    // Another setup run may have created the same label after our lookup.
    try {
      return await githubRequest(endpoint, {}, env, fetchImpl);
    } catch (lookupError) {
      if (lookupError.status === 404) throw error;
      throw lookupError;
    }
  }
}

export function createIssue({ title, body, labels }, env = process.env, fetchImpl = fetch) {
  return githubRequest('/issues', {
    method: 'POST',
    body: JSON.stringify({ title, body, labels }),
  }, env, fetchImpl);
}
