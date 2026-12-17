-- Schema principal do Sistema de Votação Chapa Quente (Cloudflare D1)

CREATE TABLE IF NOT EXISTS elections (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (ends_at > starts_at)
);

CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('photo', 'proposal_pdf')),
  mime_type TEXT NOT NULL,
  filename TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS asset_chunks (
  asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  data_base64 TEXT NOT NULL,
  PRIMARY KEY (asset_id, chunk_index)
);

CREATE TABLE IF NOT EXISTS candidates (
  id TEXT PRIMARY KEY,
  election_id TEXT NOT NULL REFERENCES elections(id) ON DELETE CASCADE,
  number TEXT NOT NULL,
  name TEXT NOT NULL,
  party_or_slate TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  photo_asset_id TEXT NOT NULL REFERENCES assets(id),
  proposal_pdf_asset_id TEXT NOT NULL REFERENCES assets(id),
  created_at INTEGER NOT NULL,
  UNIQUE (election_id, number)
);

CREATE INDEX IF NOT EXISTS idx_candidates_election ON candidates(election_id, number);

CREATE TABLE IF NOT EXISTS eligible_voters (
  election_id TEXT NOT NULL REFERENCES elections(id) ON DELETE CASCADE,
  phone_e164 TEXT NOT NULL,
  added_at INTEGER NOT NULL,
  PRIMARY KEY (election_id, phone_e164)
);

CREATE INDEX IF NOT EXISTS idx_eligible_voters_phone ON eligible_voters(phone_e164);

CREATE TABLE IF NOT EXISTS otp_challenges (
  id TEXT PRIMARY KEY,
  phone_e164 TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('voter_login', 'election_vote')),
  election_id TEXT,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_otp_phone_created ON otp_challenges(phone_e164, created_at);

-- Comprovantes de quitação eleitoral: registra APENAS que o eleitor participou,
-- sem qualquer referência à escolha do voto.
CREATE TABLE IF NOT EXISTS voter_receipts (
  election_id TEXT NOT NULL,
  phone_e164 TEXT NOT NULL,
  receipt_code TEXT NOT NULL UNIQUE,
  issued_at INTEGER NOT NULL,
  PRIMARY KEY (election_id, phone_e164),
  FOREIGN KEY (election_id, phone_e164) REFERENCES eligible_voters(election_id, phone_e164) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_receipts_phone ON voter_receipts(phone_e164, issued_at DESC);

-- Cédulas 100% anonimizadas:
-- - WITHOUT ROWID + PK UUID aleatório impede inferência por ordem de inserção;
-- - Nenhuma coluna de telefone, recibo ou timestamp.
CREATE TABLE IF NOT EXISTS ballots (
  ballot_id TEXT PRIMARY KEY,
  election_id TEXT NOT NULL REFERENCES elections(id) ON DELETE CASCADE,
  vote_type TEXT NOT NULL CHECK (vote_type IN ('candidate', 'blank', 'null')),
  candidate_id TEXT REFERENCES candidates(id)
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_ballots_election ON ballots(election_id, vote_type, candidate_id);
