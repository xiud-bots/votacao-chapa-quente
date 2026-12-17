'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  FileCheck2,
  FileText,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { PdfModal } from '@/components/PdfModal';
import { PhaseBadge } from '@/components/PhaseBadge';
import { SmsOtpBox } from '@/components/SmsOtpBox';
import { UrnaEletronica } from '@/components/UrnaEletronica';
import {
  apiFetch,
  formatDateTime,
  resolveAssetUrl,
  storage,
  type Candidate,
  type ElectionPhase,
  type ElectionResults,
  type ReceiptItem,
} from '@/lib/api';

interface ElectionDetailResponse {
  election: {
    id: string;
    title: string;
    description: string;
    startsAt: number;
    endsAt: number;
    rosterDeadlineAt: number;
    phase: ElectionPhase;
  };
  hasVoted: boolean;
  receipt: ReceiptItem | null;
  candidates: Candidate[];
}

export default function ElectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: electionId } = use(params);

  const [voterToken, setVoterToken] = useState<string | null>(null);
  const [voterPhone, setVoterPhone] = useState<string | null>(null);
  const [voteUnlockToken, setVoteUnlockToken] = useState<string | null>(null);
  const [detail, setDetail] = useState<ElectionDetailResponse | null>(null);
  const [results, setResults] = useState<ElectionResults | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pdfCandidate, setPdfCandidate] = useState<Candidate | null>(null);

  const loadElection = useCallback(
    async (token: string) => {
      setLoading(true);
      setError(null);
      try {
        const data = await apiFetch<ElectionDetailResponse>(`/api/elections/${electionId}`, {
          token,
        });
        setDetail(data);
        if (data.election.phase === 'closed') {
          const resData = await apiFetch<{ results: ElectionResults }>(
            `/api/elections/${electionId}/results`,
            { token },
          );
          setResults(resData.results);
        } else {
          setResults(null);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao carregar eleição.');
      } finally {
        setLoading(false);
      }
    },
    [electionId],
  );

  useEffect(() => {
    const token = storage.getVoterToken();
    const phone = storage.getVoterPhone();
    if (token) {
      setVoterToken(token);
      setVoterPhone(phone);
      loadElection(token);
    }
  }, [loadElection]);

  return (
    <div className="min-h-screen bg-[#f4f6f9]">
      <Navbar
        voterPhone={voterPhone}
        onVoterLogout={() => {
          setVoterToken(null);
          setVoterPhone(null);
          setVoteUnlockToken(null);
          setDetail(null);
        }}
      />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar ao portal de eleições
        </Link>

        {!voterToken ? (
          <div className="mx-auto max-w-lg">
            <SmsOtpBox
              purpose="voter_login"
              title="Verifique seu telefone para acessar a eleição"
              subtitle="Somente eleitores cadastrados podem visualizar as candidaturas ou votar."
              onVerified={(res) => {
                setVoterToken(res.voterToken);
                setVoterPhone(res.phoneE164);
                loadElection(res.voterToken);
              }}
            />
          </div>
        ) : loading && !detail ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            Carregando dados da eleição...
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm font-medium text-red-700">
            {error}
          </div>
        ) : detail ? (
          <>
            {/* Cabeçalho da eleição */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="mb-2 flex items-center gap-2">
                    <PhaseBadge phase={detail.election.phase} />
                    {detail.hasVoted ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Quitação emitida
                      </span>
                    ) : null}
                  </div>
                  <h1 className="text-2xl font-extrabold text-slate-900">
                    {detail.election.title}
                  </h1>
                  {detail.election.description ? (
                    <p className="mt-1 text-sm text-slate-600">{detail.election.description}</p>
                  ) : null}
                </div>

                <div className="rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-600">
                  <p className="flex items-center gap-1.5">
                    <CalendarClock className="h-3.5 w-3.5 text-slate-500" />
                    Abertura:{' '}
                    <strong className="text-slate-900">
                      {formatDateTime(detail.election.startsAt)}
                    </strong>
                  </p>
                  <p className="mt-1 flex items-center gap-1.5">
                    <CalendarClock className="h-3.5 w-3.5 text-slate-500" />
                    Encerramento:{' '}
                    <strong className="text-slate-900">
                      {formatDateTime(detail.election.endsAt)}
                    </strong>
                  </p>
                </div>
              </div>
            </section>

            {/* Pré-visualização antes do início */}
            {detail.election.phase === 'upcoming' ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
                <strong>Votação ainda não iniciada.</strong> Você já pode conhecer os candidatos e
                abrir os PDFs de propostas abaixo. A urna abrirá em{' '}
                <strong>{formatDateTime(detail.election.startsAt)}</strong>. Resultados só ficam
                disponíveis após o encerramento.
              </div>
            ) : null}

            {/* Fluxo de Votação Aberta */}
            {detail.election.phase === 'open' && !detail.hasVoted ? (
              !voteUnlockToken ? (
                <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
                  <SmsOtpBox
                    purpose="election_vote"
                    electionId={electionId}
                    initialPhone={voterPhone || ''}
                    title="Verificação SMS obrigatória para votar nesta eleição"
                    subtitle="Para liberar a urna desta votação, confirme seu número via código SMS enviado pelo TextBee."
                    onVerified={(res) => {
                      setVoterToken(res.voterToken);
                      setVoterPhone(res.phoneE164);
                      if (res.voteUnlockToken) {
                        setVoteUnlockToken(res.voteUnlockToken);
                      }
                    }}
                  />
                  <div className="flex flex-col justify-center rounded-2xl border border-slate-200 bg-white p-6">
                    <ShieldCheck className="mb-3 h-8 w-8 text-emerald-700" />
                    <h3 className="text-base font-bold text-slate-900">
                      Por que validamos por SMS a cada eleição?
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">
                      Cada eleição exige uma autorização temporária gerada após verificação via SMS
                      no seu telefone cadastrado. Após o voto, o recibo de quitação é separado da
                      cédula anônima para garantir sigilo absoluto.
                    </p>
                  </div>
                </div>
              ) : (
                <UrnaEletronica
                  electionId={detail.election.id}
                  electionTitle={detail.election.title}
                  candidates={detail.candidates}
                  voterToken={voterToken}
                  voteUnlockToken={voteUnlockToken}
                  onOpenPdf={(cand) => setPdfCandidate(cand)}
                  onVoted={(receipt) => {
                    setDetail((prev) =>
                      prev ? { ...prev, hasVoted: true, receipt } : prev,
                    );
                  }}
                />
              )
            ) : null}

            {/* Comprovante quando já votou */}
            {detail.hasVoted && detail.receipt ? (
              <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <FileCheck2 className="mt-0.5 h-7 w-7 text-emerald-700" />
                    <div>
                      <h2 className="text-lg font-bold text-emerald-950">
                        Você já votou nesta eleição
                      </h2>
                      <p className="text-sm text-emerald-800">
                        Comprovante de Quitação Eleitoral:{' '}
                        <strong className="font-mono-urna">{detail.receipt.receiptCode}</strong> •
                        Emitido em {formatDateTime(detail.receipt.issuedAt)}
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/perfil"
                    className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                  >
                    Abrir Perfil / Quitação
                  </Link>
                </div>
              </section>
            ) : null}

            {/* Resultados somente após o encerramento */}
            {detail.election.phase === 'closed' && results ? (
              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                      <BarChart3 className="h-5 w-5 text-emerald-700" />
                      Resultado Oficial da Apuração
                    </h2>
                    <p className="text-xs text-slate-500">
                      Total de votos computados: <strong>{results.totalVotes}</strong> de{' '}
                      <strong>{results.eligibleCount}</strong> eleitores aptos (
                      {results.turnoutPercent}% de comparecimento)
                    </p>
                  </div>
                </div>

                <div className="space-y-3">
                  {results.candidates.map((c, idx) => {
                    const pct =
                      results.totalVotes > 0
                        ? Math.round((c.votes / results.totalVotes) * 1000) / 10
                        : 0;
                    return (
                      <div
                        key={c.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                      >
                        <div className="flex items-center justify-between gap-4">
                          <div className="flex items-center gap-3">
                            <span className="font-mono-urna flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white">
                              {idx + 1}º
                            </span>
                            <img
                              src={resolveAssetUrl(c.photoUrl)}
                              alt={c.name}
                              className="h-12 w-10 rounded-lg object-cover"
                            />
                            <div>
                              <p className="text-sm font-bold text-slate-900">
                                {c.name}{' '}
                                <span className="font-mono-urna text-emerald-700">
                                  ({c.number})
                                </span>
                              </p>
                              {c.partyOrSlate ? (
                                <p className="text-xs text-slate-500">{c.partyOrSlate}</p>
                              ) : null}
                            </div>
                          </div>
                          <div className="text-right">
                            <p className="text-base font-extrabold text-slate-900">
                              {c.votes} voto(s)
                            </p>
                            <p className="text-xs font-semibold text-emerald-700">{pct}%</p>
                          </div>
                        </div>
                        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200">
                          <div
                            className="h-full rounded-full bg-emerald-600"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}

                  <div className="grid gap-3 pt-2 sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-sm">
                      <span className="text-slate-600">Votos em Branco:</span>{' '}
                      <strong className="text-slate-900">{results.blankVotes}</strong>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-sm">
                      <span className="text-slate-600">Votos Nulos:</span>{' '}
                      <strong className="text-slate-900">{results.nullVotes}</strong>
                    </div>
                  </div>
                </div>
              </section>
            ) : detail.election.phase !== 'closed' ? (
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
                <Lock className="h-4 w-4 text-slate-400" />
                Os resultados da apuração permanecem bloqueados até o encerramento da votação em{' '}
                <strong>{formatDateTime(detail.election.endsAt)}</strong>.
              </div>
            ) : null}

            {/* Lista de Candidatos & PDFs */}
            <section className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Candidatos &amp; Propostas ({detail.candidates.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Clique em &ldquo;Mais informações&rdquo; para abrir o PDF completo com propostas e
                  material de campanha do candidato.
                </p>
              </div>

              {detail.candidates.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
                  Nenhum candidato cadastrado nesta eleição ainda.
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {detail.candidates.map((cand) => (
                    <article
                      key={cand.id}
                      className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
                    >
                      <div className="flex gap-4 p-4">
                        <img
                          src={resolveAssetUrl(cand.photoUrl)}
                          alt={cand.name}
                          className="h-28 w-22 shrink-0 rounded-xl border border-slate-200 object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <span className="font-mono-urna inline-block rounded-lg bg-slate-900 px-2.5 py-0.5 text-sm font-bold text-white">
                            Nº {cand.number}
                          </span>
                          <h3 className="mt-2 truncate text-base font-bold text-slate-900">
                            {cand.name}
                          </h3>
                          {cand.partyOrSlate ? (
                            <p className="truncate text-xs font-semibold text-emerald-700">
                              {cand.partyOrSlate}
                            </p>
                          ) : null}
                          {cand.bio ? (
                            <p className="mt-1.5 line-clamp-3 text-xs text-slate-600">
                              {cand.bio}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      <div className="border-t border-slate-100 bg-slate-50 px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setPdfCandidate(cand)}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-700/30 bg-white px-3 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-50"
                        >
                          <FileText className="h-4 w-4" />
                          Mais informações (PDF)
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : null}
      </main>

      <PdfModal
        open={Boolean(pdfCandidate)}
        candidateName={pdfCandidate?.name ?? ''}
        candidateNumber={pdfCandidate?.number ?? ''}
        pdfPath={pdfCandidate?.proposalPdfUrl ?? ''}
        onClose={() => setPdfCandidate(null)}
      />
    </div>
  );
}
