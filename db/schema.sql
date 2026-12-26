-- AURA Production PostgreSQL 16 + pgvector Schema (Vol. 2 Table 5 & Vol. 3 §5.2)

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  tier TEXT NOT NULL DEFAULT 'free',
  locale TEXT NOT NULL DEFAULT 'en',
  persona_tone TEXT NOT NULL DEFAULT 'friendly',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  tool_calls JSONB,
  citations JSONB,
  latency_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS memories (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL DEFAULT 'default',
  category TEXT NOT NULL,
  content TEXT NOT NULL,
  confidence REAL NOT NULL,
  provenance TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS kb_documents (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  chunk_count INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS kb_chunks (
  id UUID PRIMARY KEY,
  doc_id UUID NOT NULL REFERENCES kb_documents(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  chunk_text TEXT NOT NULL,
  embedding vector(1536),
  tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', chunk_text)) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kb_chunks_tsv ON kb_chunks USING GIN (tsv);

CREATE TABLE IF NOT EXISTS tool_calls (
  id UUID PRIMARY KEY,
  session_id TEXT NOT NULL,
  message_id UUID,
  tool TEXT NOT NULL,
  args JSONB NOT NULL,
  result JSONB NOT NULL,
  tier SMALLINT NOT NULL,
  duration_ms INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_jobs (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  input TEXT NOT NULL,
  status TEXT NOT NULL,
  stages JSONB NOT NULL,
  report_md TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  home_id TEXT NOT NULL DEFAULT 'default',
  name TEXT NOT NULL,
  room TEXT NOT NULL,
  capability TEXT NOT NULL,
  state JSONB NOT NULL,
  last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS voice_profiles (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  tone TEXT NOT NULL DEFAULT 'friendly',
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  consent_declared BOOLEAN NOT NULL DEFAULT FALSE,
  consent_text TEXT NOT NULL,
  envelope JSONB NOT NULL,
  duration_ms INTEGER NOT NULL,
  cv REAL NOT NULL,
  cloning_engine TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS roe_scopes (
  id UUID PRIMARY KEY,
  targets JSONB NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  window_end TIMESTAMPTZ NOT NULL,
  authorization_ref TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS live_tasks (
  id UUID PRIMARY KEY,
  title TEXT NOT NULL,
  kind TEXT NOT NULL,
  schedule TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}',
  next_run_at TIMESTAMPTZ NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  kind TEXT NOT NULL,
  source_id TEXT,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS digitalised_docs (
  id UUID PRIMARY KEY,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  magic_signature TEXT NOT NULL,
  entropy REAL NOT NULL,
  histogram JSONB NOT NULL,
  dimensions JSONB,
  page_count INTEGER,
  extracted_text TEXT NOT NULL,
  entities JSONB NOT NULL,
  badge TEXT NOT NULL,
  engine TEXT NOT NULL,
  indexed_kb_doc_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS action_receipts (
  id UUID PRIMARY KEY,
  user_id TEXT NOT NULL,
  tool TEXT NOT NULL,
  tier SMALLINT NOT NULL,
  args_summary TEXT NOT NULL,
  status TEXT NOT NULL,
  reversible_until TIMESTAMPTZ,
  undo_payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
