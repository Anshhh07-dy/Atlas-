// crawler.js — real crawler. Works against live URLs when network access is available.
// Each "fetchX" function hits a real public source and normalizes results into entities.
//
// Run standalone:  node src/crawler.js
//
// NOTE: in sandboxed/offline environments without internet egress, fetch() calls
// will fail — wrap calls in try/catch (already done) and fall back to seed data
// via `node src/seed.js`.

const { upsertEntity, addRelationship } = require('./db');
const crypto = require('crypto');

function idFor(type, key) {
  return `${type}_${crypto.createHash('md5').update(key).digest('hex').slice(0, 12)}`;
}

function domainOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

// Source reputation weights — feeds into trust score
const SOURCE_REPUTATION = {
  'remoteok.com': 0.8,
  'github.com': 0.9,
  'api.github.com': 0.9,
  'buddy4study.com': 0.6,
  'scholarships.gov.in': 0.95,
  'aitools.directory': 0.5,
  default: 0.4
};

function trustScoreFor(url, hasDescription, linkOk) {
  const rep = SOURCE_REPUTATION[domainOf(url)] ?? SOURCE_REPUTATION.default;
  let score = rep;
  if (hasDescription) score += 0.05;
  if (linkOk === true) score += 0.05;
  if (linkOk === false) score -= 0.3;
  return Math.max(0, Math.min(1, score));
}

// Verify a link is reachable. Returns true/false/null(unverified).
async function verifyLink(url) {
  try {
    const res = await fetch(url, { method: 'HEAD', redirect: 'follow' });
    return res.ok || (res.status >= 200 && res.status < 400);
  } catch {
    try {
      const res = await fetch(url, { method: 'GET', redirect: 'follow' });
      return res.ok;
    } catch {
      return null; // could not verify (network restricted or down)
    }
  }
}

// ---------------------------------------------------------------------------
// JOBS: RemoteOK public JSON API (https://remoteok.com/api)
// ---------------------------------------------------------------------------
async function fetchRemoteJobs(limit = 20) {
  const url = 'https://remoteok.com/api';
  const res = await fetch(url, { headers: { 'User-Agent': 'discovery-engine/1.0' } });
  if (!res.ok) throw new Error(`RemoteOK fetch failed: ${res.status}`);
  const data = await res.json();
  const jobs = data.filter(d => d.id).slice(0, limit);

  for (const job of jobs) {
    const jobId = idFor('job', job.url || job.id);
    const linkOk = await verifyLink(job.url).catch(() => null);
    const trust = trustScoreFor(url, !!job.description, linkOk);

    upsertEntity({
      id: jobId,
      type: 'job',
      title: `${job.position || job.title} @ ${job.company}`,
      description: (job.description || '').replace(/<[^>]+>/g, '').slice(0, 500),
      url: job.url,
      source_domain: domainOf(url),
      location: job.location || 'Remote',
      metadata: { salary_min: job.salary_min, salary_max: job.salary_max, tags: job.tags || [] },
      trust_score: trust,
      last_verified: new Date().toISOString(),
      link_status: linkOk === null ? 'unverified' : linkOk ? 'ok' : 'broken'
    });

    // Organization entity
    if (job.company) {
      const orgId = idFor('organization', job.company);
      upsertEntity({
        id: orgId, type: 'organization', title: job.company,
        description: '', url: job.company_url || '',
        source_domain: domainOf(job.company_url || ''),
        metadata: {}, trust_score: 0.6
      });
      addRelationship(jobId, orgId, 'offered_by');
    }

    // Topic/skill entities from tags
    for (const tag of (job.tags || []).slice(0, 6)) {
      const topicId = idFor('topic', tag);
      upsertEntity({
        id: topicId, type: 'topic', title: tag,
        description: '', url: '', metadata: {}, trust_score: 0.5
      });
      addRelationship(jobId, topicId, 'requires_skill');
    }
  }
  return jobs.length;
}

