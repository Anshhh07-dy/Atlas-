// app.js — vanilla JS frontend for Atlas Discovery Engine

const viewSearch = document.getElementById('view-search');
const viewEntity = document.getElementById('view-entity');
const searchForm = document.getElementById('search-form');
const searchInput = document.getElementById('search-input');
const resultsEl = document.getElementById('results');
const statsBar = document.getElementById('stats-bar');
const navLinks = document.querySelectorAll('.navlink');
const backBtn = document.getElementById('back-btn');
const entityDetail = document.getElementById('entity-detail');
const connectionsList = document.getElementById('connections-list');

let activeType = '';
let lastQuery = '';

const TYPE_LABELS = {
  job: 'Job',
  scholarship: 'Scholarship',
  project: 'Project',
  organization: 'Organization',
  topic: 'Topic',
  ai_tool: 'AI Tool',
  dataset: 'Dataset'
};

const RELATION_LABELS = {
  offered_by: 'Offered by',
  requires_skill: 'Requires skill',
  related_to: 'Related to',
  located_in: 'Located in',
  works_on: 'Works on'
};

// ---------------- Helpers ----------------

function signalBar(score, big = false) {
  const bars = 5;
  const lit = Math.max(1, Math.round(score * bars));
  let cls = '';
  if (score >= 0.7) cls = 'high';
  else if (score < 0.4) cls = 'low';
  let html = `<div class="signal-bar ${cls}">`;
  for (let i = 0; i < bars; i++) {
    const h = 30 + (i + 1) * (70 / bars);
    html += `<span style="height:${big ? h : h * 0.5}%" class="${i < lit ? 'lit' : ''}"></span>`;
  }
  html += '</div>';
  return html;
}

