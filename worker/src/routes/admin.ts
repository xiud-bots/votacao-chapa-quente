import { Hono } from 'hono';
import type { MiddlewareHandler } from 'hono';
import { storeUploadedAsset } from '../lib/assets';
import { signToken, timingSafeEqual, verifyToken } from '../lib/crypto';
import {
  canModifyRoster,
  getElectionPhase,
  getElectionResults,
  getRosterDeadline,
} from '../lib/election';
import { parsePhoneList } from '../lib/phone';
import type { AppEnv, CandidateRow, ElectionRow } from '../types';

export const adminRoutes = new Hono<{ Bindings: AppEnv }>();

function getSessionSecret(env: AppEnv): string {
  const secret = (env.SESSION_SECRET ?? '').trim();
  if (!secret) {
    throw new Error('SESSION_SECRET não configurado no Worker.');
  }
  return secret;
}

function getAdminKey(env: AppEnv): string {
  const key = (env.ADMIN_ACCESS_KEY ?? '').trim();
  if (!key) {
    throw new Error('ADMIN_ACCESS_KEY não configurado no Worker.');
  }
  return key;
}

const requireAdmin: MiddlewareHandler<{ Bindings: AppEnv }> = async (c, next) => {
  const auth = c.req.header('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) {
    return c.json({ error: 'Token administrativo ausente.' }, 401);
  }
  const token = auth.slice('Bearer '.length).trim();
  const payload = await verifyToken(getSessionSecret(c.env), token, 'admin');
  if (!payload) {
    return c.json({ error: 'Sessão administrativa inválida ou expirada.' }, 401);
  }
  await next();
};

adminRoutes.post('/login', async (c) => {
  const body = await c.req.json<{ accessKey?: string }>().catch(() => ({} as { accessKey?: string }));
  const accessKey = (body.accessKey ?? '').trim();
  if (!accessKey) {
    return c.json({ error: 'Informe a chave de acesso administrativa.' }, 400);
  }

  const expected = getAdminKey(c.env);
  const matches = await timingSafeEqual(accessKey, expected);
  if (!matches) {
    return c.json({ error: 'Chave administrativa inválida.' }, 401);
  }

  const now = Date.now();
  const exp = now + 12 * 60 * 60 * 1000;
  const token = await signToken(getSessionSecret(c.env), {
    typ: 'admin',
    sub: 'admin',
    iat: now,
    exp,
  });

  return c.json({ token, expiresAt: exp });
});

adminRoutes.use('/elections/*', requireAdmin);
adminRoutes.use('/elections', requireAdmin);

adminRoutes.get('/elections', async (c) => {
  const now = Date.now();
  const rows = await c.env.DB.prepare(
    `SELECT
       e.*,
       (SELECT COUNT(*) FROM candidates c WHERE c.election_id = e.id) AS candidate_count,
       (SELECT COUNT(*) FROM eligible_voters v WHERE v.election_id = e.id) AS voter_count,
       (SELECT COUNT(*) FROM voter_receipts r WHERE r.election_id = e.id) AS turnout_count
     FROM elections e
     ORDER BY e.starts_at DESC`,
  ).all<
    ElectionRow & {
      candidate_count: number;
      voter_count: number;
      turnout_count: number;
    }
  >();

  return c.json({
    elections: (rows.results ?? []).map((e) => ({
      id: e.id,
      title: e.title,
      description: e.description,
      startsAt: e.starts_at,
      endsAt: e.ends_at,
      rosterDeadlineAt: getRosterDeadline(e),
      canModifyRoster: canModifyRoster(e, now),
      phase: getElectionPhase(e, now),
      candidateCount: Number(e.candidate_count),
      voterCount: Number(e.voter_count),
      turnoutCount: Number(e.turnout_count),
      createdAt: e.created_at,
    })),
  });
});

