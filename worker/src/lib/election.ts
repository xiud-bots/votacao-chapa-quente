import type { ElectionPhase, ElectionRow } from '../types';

export const ROSTER_LOCK_WINDOW_MS = 5 * 60 * 1000;

export function getElectionPhase(election: Pick<ElectionRow, 'starts_at' | 'ends_at'>, now = Date.now()): ElectionPhase {
  if (now < election.starts_at) return 'upcoming';
  if (now <= election.ends_at) return 'open';
  return 'closed';
}

export function getRosterDeadline(election: Pick<ElectionRow, 'starts_at'>): number {
  return election.starts_at - ROSTER_LOCK_WINDOW_MS;
}

export function canModifyRoster(election: Pick<ElectionRow, 'starts_at'>, now = Date.now()): boolean {
  return now <= getRosterDeadline(election);
}

export async function getElectionResults(db: D1Database, electionId: string) {
  const candidatesRes = await db
    .prepare(
      `SELECT c.id, c.number, c.name, c.party_or_slate, c.photo_asset_id, c.proposal_pdf_asset_id,
              COUNT(b.ballot_id) AS votes
       FROM candidates c
       LEFT JOIN ballots b
         ON b.election_id = c.election_id
        AND b.vote_type = 'candidate'
        AND b.candidate_id = c.id
       WHERE c.election_id = ?
       GROUP BY c.id
       ORDER BY votes DESC, c.number ASC`,
    )
    .bind(electionId)
    .all<{
      id: string;
      number: string;
      name: string;
      party_or_slate: string;
      photo_asset_id: string;
      proposal_pdf_asset_id: string;
      votes: number;
    }>();

  const summaryRow = await db
    .prepare(
      `SELECT
         SUM(CASE WHEN vote_type = 'blank' THEN 1 ELSE 0 END) AS blank_votes,
         SUM(CASE WHEN vote_type = 'null' THEN 1 ELSE 0 END) AS null_votes,
         COUNT(*) AS total_votes
       FROM ballots
       WHERE election_id = ?`,
    )
    .bind(electionId)
    .first<{ blank_votes: number | null; null_votes: number | null; total_votes: number }>();

  const eligibleRow = await db
    .prepare(`SELECT COUNT(*) AS eligible_count FROM eligible_voters WHERE election_id = ?`)
    .bind(electionId)
    .first<{ eligible_count: number }>();

  const totalVotes = Number(summaryRow?.total_votes ?? 0);
  const blankVotes = Number(summaryRow?.blank_votes ?? 0);
  const nullVotes = Number(summaryRow?.null_votes ?? 0);
  const eligibleCount = Number(eligibleRow?.eligible_count ?? 0);

  return {
    candidates: (candidatesRes.results ?? []).map((row) => ({
      id: row.id,
      number: row.number,
      name: row.name,
      partyOrSlate: row.party_or_slate,
      photoUrl: `/api/assets/${row.photo_asset_id}`,
      proposalPdfUrl: `/api/assets/${row.proposal_pdf_asset_id}`,
      votes: Number(row.votes),
    })),
    blankVotes,
    nullVotes,
    totalVotes,
    eligibleCount,
    turnoutPercent: eligibleCount > 0 ? Math.round((totalVotes / eligibleCount) * 1000) / 10 : 0,
  };
}
