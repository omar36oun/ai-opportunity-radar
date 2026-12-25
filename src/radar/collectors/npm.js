'use strict';
/**
 * npm collector: AI and agent packages from the public registry search.
 *
 * The search response already carries weekly and monthly download totals, so
 * growth needs no extra request: the last 7 days are compared with the average
 * week of the last 30 days (a package whose latest week is above its monthly
 * average is growing). That is a ratio between two reported numbers, not a forecast.
 */
const { makeSignal } = require('../signal');

const QUERIES = ['ai agent', 'llm', 'mcp server'];

/** "git+https://github.com/owner/repo.git" -> "owner/repo", else null. */
function githubRepoOf(link) {
  const m = String(link || '').match(/github\.com[/:]([^/\s]+)\/([^/\s#?]+?)(?:\.git)?(?:[/#?].*)?$/i);
  return m ? m[1] + '/' + m[2] : null;
}

/** Weekly rate versus the 30-day average week, or null when it cannot be computed. */
function weeklyGrowth(weekly, monthly) {
  if (!(weekly > 0) || !(monthly > 0)) return null;
  return (weekly * 30) / (7 * monthly) - 1;
}

function packageSignal(meta, obj, nowIso) {
  const p = obj && obj.package;
  if (!p || !p.name) return null;
  const repo = githubRepoOf(p.links && p.links.repository);
  const weekly = obj.downloads && obj.downloads.weekly;
  const monthly = obj.downloads && obj.downloads.monthly;
  const growth = weeklyGrowth(weekly, monthly);
  return makeSignal(meta, {
    category: 'ai-tech',
    kind: 'package',
    identity: ['npm:' + p.name].concat(repo ? ['github:' + repo] : []),
    title: p.name,
    text: p.description,
    url: (p.links && p.links.npm) || 'https://www.npmjs.com/package/' + p.name,
    tags: p.keywords || [],
    metrics: Object.assign({ weeklyDownloads: weekly, monthlyDownloads: monthly, dependents: obj.dependents }, growth === null ? {} : { weeklyGrowth: growth }),
    facts: { version: p.version, publishedAt: p.date, license: typeof p.license === 'string' ? p.license : '' },
    observedAt: nowIso
  }, nowIso);
}

module.exports = {
  collectors: [{
    id: 'npm-ai-packages',
    async collect(ctx) {
      const nowIso = new Date(ctx.now()).toISOString();
      const seen = new Set();
      const out = [];
      for (const q of QUERIES) {
        const { json } = await ctx.http.getJson('https://registry.npmjs.org/-/v1/search?size=20&text=' + encodeURIComponent(q), { budget: 'npm' });
        (json.objects || []).forEach(function (o) {
          const s = o && o.package && !seen.has(o.package.name) ? packageSignal(ctx.meta, o, nowIso) : null;
          if (s) { seen.add(o.package.name); out.push(s); }
        });
      }
      return out;
    }
  }],
  packageSignal, githubRepoOf, weeklyGrowth
};