adminRoutes.post('/elections', async (c) => {
  const body = await c.req
    .json<{
      title?: string;
      description?: string;
      startsAt?: number | string;
      endsAt?: number | string;
      phones?: string[] | string;
    }>()
    .catch(() => null);

  if (!body) {
    return c.json({ error: 'Corpo JSON inválido.' }, 400);
  }

  const title = (body.title ?? '').trim();
  const description = (body.description ?? '').trim();
  const startsAt = typeof body.startsAt === 'number' ? body.startsAt : Date.parse(String(body.startsAt ?? ''));
  const endsAt = typeof body.endsAt === 'number' ? body.endsAt : Date.parse(String(body.endsAt ?? ''));

  if (title.length < 3 || title.length > 140) {
    return c.json({ error: 'Título da eleição deve ter entre 3 e 140 caracteres.' }, 400);
  }
  if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt)) {
    return c.json({ error: 'Datas de início e encerramento inválidas.' }, 400);
  }
  if (endsAt <= startsAt) {
    return c.json({ error: 'A data/hora de encerramento deve ser posterior à de início.' }, 400);
  }

  const now = Date.now();
  const parsedPhones = body.phones ? parsePhoneList(body.phones) : { valid: [], invalid: [] };
  if (parsedPhones.invalid.length > 0) {
    return c.json(
      {
        error: `Telefones inválidos encontrados: ${parsedPhones.invalid.slice(0, 5).join(', ')}`,
        invalidPhones: parsedPhones.invalid,
      },
      400,
    );
  }

  if (parsedPhones.valid.length > 0 && !canModifyRoster({ starts_at: startsAt }, now)) {
    return c.json(
      {
        error:
          'Prazo encerrado: o cadastro de novos eleitores só é permitido até 5 minutos antes do início da votação.',
      },
      403,
    );
  }

  const electionId = crypto.randomUUID();
  const statements: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `INSERT INTO elections (id, title, description, starts_at, ends_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind(electionId, title, description, startsAt, endsAt, now, now),
  ];

  for (const phone of parsedPhones.valid) {
    statements.push(
      c.env.DB.prepare(
        `INSERT OR IGNORE INTO eligible_voters (election_id, phone_e164, added_at)
         VALUES (?, ?, ?)`,
      ).bind(electionId, phone, now),
    );
  }

  await c.env.DB.batch(statements);

  return c.json(
    {
      election: {
        id: electionId,
        title,
        description,
        startsAt,
        endsAt,
        rosterDeadlineAt: getRosterDeadline({ starts_at: startsAt }),
        canModifyRoster: canModifyRoster({ starts_at: startsAt }, now),
        phase: getElectionPhase({ starts_at: startsAt, ends_at: endsAt }, now),
        addedVoters: parsedPhones.valid.length,
      },
    },
    201,
  );
});

adminRoutes.get('/elections/:id', async (c) => {
  const electionId = c.req.param('id');
  const now = Date.now();

  const election = await c.env.DB.prepare(`SELECT * FROM elections WHERE id = ?`)
    .bind(electionId)
    .first<ElectionRow>();
  if (!election) {
    return c.json({ error: 'Eleição não encontrada.' }, 404);
  }

  const [candidatesRes, votersRes] = await Promise.all([
    c.env.DB.prepare(
      `SELECT * FROM candidates WHERE election_id = ? ORDER BY CAST(number AS INTEGER) ASC, number ASC`,
    )
      .bind(electionId)
      .all<CandidateRow>(),
    c.env.DB.prepare(
      `SELECT ev.phone_e164, ev.added_at,
              CASE WHEN vr.receipt_code IS NOT NULL THEN 1 ELSE 0 END AS has_voted
       FROM eligible_voters ev
       LEFT JOIN voter_receipts vr
         ON vr.election_id = ev.election_id AND vr.phone_e164 = ev.phone_e164
       WHERE ev.election_id = ?
       ORDER BY ev.added_at DESC`,
    )
      .bind(electionId)
      .all<{ phone_e164: string; added_at: number; has_voted: number }>(),
  ]);

  const phase = getElectionPhase(election, now);
  const results = phase === 'closed' ? await getElectionResults(c.env.DB, electionId) : null;

  return c.json({
    election: {
      id: election.id,
      title: election.title,
      description: election.description,
      startsAt: election.starts_at,
      endsAt: election.ends_at,
      rosterDeadlineAt: getRosterDeadline(election),
      canModifyRoster: canModifyRoster(election, now),
      phase,
    },
    candidates: (candidatesRes.results ?? []).map((cand) => ({
      id: cand.id,
      number: cand.number,
      name: cand.name,
      partyOrSlate: cand.party_or_slate,
      bio: cand.bio,
      photoUrl: `/api/assets/${cand.photo_asset_id}`,
      proposalPdfUrl: `/api/assets/${cand.proposal_pdf_asset_id}`,
      createdAt: cand.created_at,
    })),
    voters: (votersRes.results ?? []).map((v) => ({
      phoneE164: v.phone_e164,
      addedAt: v.added_at,
      hasVoted: Boolean(v.has_voted),
    })),
    results,
  });
});

adminRoutes.post('/elections/:id/candidates', async (c) => {
  const electionId = c.req.param('id');
  const now = Date.now();

  const election = await c.env.DB.prepare(`SELECT * FROM elections WHERE id = ?`)
    .bind(electionId)
    .first<ElectionRow>();
  if (!election) {
    return c.json({ error: 'Eleição não encontrada.' }, 404);
  }
  if (!canModifyRoster(election, now)) {
    return c.json(
      {
        error:
          'Prazo encerrado: o cadastro de novos candidatos só é permitido até 5 minutos antes do início da votação.',
      },
      403,
    );
  }

  const form = await c.req.formData().catch(() => null);
  if (!form) {
    return c.json({ error: 'Envie multipart/form-data com os dados do candidato.' }, 400);
  }

  const number = String(form.get('number') ?? '').trim();
  const name = String(form.get('name') ?? '').trim();
  const partyOrSlate = String(form.get('partyOrSlate') ?? '').trim();
  const bio = String(form.get('bio') ?? '').trim();
  const photo = form.get('photo');
  const proposalPdf = form.get('proposalPdf');

  if (!/^\d{1,5}$/.test(number)) {
    return c.json({ error: 'Número do candidato deve conter de 1 a 5 dígitos numéricos.' }, 400);
  }
  if (name.length < 2 || name.length > 100) {
    return c.json({ error: 'Nome do candidato deve ter entre 2 e 100 caracteres.' }, 400);
  }
  if (!(photo instanceof File) || !(proposalPdf instanceof File)) {
    return c.json({ error: 'Foto e PDF de propostas são obrigatórios.' }, 400);
  }

  const existingNum = await c.env.DB.prepare(
    `SELECT id FROM candidates WHERE election_id = ? AND number = ?`,
  )
    .bind(electionId, number)
    .first<{ id: string }>();
  if (existingNum) {
    return c.json({ error: `Já existe um candidato com o número ${number} nesta eleição.` }, 409);
  }

  let photoAssetId: string;
  let pdfAssetId: string;
  try {
    photoAssetId = await storeUploadedAsset(c.env.DB, photo, 'photo');
    pdfAssetId = await storeUploadedAsset(c.env.DB, proposalPdf, 'proposal_pdf');
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Arquivo inválido.' }, 400);
  }

  const candidateId = crypto.randomUUID();
  await c.env.DB.prepare(
    `INSERT INTO candidates
       (id, election_id, number, name, party_or_slate, bio, photo_asset_id, proposal_pdf_asset_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(candidateId, electionId, number, name, partyOrSlate, bio, photoAssetId, pdfAssetId, now)
    .run();

  return c.json(
    {
      candidate: {
        id: candidateId,
        number,
        name,
        partyOrSlate,
        bio,
        photoUrl: `/api/assets/${photoAssetId}`,
        proposalPdfUrl: `/api/assets/${pdfAssetId}`,
        createdAt: now,
      },
    },
    201,
  );
});

