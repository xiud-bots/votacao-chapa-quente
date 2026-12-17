import { Hono } from 'hono';
import type { MiddlewareHandler } from 'hono';
import {
  generateOtpCode,
  generateReceiptCode,
  hashOtp,
  signToken,
  timingSafeEqual,
  verifyToken,
} from '../lib/crypto';
import { getElectionPhase, getElectionResults, getRosterDeadline } from '../lib/election';
import { maskPhone, normalizePhone } from '../lib/phone';
import { sendVerificationSms } from '../lib/textbee';
import type { AppEnv, CandidateRow, ElectionRow } from '../types';

export const voterRoutes = new Hono<{
  Bindings: AppEnv;
  Variables: { voterPhone: string };
}>();

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_COOLDOWN_MS = 45 * 1000;
const OTP_MAX_PER_5MIN = 6;
const OTP_MAX_ATTEMPTS = 5;

function getSessionSecret(env: AppEnv): string {
  const secret = (env.SESSION_SECRET ?? '').trim();
  if (!secret) {
    throw new Error('SESSION_SECRET não configurado no Worker.');
  }
  return secret;
}

const requireVoter: MiddlewareHandler<{
  Bindings: AppEnv;
  Variables: { voterPhone: string };
}> = async (c, next) => {
  const auth = c.req.header('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) {
    return c.json({ error: 'Autenticação de eleitor necessária.' }, 401);
  }
  const token = auth.slice('Bearer '.length).trim();
  const payload = await verifyToken(getSessionSecret(c.env), token, 'voter');
  if (!payload) {
    return c.json({ error: 'Sessão expirada ou inválida. Faça verificação via SMS novamente.' }, 401);
  }
  c.set('voterPhone', payload.sub);
  await next();
};

