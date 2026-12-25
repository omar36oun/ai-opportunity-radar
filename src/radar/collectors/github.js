'use strict';
/**
 * GitHub collectors (REST search API, no key required; GITHUB_TOKEN raises the limits).
 *
 *  - github-new-repos    repositories created recently, by stars. Two windows with the same
 *                        star threshold are fetched so the market-trend code can compare
 *                        "created in the last 7 days" with "created 8 to 30 days ago".
 *  - github-issue-demand open issues labelled as enhancements that gather many reactions:
 *                        a measured list of features people ask for (business leads).
 *
 * The search API allows 10 requests per minute without a token. Each collector
 * makes at most two requests, and the shared budget stops us before GitHub does.
 */
const { makeSignal, htmlToText } = require('../signal');

const DAY = 86400000;
const day = function (ms) { return new Date(ms).toISOString().slice(0, 10); };
const SEARCH = 'https://api.github.com/search/';
const GITHUB_HEADERS = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' };

/** Turn one repository search item into a signal. Exported for tests. */
function repoSignal(meta, repo, window, nowIso) {
  if (!repo || !repo.full_name || repo.fork || repo.private) return null;
  const topics = Array.isArray(repo.topics) ? repo.topics : [];
  return makeSignal(meta, {
    category: 'ai-tech',
    kind: 'repo',
    identity: ['github:' + repo.full_name, 'url:github.com/' + repo.full_name],
    title: repo.full_name,
    text: htmlToText(repo.description, 300),
    url: repo.html_url,
    tags: topics.concat(repo.language ? [repo.language] : []),
    metrics: { stars: repo.stargazers_count, forks: repo.forks_count, openIssues: repo.open_issues_count },
    facts: {
      createdAt: repo.created_at,
      pushedAt: repo.pushed_at,
      license: repo.license && repo.license.spdx_id && repo.license.spdx_id !== 'NOASSERTION' ? repo.license.spdx_id : '',
      language: repo.language || '',
      archived: Boolean(repo.archived),
      window: window
    },
    observedAt: nowIso // stars are a state "as of now"; the repository's creation date is kept as a fact
  }, nowIso);
}

function issueSignal(meta, issue, nowIso) {
  if (!issue || !issue.title || issue.pull_request || !issue.reactions) return null;
  const repo = String(issue.repository_url || '').replace('https://api.github.com/repos/', '');
  return makeSignal(meta, {
    category: 'business',
    kind: 'pain-point',
    identity: ['issue:' + repo + '#' + issue.number, 'url:' + String(issue.html_url || '').replace(/^https?:\/\//, '')],
    title: issue.title,
    text: 'Feature requested in ' + repo + ' (' + issue.reactions.total_count + ' reactions, ' + issue.comments + ' comments).',
    url: issue.html_url,
    tags: (issue.labels || []).map(function (l) { return l && l.name; }).filter(Boolean),
    metrics: { reactions: issue.reactions.total_count, comments: issue.comments },
    facts: { repo: repo, createdAt: issue.created_at, updatedAt: issue.updated_at, state: issue.state },
    observedAt: issue.created_at
  }, nowIso);
}

const newRepos = {
  id: 'github-new-repos',
  async collect(ctx) {
    const now = ctx.now();
    const nowIso = new Date(now).toISOString();
    const fresh = 'created:>' + day(now - 7 * DAY);
    const older = 'created:' + day(now - 30 * DAY) + '..' + day(now - 8 * DAY);
    const out = [];
    for (const w of [['recent', fresh], ['older', older]]) {
      const url = SEARCH + 'repositories?q=' + encodeURIComponent(w[1] + ' stars:>40') + '&sort=stars&order=desc&per_page=30';
      const { json } = await ctx.http.getJson(url, { budget: 'github-search', headers: GITHUB_HEADERS, maxBytes: 600000 });
      (json.items || []).forEach(function (r) {
        const s = repoSignal(ctx.meta, r, w[0], nowIso);
        if (s) out.push(s);
      });
    }
    return out;
  }
};

const issueDemand = {
  id: 'github-issue-demand',
  async collect(ctx) {
    const now = ctx.now();
    const nowIso = new Date(now).toISOString();
    const q = 'is:issue is:open label:enhancement reactions:>100 updated:>' + day(now - 90 * DAY);
    const url = SEARCH + 'issues?q=' + encodeURIComponent(q) + '&sort=reactions&order=desc&per_page=20';
    const { json } = await ctx.http.getJson(url, { budget: 'github-search', headers: GITHUB_HEADERS, maxBytes: 600000 });
    return (json.items || []).map(function (i) { return issueSignal(ctx.meta, i, nowIso); }).filter(Boolean);
  }
};

module.exports = { collectors: [newRepos, issueDemand], repoSignal, issueSignal };
