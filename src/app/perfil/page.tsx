'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Award, CheckCircle2, FileCheck2, Printer, ShieldCheck } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { SmsOtpBox } from '@/components/SmsOtpBox';
import { apiFetch, formatDateTime, storage, type ElectionSummary, type ReceiptItem } from '@/lib/api';

export default function ProfilePage() {
  const [voterToken, setVoterToken] = useState<string | null>(null);
  const [maskedPhone, setMaskedPhone] = useState<string | null>(null);
  const [phoneE164, setPhoneE164] = useState<string | null>(null);
  const [receipts, setReceipts] = useState<ReceiptItem[]>([]);
  const [elections, setElections] = useState<ElectionSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadProfile = useCallback(async (token: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{
        phoneE164: string;
        maskedPhone: string;
        elections: ElectionSummary[];
        receipts: ReceiptItem[];
      }>('/api/voter/me', { token });
      setPhoneE164(data.phoneE164);
      setMaskedPhone(data.maskedPhone);
      setElections(data.elections);
      setReceipts(data.receipts);
    } catch (err) {
      storage.clearVoterSession();
      setVoterToken(null);
      setError(err instanceof Error ? err.message : 'Sessão expirada.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const saved = storage.getVoterToken();
    if (saved) {
      setVoterToken(saved);
      loadProfile(saved);
    }
  }, [loadProfile]);

  return (
    <div className="min-h-screen bg-[#f4f6f9]">
      <Navbar
        voterPhone={maskedPhone || phoneE164}
        onVoterLogout={() => {
          setVoterToken(null);
          setPhoneE164(null);
          setMaskedPhone(null);
          setReceipts([]);
          setElections([]);
        }}
      />

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900">
              Perfil &amp; Quitação Eleitoral
            </h1>
            <p className="text-sm text-slate-600">
              Consulte e imprima os comprovantes oficiais das eleições em que você participou.
            </p>
          </div>
          {voterToken && receipts.length > 0 ? (
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <Printer className="h-4 w-4" />
              Imprimir Comprovantes
            </button>
          ) : null}
        </div>

        {error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-3.5 text-sm font-medium text-red-700">
            {error}
          </div>
        ) : null}

        {!voterToken ? (
          <SmsOtpBox
            purpose="voter_login"
            title="Acesse seu perfil com verificação SMS"
            subtitle="Informe seu telefone cadastrado para consultar seus comprovantes de quitação eleitoral."
            onVerified={(res) => {
              setVoterToken(res.voterToken);
              setPhoneE164(res.phoneE164);
              setMaskedPhone(res.maskedPhone);
              loadProfile(res.voterToken);
            }}
          />
        ) : loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Carregando comprovantes...
          </div>
        ) : (
          <>
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                    <ShieldCheck className="h-6 w-6" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Identificação do Eleitor
                    </p>
                    <p className="font-mono text-lg font-bold text-slate-900">{phoneE164}</p>
                  </div>
                </div>
                <div className="flex gap-6 text-center">
                  <div>
                    <p className="text-2xl font-extrabold text-emerald-700">{receipts.length}</p>
                    <p className="text-xs text-slate-500">Comprovantes</p>
                  </div>
                  <div>
                    <p className="text-2xl font-extrabold text-slate-900">{elections.length}</p>
                    <p className="text-xs text-slate-500">Eleições aptas</p>
                  </div>
                </div>
              </div>
            </section>

            <section className="space-y-4">
              <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                <FileCheck2 className="h-5 w-5 text-emerald-700" />
                Comprovantes de Quitação Eleitoral
              </h2>

              {receipts.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                  Você ainda não registrou voto em nenhuma eleição.{' '}
                  <Link href="/" className="font-semibold text-emerald-700 underline">
                    Ir para eleições disponíveis
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  {receipts.map((receipt) => (
                    <article
                      key={receipt.receiptCode}
                      className="rounded-2xl border-2 border-emerald-700/20 bg-white p-6 shadow-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                        <div className="flex items-start gap-3">
                          <Award className="mt-0.5 h-6 w-6 text-emerald-700" />
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-700">
                              Certidão de Quitação Eleitoral
                            </p>
                            <h3 className="text-lg font-bold text-slate-900">
                              {receipt.electionTitle}
                            </h3>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Voto Confirmado
                        </span>
                      </div>

                      <div className="mt-4 grid gap-3 text-xs text-slate-600 sm:grid-cols-3">
                        <div>
                          <p className="font-semibold uppercase text-slate-400">Eleitor</p>
                          <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                            {maskedPhone}
                          </p>
                        </div>
                        <div>
                          <p className="font-semibold uppercase text-slate-400">
                            Data / Hora do Registro
                          </p>
                          <p className="mt-0.5 text-sm font-semibold text-slate-900">
                            {formatDateTime(receipt.issuedAt)}
                          </p>
                        </div>
                        <div>
                          <p className="font-semibold uppercase text-slate-400">
                            Código de Autenticidade
                          </p>
                          <p className="font-mono-urna mt-0.5 text-sm font-bold text-emerald-800">
                            {receipt.receiptCode}
                          </p>
                        </div>
                      </div>

                      <p className="mt-4 rounded-xl bg-slate-50 px-3.5 py-2 text-[11px] text-slate-500">
                        Este comprovante atesta exclusivamente o comparecimento do eleitor nesta
                        votação. Por garantia de sigilo, a escolha registrada na urna é 100%
                        anonimizada e não pode ser associada a este código.
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
