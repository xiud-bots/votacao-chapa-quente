export type ElectionPhase = 'upcoming' | 'open' | 'closed';

export interface Candidate {
  id: string;
  number: string;
  name: string;
  partyOrSlate: string;
  bio: string;
  photoUrl: string;
  proposalPdfUrl: string;
  createdAt?: number;
}

export interface ElectionSummary {
  id: string;
  title: string;
  description: string;
  startsAt: number;
  endsAt: number;
  rosterDeadlineAt: number;
  phase: ElectionPhase;
  candidateCount: number;
  hasVoted?: boolean;
  receiptCode?: string | null;
  votedAt?: number | null;
  canModifyRoster?: boolean;
  voterCount?: number;
  turnoutCount?: number;
}

export interface ReceiptItem {
  receiptCode: string;
  electionId: string;
  electionTitle: string;
  startsAt?: number;
  endsAt?: number;
  issuedAt: number;
}

export interface ElectionResults {
  candidates: Array<{
    id: string;
    number: string;
    name: string;
    partyOrSlate: string;
    photoUrl: string;
    proposalPdfUrl: string;
    votes: number;
  }>;
  blankVotes: number;
  nullVotes: number;
  totalVotes: number;
  eligibleCount: number;
  turnoutPercent: number;
}

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8787'
).replace(/\/+$/, '');

export function resolveAssetUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return '';
  if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) {
    return pathOrUrl;
  }
  return `${API_BASE_URL}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string } = {},
): Promise<T> {
  const { token, headers, ...rest } = options;
  const mergedHeaders = new Headers(headers);
  if (token) {
    mergedHeaders.set('Authorization', `Bearer ${token}`);
  }
  if (!(rest.body instanceof FormData) && rest.body && !mergedHeaders.has('Content-Type')) {
    mergedHeaders.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: mergedHeaders,
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new ApiError(data.error || `Erro HTTP ${res.status}`, res.status);
  }
  return data;
}

const VOTER_TOKEN_KEY = 'chapa_quente_voter_token';
const VOTER_PHONE_KEY = 'chapa_quente_voter_phone';
const ADMIN_TOKEN_KEY = 'chapa_quente_admin_token';

export const storage = {
  getVoterToken(): string | null {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(VOTER_TOKEN_KEY);
  },
  getVoterPhone(): string | null {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(VOTER_PHONE_KEY);
  },
  setVoterSession(token: string, phone: string) {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(VOTER_TOKEN_KEY, token);
    window.localStorage.setItem(VOTER_PHONE_KEY, phone);
  },
  clearVoterSession() {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(VOTER_TOKEN_KEY);
    window.localStorage.removeItem(VOTER_PHONE_KEY);
  },
  getAdminToken(): string | null {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(ADMIN_TOKEN_KEY);
  },
  setAdminToken(token: string) {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(ADMIN_TOKEN_KEY, token);
  },
  clearAdminToken() {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(ADMIN_TOKEN_KEY);
  },
};

export function formatDateTime(ts: number): string {
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(ts));
}
