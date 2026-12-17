'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  FileCheck2,
  Lock,
  SearchCheck,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { PhaseBadge } from '@/components/PhaseBadge';
import { SmsOtpBox } from '@/components/SmsOtpBox';
import {
  apiFetch,
  formatDateTime,
  storage,
  type ElectionSummary,
  type ReceiptItem,
} from '@/lib/api';

export default function HomePage() {
  const [voterToken, setVoterToken] = useState<string | null>(null);
  const [voterPhone, setVoterPhone] = useState<string | null>(null);
  const [maskedPhone, setMaskedPhone] = useState<string | null>(null);
  const [elections, setElections] = useState<ElectionSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Verificação pública de comprovante
  const [receiptLookupCode, setReceiptLookupCode] = useState('');
  const [receiptLookupResult, setReceiptLookupResult] = useState<{
    valid: boolean;
    receipt?: ReceiptItem;
    error?: string;
  } | null>(null);
  const [checkingReceipt, setCheckingReceipt] = useState(false);

  const loadVoterData = useCallback(async (token: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{
        phoneE164: string;
        maskedPhone: string;
        elections: ElectionSummary[];
      }>('/api/voter/me', { token });
      setVoterPhone(data.phoneE164);
      setMaskedPhone(data.maskedPhone);
      setElections(data.elections);
    } catch (err) {
      storage.clearVoterSession();
      setVoterToken(null);
      setVoterPhone(null);
      setError(err instanceof Error ? err.message : 'Sessão expirada.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const saved = storage.getVoterToken();
    const savedPhone = storage.getVoterPhone();
    if (saved) {
      setVoterToken(saved);
      setVoterPhone(savedPhone);
      loadVoterData(saved);
    }
  }, [loadVoterData]);

  const handleCheckReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiptLookupCode.trim()) return;
    setCheckingReceipt(true);
    setReceiptLookupResult(null);
    try {
      const res = await apiFetch<{ valid: boolean; receipt: ReceiptItem }>(
        `/api/receipts/verify/${encodeURIComponent(receiptLookupCode.trim())}`,
      );
      setReceiptLookupResult({ valid: true, receipt: res.receipt });
    } catch (err) {
      setReceiptLookupResult({
        valid: false,
        error: err instanceof Error ? err.message : 'Comprovante não localizado.',
      });
    } finally {
      setCheckingReceipt(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f6f9]">
      <Navbar
        voterPhone={maskedPhone || voterPhone}
        onVoterLogout={() => {
          setVoterToken(null);
          setVoterPhone(null);
          setMaskedPhone(null);
          setElections([]);
        }}
      />

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
        <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-900 p-7 text-white shadow-lg sm:p-10">
          <div className="max-w-3xl space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold tracking-wide text-emerald-200">
              <Lock className="h-3.5 w-3.5" />
              Voto 100% Anonimizado • Verificação via SMS TextBee
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-4xl">
              Portal Eleitoral — Votação Chapa Quente
            </h1>
            <p className="text-sm leading-relaxed text-slate-200 sm:text-base">
              Entre com seu número de telefone cadastrado para conhecer os candidatos e propostas
              em PDF, votar na urna eletrônica com verificação SMS e consultar seus comprovantes de
              quitação eleitoral.
            </p>
          </div>
        </section>

        {error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-3.5 text-sm font-medium text-red-700">
            {error}
          </div>
        ) : null}

        {!voterToken ? (
          <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
            <SmsOtpBox
              purpose="voter_login"
              title="Acesso do Eleitor"
              subtitle="Identifique-se com o telefone cadastrado pelo administrador para visualizar suas votações e comprovantes."
              onVerified={(res) => {
                setVoterToken(res.voterToken);
                setVoterPhone(res.phoneE164);
                setMaskedPhone(res.maskedPhone);
                loadVoterData(res.voterToken);
              }}
            />

            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-bold text-slate-900">Como funciona o sigilo do voto</h2>
              <ul className="space-y-3 text-sm text-slate-600">
                <li className="flex gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>
                    <strong>Cadastro prévio:</strong> após o cadastro da eleição, você já pode
                    visualizar candidatos e baixar o PDF de propostas.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>
                    <strong>Dupla validação SMS:</strong> para registrar seu voto em cada eleição
                    aberta, um código SMS é enviado pelo gateway TextBee.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>
                    <strong>Anonimização total:</strong> a tabela de cédulas armazena apenas um ID
                    aleatório sem telefone, recibo ou horário — tornando impossível vincular eleitor
                    e voto.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>
                    <strong>Quitação eleitoral:</strong> você recebe um código único de comprovante
                    de comparecimento no seu perfil.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        ) : (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-slate-900">Suas Eleições Habilitadas</h2>
                <p className="text-sm text-slate-600">
                  Eleitor verificado: <span className="font-mono font-semibold">{maskedPhone}</span>
                </p>
              </div>
              <Link
                href="/perfil"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <FileCheck2 className="h-4 w-4 text-emerald-700" />
                Ver Comprovantes de Quitação
              </Link>
            </div>

            {loading ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                Carregando eleições...
              </div>
            ) : elections.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
                <ShieldAlert className="mx-auto mb-2 h-8 w-8 text-slate-400" />
                <p className="text-sm font-semibold text-slate-700">
                  Nenhuma eleição vinculada ao seu telefone no momento.
                </p>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {elections.map((election) => (
                  <div
                    key={election.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-emerald-300"
                  >
                    <div>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <PhaseBadge phase={election.phase} />
                        {election.hasVoted ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Voto registrado
                          </span>
                        ) : null}
                      </div>

                      <h3 className="text-lg font-bold text-slate-900">{election.title}</h3>
                      {election.description ? (
                        <p className="mt-1 line-clamp-2 text-sm text-slate-600">
                          {election.description}
                        </p>
                      ) : null}

                      <div className="mt-4 space-y-1.5 text-xs text-slate-500">
                        <p className="flex items-center gap-1.5">
                          <CalendarClock className="h-3.5 w-3.5" />
                          Início: <strong className="text-slate-700">{formatDateTime(election.startsAt)}</strong>
                        </p>
                        <p className="flex items-center gap-1.5">
                          <CalendarClock className="h-3.5 w-3.5" />
                          Fim: <strong className="text-slate-700">{formatDateTime(election.endsAt)}</strong>
                        </p>
                        <p className="flex items-center gap-1.5">
                          <Users className="h-3.5 w-3.5" />
                          {election.candidateCount} candidato(s) cadastrado(s)
                        </p>
                      </div>
                    </div>

                    <div className="mt-5 border-t border-slate-100 pt-4">
                      <Link
                        href={`/eleicao/${election.id}`}
                        className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                          election.phase === 'open' && !election.hasVoted
                            ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                            : 'bg-slate-900 text-white hover:bg-slate-800'
                        }`}
                      >
                        {election.phase === 'open' && !election.hasVoted
                          ? 'Verificar SMS e Votar na Urna'
                          : election.phase === 'upcoming'
                            ? 'Conhecer Candidatos e Propostas'
                            : election.phase === 'closed'
                              ? 'Ver Resultado Oficial'
                              : 'Ver Comprovante e Candidatos'}
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Verificador público de quitação eleitoral */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <SearchCheck className="h-5 w-5 text-emerald-700" />
                Validar Comprovante de Quitação Eleitoral
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Confirme a autenticidade de um código de quitação sem expor dados pessoais ou voto.
              </p>
            </div>
            <form onSubmit={handleCheckReceipt} className="flex w-full gap-2 sm:max-w-md">
              <input
                type="text"
                value={receiptLookupCode}
                onChange={(e) => setReceiptLookupCode(e.target.value.toUpperCase())}
                placeholder="CHAPA-XXXX-XXXX-XXXX"
                className="font-mono-urna flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600"
              />
              <button
                type="submit"
                disabled={checkingReceipt}
                className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {checkingReceipt ? 'Buscando...' : 'Validar'}
              </button>
            </form>
          </div>

          {receiptLookupResult ? (
            <div
              className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
                receiptLookupResult.valid
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {receiptLookupResult.valid && receiptLookupResult.receipt ? (
                <span>
                  Comprovante <strong>{receiptLookupResult.receipt.receiptCode}</strong> válido para
                  a eleição <strong>{receiptLookupResult.receipt.electionTitle}</strong> (emitido em{' '}
                  {formatDateTime(receiptLookupResult.receipt.issuedAt)}).
                </span>
              ) : (
                <span>{receiptLookupResult.error}</span>
              )}
            </div>
          ) : null}
        </section>
      </main>
    </div>
  );
}
