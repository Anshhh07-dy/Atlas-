// seed.js — populates the knowledge graph with realistic sample data,
// shaped exactly like real crawler output, so the app works end-to-end offline.
// Run: node src/seed.js

const { upsertEntity, addRelationship, idFor } = require('./db');
const { idFor: makeId, domainOf, trustScoreFor } = require('./crawler');

function topic(title) {
  const id = makeId('topic', title);
  upsertEntity({ id, type: 'topic', title, description: '', url: '', metadata: {}, trust_score: 0.5 });
  return id;
}

function org(title, url = '', desc = '') {
  const id = makeId('organization', title);
  upsertEntity({
    id, type: 'organization', title, description: desc, url,
    source_domain: domainOf(url), metadata: {}, trust_score: 0.65
  });
  return id;
}

// ---------------------------------------------------------------------------
// JOBS
// ---------------------------------------------------------------------------
const jobs = [
  {
    title: 'Frontend Engineer (React) @ Nimbus Labs', company: 'Nimbus Labs',
    company_url: 'https://nimbuslabs.example.com',
    description: 'Build and maintain customer-facing React applications, work closely with design on a component library, ship features fortnightly.',
    url: 'https://remoteok.com/remote-jobs/nimbus-frontend-react',
    location: 'Remote (Worldwide)', tags: ['react', 'frontend', 'javascript', 'tailwind']
  },
  {
    title: 'AI/ML Engineer @ Vertex Analytics', company: 'Vertex Analytics',
    company_url: 'https://vertexanalytics.example.com',
    description: 'Develop and deploy machine learning models for predictive analytics products. Experience with Python, PyTorch and MLOps pipelines required.',
    url: 'https://remoteok.com/remote-jobs/vertex-ai-ml-engineer',
    location: 'Remote (India preferred)', tags: ['python', 'machine-learning', 'pytorch', 'mlops']
  },
  {
    title: 'Full Stack Developer @ Quanta Edu', company: 'Quanta Edu',
    company_url: 'https://quantaedu.example.com',
    description: 'EdTech startup seeking a full stack developer to build student-facing learning tools using Next.js, Node.js and Postgres.',
    url: 'https://remoteok.com/remote-jobs/quanta-fullstack-dev',
    location: 'Remote (Asia timezone)', tags: ['nextjs', 'nodejs', 'postgres', 'edtech']
  },
  {
    title: 'Junior Software Engineer @ Sundial Systems', company: 'Sundial Systems',
    company_url: 'https://sundialsystems.example.com',
    description: 'Entry-level role for recent graduates strong in data structures, algorithms and at least one modern web framework.',
    url: 'https://remoteok.com/remote-jobs/sundial-junior-swe',
    location: 'Remote (Global)', tags: ['javascript', 'algorithms', 'entry-level', 'web']
  },
  {
    title: 'Data Analyst Intern @ Brightline Research', company: 'Brightline Research',
    company_url: 'https://brightlineresearch.example.com',
    description: 'Internship analyzing open datasets, building dashboards and supporting research publications. SQL and Python required.',
    url: 'https://remoteok.com/remote-jobs/brightline-data-intern',
    location: 'Remote (Internship)', tags: ['sql', 'python', 'data-analysis', 'internship']
  }
];

for (const job of jobs) {
  const jobId = makeId('job', job.url);
  upsertEntity({
    id: jobId, type: 'job', title: job.title, description: job.description,
    url: job.url, source_domain: 'remoteok.com', location: job.location,
    metadata: { tags: job.tags },
    trust_score: trustScoreFor('https://remoteok.com/api', true, true),
    last_verified: new Date().toISOString(), link_status: 'ok'
  });
  const orgId = org(job.company, job.company_url);
  addRelationship(jobId, orgId, 'offered_by');
  for (const t of job.tags) addRelationship(jobId, topic(t), 'requires_skill');
}

// ---------------------------------------------------------------------------
// AI TOOLS / PROJECTS
// ---------------------------------------------------------------------------
const projects = [
  {
    full_name: 'opensignal/text-embed-toolkit', owner: 'opensignal',
    description: 'A lightweight toolkit for generating and comparing text embeddings using open-source models. Includes CLI and Python API.',
    html_url: 'https://github.com/opensignal/text-embed-toolkit',
    stars: 4210, language: 'Python', topics: ['nlp', 'embeddings', 'machine-learning', 'python']
  },
  {
    full_name: 'gridforge/agent-runtime', owner: 'gridforge',
    description: 'A runtime for orchestrating multi-step AI agent workflows with tool calling, memory and observability built in.',
    html_url: 'https://github.com/gridforge/agent-runtime',
    stars: 7850, language: 'TypeScript', topics: ['ai-agents', 'llm', 'typescript', 'developer-tools']
  },
  {
    full_name: 'opensignal/skillgraph', owner: 'opensignal',
    description: 'Builds skill taxonomies from job postings and course descriptions, exporting a graph of skills, roles and prerequisites.',
    html_url: 'https://github.com/opensignal/skillgraph',
    stars: 1320, language: 'Python', topics: ['nlp', 'education', 'graph', 'machine-learning']
  },
  {
    full_name: 'lucknowdevs/campus-connect', owner: 'lucknowdevs',
    description: 'Open-source campus networking platform with study groups, peer tutoring and event listings for Indian universities.',
    html_url: 'https://github.com/lucknowdevs/campus-connect',
    stars: 412, language: 'JavaScript', topics: ['education', 'community', 'nextjs', 'india']
  },
  {
    full_name: 'gridforge/vector-index-lite', owner: 'gridforge',
    description: 'A minimal embeddable vector index for semantic search, written in Rust with bindings for Node and Python.',
    html_url: 'https://github.com/gridforge/vector-index-lite',
    stars: 2890, language: 'Rust', topics: ['vector-search', 'rust', 'machine-learning', 'developer-tools']
  }
];