voterRoutes.post('/auth/request-otp', async (c) => {
  const body = await c.req
    .json<{
      phone?: string;
      purpose?: 'voter_login' | 'election_vote';
      electionId?: string;
    }>()
    .catch(() => null);

  if (!body) {
    return c.json({ error: 'Corpo JSON inválido.' }, 400);
  }

  const phoneE164 = normalizePhone(body.phone ?? '');
  if (!phoneE164) {
    return c.json({ error: 'Número de telefone inválido. Use DDD + número (ex: 11999999999).' }, 400);
  }

  const purpose = body.purpose === 'election_vote' ? 'election_vote' : 'voter_login';
  const electionId = body.electionId?.trim() || null;
  const now = Date.now();
  let contextLabel = 'Acesso ao Portal';

  if (purpose === 'election_vote') {
    if (!electionId) {
      return c.json({ error: 'electionId é obrigatório para verificação de voto.' }, 400);
    }
    const election = await c.env.DB.prepare(`SELECT * FROM elections WHERE id = ?`)
      .bind(electionId)
      .first<ElectionRow>();
    if (!election) {
      return c.json({ error: 'Eleição não encontrada.' }, 404);
    }
    if (getElectionPhase(election, now) !== 'open') {
      return c.json({ error: 'A votação não está aberta no momento.' }, 403);
    }
    const eligible = await c.env.DB.prepare(
      `SELECT 1 FROM eligible_voters WHERE election_id = ? AND phone_e164 = ?`,
    )
      .bind(electionId, phoneE164)
      .first();
    if (!eligible) {
      return c.json({ error: 'Este telefone não está apto para votar nesta eleição.' }, 403);
    }
    const alreadyVoted = await c.env.DB.prepare(
      `SELECT 1 FROM voter_receipts WHERE election_id = ? AND phone_e164 = ?`,
    )
      .bind(electionId, phoneE164)
      .first();
    if (alreadyVoted) {
      return c.json({ error: 'Este eleitor já registrou voto nesta eleição.' }, 409);
    }
    contextLabel = election.title.slice(0, 32);
  } else {
    const anyEligible = await c.env.DB.prepare(
      `SELECT 1 FROM eligible_voters WHERE phone_e164 = ? LIMIT 1`,
    )
      .bind(phoneE164)
      .first();
    if (!anyEligible) {
      return c.json(
        { error: 'Telefone não encontrado em nenhuma eleição cadastrada.' },
        403,
      );
    }
  }

  // Rate limiting per phone (5-min global cap + cooldown scoped by purpose/election)
  const [recentStats, scopedLast] = await Promise.all([
    c.env.DB.prepare(
      `SELECT COUNT(*) AS cnt
       FROM otp_challenges
       WHERE phone_e164 = ? AND created_at > ?`,
    )
      .bind(phoneE164, now - 5 * 60 * 1000)
      .first<{ cnt: number }>(),
    c.env.DB.prepare(
      `SELECT MAX(created_at) AS last_at
       FROM otp_challenges
       WHERE phone_e164 = ? AND purpose = ? AND COALESCE(election_id, '') = ?`,
    )
      .bind(phoneE164, purpose, electionId ?? '')
      .first<{ last_at: number | null }>(),
  ]);

  if (scopedLast?.last_at && now - Number(scopedLast.last_at) < OTP_COOLDOWN_MS) {
    const waitSeconds = Math.ceil((OTP_COOLDOWN_MS - (now - Number(scopedLast.last_at))) / 1000);
    return c.json(
      { error: `Aguarde ${waitSeconds}s antes de solicitar um novo código SMS.` },
      429,
    );
  }
  if (Number(recentStats?.cnt ?? 0) >= OTP_MAX_PER_5MIN) {
    return c.json(
      { error: 'Limite de envios de SMS atingido. Tente novamente em alguns minutos.' },
      429,
    );
  }

  const challengeId = crypto.randomUUID();
  const code = generateOtpCode();
  const codeHash = await hashOtp(getSessionSecret(c.env), challengeId, code);
  const expiresAt = now + OTP_TTL_MS;

  await c.env.DB.prepare(
    `INSERT INTO otp_challenges
       (id, phone_e164, purpose, election_id, code_hash, attempts, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
  )
    .bind(challengeId, phoneE164, purpose, electionId, codeHash, expiresAt, now)
    .run();

  try {
    const dispatch = await sendVerificationSms(c.env, phoneE164, code, contextLabel, challengeId);
    return c.json({
      challengeId,
      maskedPhone: maskPhone(phoneE164),
      expiresAt,
      provider: dispatch.provider,
      ...(dispatch.debugCode ? { debugCode: dispatch.debugCode } : {}),
    });
  } catch (err) {
    // Invalidate challenge if SMS delivery failed so cooldown isn't unfairly stuck without record
    await c.env.DB.prepare(`DELETE FROM otp_challenges WHERE id = ?`).bind(challengeId).run();
    return c.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Erro ao enviar SMS de verificação via TextBee.',
      },
      502,
    );
  }
});

voterRoutes.post('/auth/verify-otp', async (c) => {
  const body = await c.req
    .json<{
      challengeId?: string;
      phone?: string;
      code?: string;
    }>()
    .catch(() => null);

  if (!body) {
    return c.json({ error: 'Corpo JSON inválido.' }, 400);
  }

  const challengeId = (body.challengeId ?? '').trim();
  const code = (body.code ?? '').trim();
  const phoneE164 = normalizePhone(body.phone ?? '');

  if (!challengeId || !/^\d{6}$/.test(code) || !phoneE164) {
    return c.json({ error: 'Informe challengeId, telefone e código de 6 dígitos.' }, 400);
  }

  const challenge = await c.env.DB.prepare(
    `SELECT * FROM otp_challenges WHERE id = ? AND phone_e164 = ?`,
  )
    .bind(challengeId, phoneE164)
    .first<{
      id: string;
      phone_e164: string;
      purpose: 'voter_login' | 'election_vote';
      election_id: string | null;
      code_hash: string;
      attempts: number;
      expires_at: number;
      consumed_at: number | null;
    }>();

  if (!challenge) {
    return c.json({ error: 'Desafio de verificação não encontrado.' }, 404);
  }
  if (challenge.consumed_at !== null) {
    return c.json({ error: 'Este código já foi utilizado. Solicite um novo SMS.' }, 400);
  }

  const now = Date.now();
  if (now > challenge.expires_at) {
    return c.json({ error: 'Código expirado. Solicite um novo SMS.' }, 400);
  }
  if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
    return c.json({ error: 'Número máximo de tentativas excedido. Solicite um novo SMS.' }, 429);
  }

  const expectedHash = await hashOtp(getSessionSecret(c.env), challenge.id, code);
  const valid = await timingSafeEqual(expectedHash, challenge.code_hash);
  if (!valid) {
    await c.env.DB.prepare(`UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ?`)
      .bind(challenge.id)
      .run();
    return c.json({ error: 'Código SMS incorreto.' }, 401);
  }

  await c.env.DB.prepare(`UPDATE otp_challenges SET consumed_at = ? WHERE id = ?`)
    .bind(now, challenge.id)
    .run();

  const secret = getSessionSecret(c.env);
  const voterExp = now + 12 * 60 * 60 * 1000;
  const voterToken = await signToken(secret, {
    typ: 'voter',
    sub: phoneE164,
    iat: now,
    exp: voterExp,
  });

  let voteUnlockToken: string | undefined;
  let voteUnlockExpiresAt: number | undefined;
  if (challenge.purpose === 'election_vote' && challenge.election_id) {
    voteUnlockExpiresAt = now + 15 * 60 * 1000;
    voteUnlockToken = await signToken(secret, {
      typ: 'vote_unlock',
      sub: phoneE164,
      electionId: challenge.election_id,
      jti: crypto.randomUUID(),
      iat: now,
      exp: voteUnlockExpiresAt,
    });
  }

  return c.json({
    voterToken,
    voterExpiresAt: voterExp,
    maskedPhone: maskPhone(phoneE164),
    phoneE164,
    purpose: challenge.purpose,
    electionId: challenge.election_id,
    ...(voteUnlockToken ? { voteUnlockToken, voteUnlockExpiresAt } : {}),
  });
});

voterRoutes.get('/voter/me', requireVoter, async (c) => {
  const phoneE164 = c.get('voterPhone');
  const now = Date.now();

  const electionsRes = await c.env.DB.prepare(
    `SELECT e.*, vr.receipt_code, vr.issued_at,
            (SELECT COUNT(*) FROM candidates c WHERE c.election_id = e.id) AS candidate_count
     FROM eligible_voters ev
     JOIN elections e ON e.id = ev.election_id
     LEFT JOIN voter_receipts vr
       ON vr.election_id = ev.election_id AND vr.phone_e164 = ev.phone_e164
     WHERE ev.phone_e164 = ?
     ORDER BY e.starts_at DESC`,
  )
    .bind(phoneE164)
    .all<
      ElectionRow & {
        receipt_code: string | null;
        issued_at: number | null;
        candidate_count: number;
      }
    >();

  const elections = (electionsRes.results ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    rosterDeadlineAt: getRosterDeadline(row),
    phase: getElectionPhase(row, now),
    candidateCount: Number(row.candidate_count),
    hasVoted: Boolean(row.receipt_code),
    receiptCode: row.receipt_code,
    votedAt: row.issued_at,
  }));

  const receipts = elections
    .filter((e) => e.hasVoted && e.receiptCode && e.votedAt)
    .map((e) => ({
      receiptCode: e.receiptCode!,
      electionId: e.id,
      electionTitle: e.title,
      startsAt: e.startsAt,
      endsAt: e.endsAt,
      issuedAt: e.votedAt!,
    }));

  return c.json({
    phoneE164,
    maskedPhone: maskPhone(phoneE164),
    elections,
    receipts,
  });
});

voterRoutes.get('/elections/:id', requireVoter, async (c) => {
  const electionId = c.req.param('id');
  const phoneE164 = c.get('voterPhone');
  const now = Date.now();

  const election = await c.env.DB.prepare(`SELECT * FROM elections WHERE id = ?`)
    .bind(electionId)
    .first<ElectionRow>();
  if (!election) {
    return c.json({ error: 'Eleição não encontrada.' }, 404);
  }

  const eligible = await c.env.DB.prepare(
    `SELECT 1 FROM eligible_voters WHERE election_id = ? AND phone_e164 = ?`,
  )
    .bind(electionId, phoneE164)
    .first();
  if (!eligible) {
    return c.json({ error: 'Você não está cadastrado como eleitor apto nesta eleição.' }, 403);
  }

  const [candidatesRes, receipt] = await Promise.all([
    c.env.DB.prepare(
      `SELECT * FROM candidates WHERE election_id = ? ORDER BY CAST(number AS INTEGER) ASC, number ASC`,
    )
      .bind(electionId)
      .all<CandidateRow>(),
    c.env.DB.prepare(
      `SELECT receipt_code, issued_at FROM voter_receipts WHERE election_id = ? AND phone_e164 = ?`,
    )
      .bind(electionId, phoneE164)
      .first<{ receipt_code: string; issued_at: number }>(),
  ]);

  return c.json({
    election: {
      id: election.id,
      title: election.title,
      description: election.description,
      startsAt: election.starts_at,
      endsAt: election.ends_at,
      rosterDeadlineAt: getRosterDeadline(election),
      phase: getElectionPhase(election, now),
    },
    hasVoted: Boolean(receipt),
    receipt: receipt
      ? {
          receiptCode: receipt.receipt_code,
          issuedAt: receipt.issued_at,
          electionId: election.id,
          electionTitle: election.title,
        }
      : null,
    candidates: (candidatesRes.results ?? []).map((cand) => ({
      id: cand.id,
      number: cand.number,
      name: cand.name,
      partyOrSlate: cand.party_or_slate,
      bio: cand.bio,
      photoUrl: `/api/assets/${cand.photo_asset_id}`,
      proposalPdfUrl: `/api/assets/${cand.proposal_pdf_asset_id}`,
    })),
  });
});

voterRoutes.post('/elections/:id/vote', requireVoter, async (c) => {
  const electionId = c.req.param('id');
  const phoneE164 = c.get('voterPhone');
  const now = Date.now();

  const unlockToken = (c.req.header('X-Vote-Unlock-Token') ?? '').trim();
  if (!unlockToken) {
    return c.json(
      { error: 'Verificação via SMS para esta eleição é obrigatória antes de votar.' },
      403,
    );
  }
  const unlockPayload = await verifyToken(getSessionSecret(c.env), unlockToken, 'vote_unlock');
  if (
    !unlockPayload ||
    unlockPayload.sub !== phoneE164 ||
    unlockPayload.electionId !== electionId
  ) {
    return c.json(
      { error: 'Autorização SMS para esta eleição inválida ou expirada. Valide o código novamente.' },
      403,
    );
  }

  const election = await c.env.DB.prepare(`SELECT * FROM elections WHERE id = ?`)
    .bind(electionId)
    .first<ElectionRow>();
  if (!election) {
    return c.json({ error: 'Eleição não encontrada.' }, 404);
  }

  const phase = getElectionPhase(election, now);
  if (phase === 'upcoming') {
    return c.json({ error: 'Esta eleição ainda não abriu para votação.' }, 403);
  }
  if (phase === 'closed') {
    return c.json({ error: 'O prazo de votação desta eleição já foi encerrado.' }, 403);
  }

  const eligible = await c.env.DB.prepare(
    `SELECT 1 FROM eligible_voters WHERE election_id = ? AND phone_e164 = ?`,
  )
    .bind(electionId, phoneE164)
    .first();
  if (!eligible) {
    return c.json({ error: 'Eleitor não habilitado para esta eleição.' }, 403);
  }

  const existingReceipt = await c.env.DB.prepare(
    `SELECT receipt_code FROM voter_receipts WHERE election_id = ? AND phone_e164 = ?`,
  )
    .bind(electionId, phoneE164)
    .first<{ receipt_code: string }>();
  if (existingReceipt) {
    return c.json({ error: 'Seu voto já foi registrado nesta eleição.' }, 409);
  }

  const body = await c.req
    .json<{
      voteType?: 'candidate' | 'blank' | 'null';
      candidateId?: string;
      candidateNumber?: string;
    }>()
    .catch(() => null);

  if (!body || (body.voteType !== 'candidate' && body.voteType !== 'blank' && body.voteType !== 'null')) {
    return c.json({ error: 'Tipo de voto inválido.' }, 400);
  }

  let storedVoteType: 'candidate' | 'blank' | 'null' = body.voteType;
  let storedCandidateId: string | null = null;

  if (body.voteType === 'candidate') {
    let candidate: { id: string } | null = null;
    if (body.candidateId) {
      candidate = await c.env.DB.prepare(
        `SELECT id FROM candidates WHERE id = ? AND election_id = ?`,
      )
        .bind(body.candidateId, electionId)
        .first<{ id: string }>();
    } else if (body.candidateNumber) {
      candidate = await c.env.DB.prepare(
        `SELECT id FROM candidates WHERE number = ? AND election_id = ?`,
      )
        .bind(body.candidateNumber.trim(), electionId)
        .first<{ id: string }>();
    }

    if (candidate) {
      storedVoteType = 'candidate';
      storedCandidateId = candidate.id;
    } else if (body.candidateNumber) {
      // Na urna eleitoral brasileira, confirmar um número inexistente registra voto NULO.
      storedVoteType = 'null';
      storedCandidateId = null;
    } else {
      return c.json({ error: 'Candidato informado não pertence a esta eleição.' }, 400);
    }
  }

  const receiptCode = generateReceiptCode();
  const ballotId = crypto.randomUUID();

  try {
    // Transação atômica no D1:
    // 1) voter_receipts garante no máximo 1 voto por (election_id, phone_e164) sem guardar o candidato.
    // 2) ballots grava apenas (ballot_id UUID aleatório, election_id, vote_type, candidate_id) em tabela WITHOUT ROWID.
    await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO voter_receipts (election_id, phone_e164, receipt_code, issued_at)
         VALUES (?, ?, ?, ?)`,
      ).bind(electionId, phoneE164, receiptCode, now),
      c.env.DB.prepare(
        `INSERT INTO ballots (ballot_id, election_id, vote_type, candidate_id)
         VALUES (?, ?, ?, ?)`,
      ).bind(ballotId, electionId, storedVoteType, storedCandidateId),
    ]);
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message.includes('UNIQUE') || message.includes('CONSTRAINT')) {
      return c.json({ error: 'Seu voto já foi registrado nesta eleição.' }, 409);
    }
    throw err;
  }

  // Log estritamente sem telefone, sem recibo e sem candidato
  console.log(JSON.stringify({ event: 'ballot_cast', electionId }));

  return c.json(
    {
      receipt: {
        receiptCode,
        electionId,
        electionTitle: election.title,
        issuedAt: now,
      },
    },
    201,
  );
});