function escapeHtml(str) {
  return (str || '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
}

function timeAgo(iso) {
  if (!iso) return 'unverified';
  const d = new Date(iso);
  const diffH = Math.floor((Date.now() - d) / 3600000);
  if (diffH < 1) return 'just now';
  if (diffH < 24) return `${diffH}h ago`;
  return `${Math.floor(diffH / 24)}d ago`;
}

// ---------------- Rendering: Search ----------------

function renderStats(stats) {
  if (!stats || !stats.byType) { statsBar.innerHTML = ''; return; }
  const parts = stats.byType.map(t =>
    `<span><span class="stat-num">${t.n}</span> ${TYPE_LABELS[t.type] || t.type}${t.n === 1 ? '' : 's'}</span>`
  );
  parts.push(`<span><span class="stat-num">${stats.relationships}</span> connections</span>`);
  statsBar.innerHTML = parts.join('');
}

function renderResults(results, query) {
  if (!results.length) {
    resultsEl.innerHTML = `
      <div class="empty-state">
        <div class="ghost">∅</div>
        <p>Nothing found for “${escapeHtml(query)}”${activeType ? ' in ' + TYPE_LABELS[activeType] : ''}.</p>
      </div>`;
    return;
  }
  resultsEl.innerHTML = results.map(r => `
    <div class="result-row" data-id="${escapeHtml(r.id)}">
      <div class="result-trust" title="Trust score: ${(r.trust_score * 100).toFixed(0)}%">
        ${signalBar(r.trust_score, true)}
      </div>
      <div class="result-body">
        <p class="result-type">${TYPE_LABELS[r.type] || r.type}</p>
        <h3 class="result-title">${escapeHtml(r.title)}</h3>
        ${r.description ? `<p class="result-desc">${escapeHtml(r.description)}</p>` : ''}
        <div class="result-meta">
          ${r.location ? `<span>${escapeHtml(r.location)}</span>` : ''}
          ${r.source_domain ? `<span>${escapeHtml(r.source_domain)}</span>` : ''}
          <span class="link-status ${r.link_status}">${r.link_status}</span>
          <span>verified ${timeAgo(r.last_verified)}</span>
        </div>
      </div>
    </div>
  `).join('');

  resultsEl.querySelectorAll('.result-row').forEach(row => {
    row.addEventListener('click', () => loadEntity(row.dataset.id));
  });
}

async function runSearch(query) {
  lastQuery = query;
  if (!query.trim()) {
    resultsEl.innerHTML = '';
    return;
  }
  const params = new URLSearchParams({ q: query });
  if (activeType) params.set('type', activeType);
  const res = await fetch(`/api/search?${params}`);
  const data = await res.json();
  renderResults(data.results, query);
}

// ---------------- Rendering: Entity Detail ----------------

function groupConnections(related) {
  const groups = {};
  for (const r of related) {
    const label = r.direction === 'out'
      ? (RELATION_LABELS[r.relation_type] || r.relation_type)
      : `Has ${TYPE_LABELS[r.type]?.toLowerCase() || r.type}`;
    if (!groups[label]) groups[label] = [];
    groups[label].push(r);
  }
  return groups;
}

function renderEntity(entity, related) {
  entityDetail.innerHTML = `
    <p class="entity-type">${TYPE_LABELS[entity.type] || entity.type}</p>
    <h1 class="entity-title">${escapeHtml(entity.title)}</h1>
    ${entity.description ? `<p class="entity-desc">${escapeHtml(entity.description)}</p>` : ''}
    <div class="entity-trust-row">
      ${signalBar(entity.trust_score, true)}
      <span>Trust ${(entity.trust_score * 100).toFixed(0)}%</span>
      <span class="link-status ${entity.link_status}">${entity.link_status}</span>
      <span>verified ${timeAgo(entity.last_verified)}</span>
    </div>
    ${entity.url ? `<a class="entity-link" href="${escapeHtml(entity.url)}" target="_blank" rel="noopener">Visit source →</a>` : ''}
    <div class="entity-meta-grid">
      ${entity.location ? `<div class="meta-item"><p class="meta-label">Location</p><p class="meta-value">${escapeHtml(entity.location)}</p></div>` : ''}
      ${entity.source_domain ? `<div class="meta-item"><p class="meta-label">Source</p><p class="meta-value">${escapeHtml(entity.source_domain)}</p></div>` : ''}
      ${entity.metadata?.stars !== undefined ? `<div class="meta-item"><p class="meta-label">Stars</p><p class="meta-value">${entity.metadata.stars.toLocaleString()}</p></div>` : ''}
      ${entity.metadata?.language ? `<div class="meta-item"><p class="meta-label">Language</p><p class="meta-value">${escapeHtml(entity.metadata.language)}</p></div>` : ''}
    </div>
  `;

  if (!related.length) {
    connectionsList.innerHTML = `<p class="hint">No connections discovered yet.</p>`;
    return;
  }

  const groups = groupConnections(related);
  connectionsList.innerHTML = Object.entries(groups).map(([label, items]) => `
    <div class="connection-group">
      <p class="connection-group-label">${escapeHtml(label)}</p>
      ${items.map(item => `
        <div class="connection-item" data-id="${escapeHtml(item.id)}">
          <span class="connection-arrow">→</span>
          <span class="connection-type">${TYPE_LABELS[item.type] || item.type}</span>
          <span class="connection-name">${escapeHtml(item.title)}</span>
        </div>
      `).join('')}
    </div>
  `).join('');

  connectionsList.querySelectorAll('.connection-item').forEach(item => {
    item.addEventListener('click', () => loadEntity(item.dataset.id));
  });
}

async function loadEntity(id) {
  const res = await fetch(`/api/entity/${encodeURIComponent(id)}`);
  if (!res.ok) return;
  const data = await res.json();
  renderEntity(data.entity, data.related);
  viewSearch.classList.add('hidden');
  viewEntity.classList.remove('hidden');
  window.scrollTo(0, 0);
  history.pushState({ entity: id }, '', `#entity/${id}`);
}

function showSearch() {
  viewEntity.classList.add('hidden');
  viewSearch.classList.remove('hidden');
  history.pushState({}, '', '#');
}

// ---------------- Events ----------------

searchForm.addEventListener('submit', e => {
  e.preventDefault();
  runSearch(searchInput.value);
});

navLinks.forEach(btn => {
  btn.addEventListener('click', () => {
    navLinks.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    activeType = btn.dataset.type;
    if (lastQuery) runSearch(lastQuery);
    else if (activeType) loadTypeList(activeType);
    else resultsEl.innerHTML = '';
  });
});

async function loadTypeList(type) {
  const res = await fetch(`/api/list?type=${encodeURIComponent(type)}`);
  const data = await res.json();
  renderResults(data.results, '');
}

backBtn.addEventListener('click', showSearch);

window.addEventListener('popstate', () => {
  if (location.hash.startsWith('#entity/')) {
    loadEntity(decodeURIComponent(location.hash.replace('#entity/', '')));
  } else {
    showSearch();
  }
});

// ---------------- Init ----------------

(async function init() {
  const res = await fetch('/api/stats');
  const stats = await res.json();
  renderStats(stats);

  if (location.hash.startsWith('#entity/')) {
    loadEntity(decodeURIComponent(location.hash.replace('#entity/', '')));
  }

  // Show a few seed results by default so the page isn't empty
  searchInput.value = 'machine learning';
  runSearch('machine learning');
})();