adminRoutes.delete('/elections/:id/candidates/:candidateId', async (c) => {
  const electionId = c.req.param('id');
  const candidateId = c.req.param('candidateId');
  const now = Date.now();

  const election = await c.env.DB.prepare(`SELECT * FROM elections WHERE id = ?`)
    .bind(electionId)
    .first<ElectionRow>();
  if (!election) {
    return c.json({ error: 'Eleição não encontrada.' }, 404);
  }
  if (!canModifyRoster(election, now)) {
    return c.json(
      { error: 'Não é possível remover candidatos após o prazo limite de 5 minutos antes do início.' },
      403,
    );
  }

  const result = await c.env.DB.prepare(
    `DELETE FROM candidates WHERE id = ? AND election_id = ?`,
  )
    .bind(candidateId, electionId)
    .run();

  if ((result.meta.changes ?? 0) === 0) {
    return c.json({ error: 'Candidato não encontrado.' }, 404);
  }

  return c.json({ ok: true });
});

adminRoutes.post('/elections/:id/voters', async (c) => {
  const electionId = c.req.param('id');
  const now = Date.now();

  const election = await c.env.DB.prepare(`SELECT * FROM elections WHERE id = ?`)
    .bind(electionId)
    .first<ElectionRow>();
  if (!election) {
    return c.json({ error: 'Eleição não encontrada.' }, 404);
  }
  if (!canModifyRoster(election, now)) {
    return c.json(
      {
        error:
          'Prazo encerrado: o cadastro de novos eleitores só é permitido até 5 minutos antes do início da votação.',
      },
      403,
    );
  }

  const body = await c.req.json<{ phones?: string[] | string }>().catch(() => ({} as { phones?: string[] | string }));
  const parsed = parsePhoneList(body.phones ?? '');

  if (parsed.invalid.length > 0) {
    return c.json(
      {
        error: `Telefones inválidos: ${parsed.invalid.slice(0, 5).join(', ')}`,
        invalidPhones: parsed.invalid,
      },
      400,
    );
  }
  if (parsed.valid.length === 0) {
    return c.json({ error: 'Informe ao menos um número de telefone válido.' }, 400);
  }

  const statements = parsed.valid.map((phone) =>
    c.env.DB.prepare(
      `INSERT OR IGNORE INTO eligible_voters (election_id, phone_e164, added_at)
       VALUES (?, ?, ?)`,
    ).bind(electionId, phone, now),
  );
  await c.env.DB.batch(statements);

  return c.json({
    ok: true,
    processedCount: parsed.valid.length,
  });
});

adminRoutes.delete('/elections/:id/voters', async (c) => {
  const electionId = c.req.param('id');
  const now = Date.now();
  const body = await c.req.json<{ phone?: string }>().catch(() => ({} as { phone?: string }));
  const parsed = parsePhoneList(body.phone ?? '');
  if (parsed.valid.length !== 1) {
    return c.json({ error: 'Informe um telefone válido para remoção.' }, 400);
  }

  const election = await c.env.DB.prepare(`SELECT * FROM elections WHERE id = ?`)
    .bind(electionId)
    .first<ElectionRow>();
  if (!election) {
    return c.json({ error: 'Eleição não encontrada.' }, 404);
  }
  if (!canModifyRoster(election, now)) {
    return c.json(
      { error: 'Não é possível remover eleitores após o prazo limite de 5 minutos antes do início.' },
      403,
    );
  }

  await c.env.DB.prepare(
    `DELETE FROM eligible_voters WHERE election_id = ? AND phone_e164 = ?`,
  )
    .bind(electionId, parsed.valid[0])
    .run();

  return c.json({ ok: true });
});