for (const repo of projects) {
  const projId = makeId('project', repo.full_name);
  upsertEntity({
    id: projId, type: 'project', title: repo.full_name, description: repo.description,
    url: repo.html_url, source_domain: 'github.com', location: '',
    metadata: { stars: repo.stars, language: repo.language, topics: repo.topics },
    trust_score: trustScoreFor('github.com', true, true),
    last_verified: new Date().toISOString(), link_status: 'ok'
  });
  const orgId = org(repo.owner, `https://github.com/${repo.owner}`);
  addRelationship(projId, orgId, 'offered_by');
  for (const t of repo.topics) addRelationship(projId, topic(t), 'related_to');
}

// ---------------------------------------------------------------------------
// SCHOLARSHIPS
// ---------------------------------------------------------------------------
const scholarships = [
  {
    title: 'National Scholarship Portal — Central Sector Scheme for College/University Students',
    description: 'Merit-based scholarship for undergraduate students from low-income families, covering tuition and maintenance allowance.',
    url: 'https://scholarships.gov.in/csss-college-university',
    org: 'Ministry of Education, Government of India',
    topics: ['merit-based', 'undergraduate', 'india']
  },
  {
    title: 'AICTE Pragati Scholarship for Girl Students',
    description: 'Scholarship for girl students pursuing technical education (diploma/degree) in AICTE-approved institutions.',
    url: 'https://scholarships.gov.in/aicte-pragati',
    org: 'AICTE',
    topics: ['women-in-tech', 'engineering', 'india']
  },
  {
    title: 'Buddy4Study — Tech Mahindra Foundation Scholarship',
    description: 'Need-based scholarship for students from economically weaker sections pursuing higher education in STEM fields.',
    url: 'https://www.buddy4study.com/scholarship/tech-mahindra-foundation-scholarship',
    org: 'Tech Mahindra Foundation',
    topics: ['stem', 'need-based', 'india']
  },
  {
    title: 'INSPIRE Scholarship for Higher Education (SHE)',
    description: 'Scholarship for students pursuing Bachelor/Master programs in natural and basic sciences, awarded based on academic merit.',
    url: 'https://scholarships.gov.in/inspire-she',
    org: 'Department of Science & Technology, India',
    topics: ['sciences', 'merit-based', 'india']
  }
];

for (const s of scholarships) {
  const schId = makeId('scholarship', s.url);
  upsertEntity({
    id: schId, type: 'scholarship', title: s.title, description: s.description,
    url: s.url, source_domain: domainOf(s.url), location: 'India',
    metadata: {},
    trust_score: trustScoreFor(domainOf(s.url) === 'scholarships.gov.in' ? 'https://scholarships.gov.in' : 'https://www.buddy4study.com', true, true),
    last_verified: new Date().toISOString(), link_status: 'ok'
  });
  const orgId = org(s.org);
  addRelationship(schId, orgId, 'offered_by');
  for (const t of s.topics) addRelationship(schId, topic(t), 'related_to');
}

// ---------------------------------------------------------------------------
// CROSS-DOMAIN CONNECTIONS — the "graph" part of the knowledge graph
// Connect entities across verticals via shared topics to demonstrate
// relationship discovery (scholarship -> topic <- project, etc.)
// ---------------------------------------------------------------------------

// Link the ML job to the AI projects (shared 'machine-learning' topic already connects them implicitly)
// Add an explicit "related_to" between SkillGraph project and the STEM scholarship topic area
addRelationship(makeId('project', 'opensignal/skillgraph'), makeId('topic', 'india'), 'related_to');
addRelationship(makeId('scholarship', 'https://scholarships.gov.in/inspire-she'), makeId('topic', 'machine-learning'), 'related_to');
addRelationship(makeId('job', 'https://remoteok.com/remote-jobs/quanta-fullstack-dev'), makeId('topic', 'india'), 'related_to');

console.log('Seed complete.');
const { stats } = require('./db');
console.log(JSON.stringify(stats(), null, 2));
