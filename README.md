# Atlas — Discovery Engine (working slice)

A domain-agnostic knowledge graph that connects jobs, scholarships, open-source
projects/tools, organizations, and topics — with trust scoring and link
verification. This is a real, runnable fullstack app: zero npm install needed
(Node 22+ only), built on `node:sqlite` and a plain `http` server.

## Run it

```bash
node --no-warnings src/seed.js     # populate the DB with sample data
node --no-warnings src/server.js   # start the server
# open http://localhost:3000
```

Requires **Node 22.5+** (for built-in `node:sqlite`). No `npm install` step.

## Architecture

```
src/db.js       — SQLite schema: entities + relationships (the knowledge graph)
src/crawler.js  — real crawler: RemoteOK API, GitHub Search API, scholarship sites
src/seed.js     — offline sample data, same shape as crawler output
src/server.js   — HTTP server + JSON API (no Express)
public/         — vanilla HTML/CSS/JS frontend (no build step, no framework)
data/graph.db   — SQLite database file (created on first run)
```

### Data model

Every discovered thing is an **entity** with a `type` (job, scholarship,
project, organization, topic, dataset), a trust score, link-verification
status, and source metadata. Entities connect via **relationships**
(`offered_by`, `requires_skill`, `related_to`, ...). A topic like
`machine-learning` can be linked to a job, a GitHub project, *and* a
scholarship simultaneously — that's the graph doing its job: surfacing
connections across domains that wouldn't show up in a normal search.

### Trust scoring

`crawler.js` computes a trust score from: source domain reputation
(`SOURCE_REPUTATION` map), whether a description was extracted, and whether
the link was verified reachable (`verifyLink`, via HTTP HEAD/GET). Scores
feed the "signal bar" UI element next to every result.

## Running the real crawler

`src/crawler.js` is fully functional — it calls:

- `fetchRemoteJobs()` — RemoteOK public JSON API (`https://remoteok.com/api`)
- `fetchGithubProjects(topic)` — GitHub Search API (`api.github.com/search/repositories`)
- `fetchScholarships()` — lightweight HTML scrape of a scholarship listing page

```bash
node --no-warnings src/crawler.js
```

This requires outbound internet access. In sandboxed environments without
network egress, use `seed.js` instead (same data shape, so the rest of the
app is unaffected).

To extend: add a new `fetchX()` function in `crawler.js`, normalize results
into `upsertEntity()` + `addRelationship()` calls following the existing
pattern, and add it to `runCrawl()`.

## API

- `GET /api/search?q=...&type=...` — full-text search across entities
- `GET /api/entity/:id` — entity detail + all connected entities (the graph)
- `GET /api/list?type=...` — list entities by type
- `GET /api/stats` — entity/relationship counts
- `GET /api/graph?limit=80` — node/edge snapshot for graph visualization

## Extending toward the full vision

This slice covers 3 verticals with ~70 entities. To scale toward "universal":

1. **More crawlers**: each new source is one `fetchX()` function — arXiv,
   data.gov.in, Devpost, AngelList, university research pages, etc.
2. **Better entity resolution**: current dedup is exact-URL/title hashing.
   Real dedup needs fuzzy matching (e.g. embedding similarity on titles+descriptions).
3. **Scheduled re-crawling**: run `verifyLink()` periodically on existing
   entities to catch broken links / outdated content (`link_status`, `last_verified`
   columns are already there for this).
4. **Swap SQLite for Postgres** once entity count grows past ~100k rows —
   the `db.js` interface is small enough to reimplement against `pg`.
5. **Recommendation API**: `/api/entity/:id` already returns the local graph
   neighborhood — a recommender is just ranking + traversing that further.
