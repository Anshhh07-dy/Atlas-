// db.js — SQLite-backed knowledge graph store using Node's built-in node:sqlite
const { DatabaseSync } = require('node:sqlite');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'data', 'graph.db');
const db = new DatabaseSync(DB_PATH);

db.exec(`
CREATE TABLE IF NOT EXISTS entities (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,              -- scholarship | ai_tool | job | organization | topic | dataset | project
  title TEXT NOT NULL,
  description TEXT,
  url TEXT,
  source_domain TEXT,
  location TEXT,
  metadata TEXT,                   -- JSON blob for type-specific fields
  trust_score REAL DEFAULT 0.5,
  last_verified TEXT,
  link_status TEXT DEFAULT 'unverified', -- ok | broken | unverified
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS relationships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  relation_type TEXT NOT NULL,     -- offered_by | requires_skill | related_to | located_in | works_on
  weight REAL DEFAULT 1.0,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(source_id, target_id, relation_type),
  FOREIGN KEY (source_id) REFERENCES entities(id),
  FOREIGN KEY (target_id) REFERENCES entities(id)
);

CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(type);
CREATE INDEX IF NOT EXISTS idx_entities_title ON entities(title);
CREATE INDEX IF NOT EXISTS idx_rel_source ON relationships(source_id);
CREATE INDEX IF NOT EXISTS idx_rel_target ON relationships(target_id);
`);

function upsertEntity(entity) {
  const {
    id, type, title, description = '', url = '', source_domain = '',
    location = '', metadata = {}, trust_score = 0.5,
    last_verified = null, link_status = 'unverified'
  } = entity;

  const stmt = db.prepare(`
    INSERT INTO entities (id, type, title, description, url, source_domain, location, metadata, trust_score, last_verified, link_status, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(id) DO UPDATE SET
      title=excluded.title,
      description=excluded.description,
      url=excluded.url,
      source_domain=excluded.source_domain,
      location=excluded.location,
      metadata=excluded.metadata,
      trust_score=excluded.trust_score,
      last_verified=excluded.last_verified,
      link_status=excluded.link_status,
      updated_at=datetime('now')
  `);
  stmt.run(id, type, title, description, url, source_domain, location,
    JSON.stringify(metadata), trust_score, last_verified, link_status);
}

function addRelationship(sourceId, targetId, relationType, weight = 1.0) {
  const stmt = db.prepare(`
    INSERT INTO relationships (source_id, target_id, relation_type, weight)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(source_id, target_id, relation_type) DO UPDATE SET weight=excluded.weight
  `);
  stmt.run(sourceId, targetId, relationType, weight);
}

function getEntity(id) {
  const row = db.prepare('SELECT * FROM entities WHERE id = ?').get(id);
  if (!row) return null;
  return { ...row, metadata: JSON.parse(row.metadata || '{}') };
}

function getRelatedEntities(id) {
  const outgoing = db.prepare(`
    SELECT e.*, r.relation_type, r.weight, 'out' as direction
    FROM relationships r JOIN entities e ON e.id = r.target_id
    WHERE r.source_id = ?
  `).all(id);
  const incoming = db.prepare(`
    SELECT e.*, r.relation_type, r.weight, 'in' as direction
    FROM relationships r JOIN entities e ON e.id = r.source_id
    WHERE r.target_id = ?
  `).all(id);
  return [...outgoing, ...incoming].map(row => ({ ...row, metadata: JSON.parse(row.metadata || '{}') }));
}

function search(query, type = null, limit = 30) {
  const q = `%${query.toLowerCase()}%`;
  let sql = `
    SELECT * FROM entities
    WHERE (LOWER(title) LIKE ? OR LOWER(description) LIKE ? OR LOWER(metadata) LIKE ? OR LOWER(location) LIKE ?)
  `;
  const params = [q, q, q, q];
  if (type) {
    sql += ' AND type = ?';
    params.push(type);
  }
  sql += ' ORDER BY trust_score DESC, updated_at DESC LIMIT ?';
  params.push(limit);
  return db.prepare(sql).all(...params).map(row => ({ ...row, metadata: JSON.parse(row.metadata || '{}') }));
}

function listByType(type, limit = 50) {
  return db.prepare('SELECT * FROM entities WHERE type = ? ORDER BY trust_score DESC, updated_at DESC LIMIT ?')
    .all(type, limit)
    .map(row => ({ ...row, metadata: JSON.parse(row.metadata || '{}') }));
}

function stats() {
  const counts = db.prepare('SELECT type, COUNT(*) as n FROM entities GROUP BY type').all();
  const relCount = db.prepare('SELECT COUNT(*) as n FROM relationships').get();
  const total = db.prepare('SELECT COUNT(*) as n FROM entities').get();
  return { total: total.n, byType: counts, relationships: relCount.n };
}

function getGraphSnapshot(limit = 80) {
  const nodes = db.prepare('SELECT id, type, title, trust_score FROM entities ORDER BY trust_score DESC LIMIT ?').all(limit);
  const ids = nodes.map(n => n.id);
  if (ids.length === 0) return { nodes: [], edges: [] };
  const placeholders = ids.map(() => '?').join(',');
  const edges = db.prepare(`
    SELECT source_id, target_id, relation_type FROM relationships
    WHERE source_id IN (${placeholders}) AND target_id IN (${placeholders})
  `).all(...ids, ...ids);
  return { nodes, edges };
}

module.exports = {
  db, upsertEntity, addRelationship, getEntity, getRelatedEntities,
  search, listByType, stats, getGraphSnapshot
};