voterRoutes.get('/elections/:id/results', async (c) => {
  const electionId = c.req.param('id');
  const now = Date.now();
  const auth = c.req.header('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) {
    return c.json({ error: 'Autenticação necessária para consultar os resultados.' }, 401);
  }
  const token = auth.slice('Bearer '.length).trim();
  const secret = getSessionSecret(c.env);

  const adminPayload = await verifyToken(secret, token, 'admin');
  const voterPayload = adminPayload ? null : await verifyToken(secret, token, 'voter');
  if (!adminPayload && !voterPayload) {
    return c.json({ error: 'Sessão inválida ou expirada.' }, 401);
  }

  const election = await c.env.DB.prepare(`SELECT * FROM elections WHERE id = ?`)
    .bind(electionId)
    .first<ElectionRow>();
  if (!election) {
    return c.json({ error: 'Eleição não encontrada.' }, 404);
  }

  if (voterPayload) {
    const eligible = await c.env.DB.prepare(
      `SELECT 1 FROM eligible_voters WHERE election_id = ? AND phone_e164 = ?`,
    )
      .bind(electionId, voterPayload.sub)
      .first();
    if (!eligible) {
      return c.json({ error: 'Você não possui acesso aos resultados desta eleição.' }, 403);
    }
  }

  if (getElectionPhase(election, now) !== 'closed') {
    return c.json(
      { error: 'Os resultados só podem ser exibidos após o encerramento oficial da votação.' },
      403,
    );
  }

  const results = await getElectionResults(c.env.DB, electionId);
  return c.json({
    election: {
      id: election.id,
      title: election.title,
      description: election.description,
      startsAt: election.starts_at,
      endsAt: election.ends_at,
      phase: 'closed',
    },
    results,
  });
});

voterRoutes.get('/receipts/verify/:code', async (c) => {
  const code = c.req.param('code').trim().toUpperCase();
  const row = await c.env.DB.prepare(
    `SELECT vr.receipt_code, vr.issued_at, e.id AS election_id, e.title AS election_title,
            e.starts_at, e.ends_at
     FROM voter_receipts vr
     JOIN elections e ON e.id = vr.election_id
     WHERE vr.receipt_code = ?`,
  )
    .bind(code)
    .first<{
      receipt_code: string;
      issued_at: number;
      election_id: string;
      election_title: string;
      starts_at: number;
      ends_at: number;
    }>();

  if (!row) {
    return c.json({ valid: false, error: 'Comprovante de quitação não encontrado.' }, 404);
  }

  return c.json({
    valid: true,
    receipt: {
      receiptCode: row.receipt_code,
      issuedAt: row.issued_at,
      electionId: row.election_id,
      electionTitle: row.election_title,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
    },
  });
});