// ---------------------------------------------------------------------------
// AI TOOLS / PROJECTS: GitHub Search API (topic-based)
// ---------------------------------------------------------------------------
async function fetchGithubProjects(topic = 'ai-tools', limit = 15) {
  const url = `https://api.github.com/search/repositories?q=topic:${encodeURIComponent(topic)}&sort=stars&order=desc&per_page=${limit}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'discovery-engine/1.0', Accept: 'application/vnd.github+json' } });
  if (!res.ok) throw new Error(`GitHub fetch failed: ${res.status}`);
  const data = await res.json();
  const repos = data.items || [];

  for (const repo of repos) {
    const projId = idFor('project', repo.full_name);
    const linkOk = await verifyLink(repo.html_url).catch(() => null);
    const trust = trustScoreFor('github.com', !!repo.description, linkOk);

    upsertEntity({
      id: projId,
      type: 'project',
      title: repo.full_name,
      description: repo.description || '',
      url: repo.html_url,
      source_domain: 'github.com',
      location: '',
      metadata: { stars: repo.stargazers_count, language: repo.language, topics: repo.topics || [] },
      trust_score: trust,
      last_verified: new Date().toISOString(),
      link_status: linkOk === null ? 'unverified' : linkOk ? 'ok' : 'broken'
    });

    // Organization (repo owner)
    if (repo.owner) {
      const orgId = idFor('organization', repo.owner.login);
      upsertEntity({
        id: orgId, type: 'organization', title: repo.owner.login,
        description: '', url: repo.owner.html_url || '',
        source_domain: 'github.com', metadata: { avatar: repo.owner.avatar_url },
        trust_score: 0.6
      });
      addRelationship(projId, orgId, 'offered_by');
    }

    for (const t of (repo.topics || []).slice(0, 6)) {
      const topicId = idFor('topic', t);
      upsertEntity({
        id: topicId, type: 'topic', title: t,
        description: '', url: '', metadata: {}, trust_score: 0.5
      });
      addRelationship(projId, topicId, 'related_to');
    }
  }
  return repos.length;
}

// ---------------------------------------------------------------------------
// SCHOLARSHIPS: scholarships.gov.in / buddy4study (HTML scraping via fetch)
// Many gov scholarship portals render server-side HTML, parseable with regex
// for a lightweight crawler (no DOM lib dependency).
// ---------------------------------------------------------------------------
async function fetchScholarships(limit = 10) {
  // Example target: a listing page. Adjust selector/regex to actual page structure.
  const url = 'https://www.buddy4study.com/scholarships';
  const res = await fetch(url, { headers: { 'User-Agent': 'discovery-engine/1.0' } });
  if (!res.ok) throw new Error(`Scholarship fetch failed: ${res.status}`);
  const html = await res.text();

  // Lightweight extraction: find scholarship card titles + links.
  // (Real implementation would use cheerio or playwright for robust parsing.)
  const linkRegex = /<a[^>]+href="(\/[^"]*scholarship[^"]*)"[^>]*>([^<]{5,120})<\/a>/gi;
  const seen = new Set();
  let match;
  let count = 0;

  while ((match = linkRegex.exec(html)) && count < limit) {
    const [, href, title] = match;
    const fullUrl = new URL(href, url).toString();
    if (seen.has(fullUrl)) continue;
    seen.add(fullUrl);

    const schId = idFor('scholarship', fullUrl);
    const linkOk = await verifyLink(fullUrl).catch(() => null);
    const trust = trustScoreFor(domainOf(url), true, linkOk);

    upsertEntity({
      id: schId,
      type: 'scholarship',
      title: title.trim(),
      description: '',
      url: fullUrl,
      source_domain: domainOf(url),
      location: 'India',
      metadata: {},
      trust_score: trust,
      last_verified: new Date().toISOString(),
      link_status: linkOk === null ? 'unverified' : linkOk ? 'ok' : 'broken'
    });
    count++;
  }
  return count;
}

// ---------------------------------------------------------------------------
// Orchestrator
// ---------------------------------------------------------------------------
async function runCrawl() {
  const results = {};
  try { results.jobs = await fetchRemoteJobs(15); } catch (e) { results.jobs = `failed: ${e.message}`; }
  try { results.ai_projects = await fetchGithubProjects('artificial-intelligence', 12); } catch (e) { results.ai_projects = `failed: ${e.message}`; }
  try { results.dev_tools = await fetchGithubProjects('developer-tools', 8); } catch (e) { results.dev_tools = `failed: ${e.message}`; }
  try { results.scholarships = await fetchScholarships(10); } catch (e) { results.scholarships = `failed: ${e.message}`; }
  return results;
}

if (require.main === module) {
  runCrawl().then(r => {
    console.log('Crawl results:', JSON.stringify(r, null, 2));
  });
}

module.exports = { runCrawl, fetchRemoteJobs, fetchGithubProjects, fetchScholarships, verifyLink, idFor, domainOf, trustScoreFor };
