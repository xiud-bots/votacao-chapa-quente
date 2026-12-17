'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileText, Loader2, Volume2, VolumeX } from 'lucide-react';
import { apiFetch, resolveAssetUrl, type Candidate, type ReceiptItem } from '@/lib/api';
import { playConfirmMelody, playKeyBeep } from '@/lib/sound';

interface UrnaEletronicaProps {
  electionId: string;
  electionTitle: string;
  candidates: Candidate[];
  voterToken: string;
  voteUnlockToken: string;
  onOpenPdf: (candidate: Candidate) => void;
  onVoted: (receipt: ReceiptItem) => void;
}

export function UrnaEletronica({
  electionId,
  electionTitle,
  candidates,
  voterToken,
  voteUnlockToken,
  onOpenPdf,
  onVoted,
}: UrnaEletronicaProps) {
  const digitLength = useMemo(() => {
    if (candidates.length === 0) return 2;
    return Math.max(2, ...candidates.map((c) => c.number.length));
  }, [candidates]);

  const [digits, setDigits] = useState('');
  const [isBlank, setIsBlank] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [finishedReceipt, setFinishedReceipt] = useState<ReceiptItem | null>(null);

  const matchedCandidate = useMemo(() => {
    if (isBlank || digits.length === 0) return null;
    return candidates.find((c) => c.number === digits) ?? null;
  }, [candidates, digits, isBlank]);

  const isComplete = digits.length === digitLength;
  const isNullVote = !isBlank && isComplete && !matchedCandidate;
  const canConfirm = !submitting && (isBlank || isComplete || Boolean(matchedCandidate));

  const pressDigit = useCallback(
    (d: string) => {
      if (finishedReceipt || submitting) return;
      if (!muted) playKeyBeep();
      setError(null);
      setIsBlank(false);
      setDigits((prev) => (prev.length < digitLength ? prev + d : prev));
    },
    [digitLength, finishedReceipt, muted, submitting],
  );

  const pressBlank = useCallback(() => {
    if (finishedReceipt || submitting) return;
    if (!muted) playKeyBeep();
    setError(null);
    setDigits('');
    setIsBlank(true);
  }, [finishedReceipt, muted, submitting]);

  const pressCorrige = useCallback(() => {
    if (finishedReceipt || submitting) return;
    if (!muted) playKeyBeep();
    setError(null);
    setDigits('');
    setIsBlank(false);
  }, [finishedReceipt, muted, submitting]);

  const pressConfirma = useCallback(async () => {
    if (!canConfirm || finishedReceipt) return;
    setError(null);
    setSubmitting(true);
    try {
      const payload = isBlank
        ? { voteType: 'blank' as const }
        : matchedCandidate
          ? { voteType: 'candidate' as const, candidateId: matchedCandidate.id }
          : { voteType: 'candidate' as const, candidateNumber: digits };

      const res = await apiFetch<{ receipt: ReceiptItem }>(`/api/elections/${electionId}/vote`, {
        method: 'POST',
        token: voterToken,
        headers: {
          'X-Vote-Unlock-Token': voteUnlockToken,
        },
        body: JSON.stringify(payload),
      });

      if (!muted) playConfirmMelody();
      setFinishedReceipt(res.receipt);
      onVoted(res.receipt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar voto.');
    } finally {
      setSubmitting(false);
    }
  }, [
    canConfirm,
    digits,
    electionId,
    finishedReceipt,
    isBlank,
    matchedCandidate,
    muted,
    onVoted,
    voteUnlockToken,
    voterToken,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (/^[0-9]$/.test(e.key)) {
        pressDigit(e.key);
      } else if (e.key === 'Backspace') {
        pressCorrige();
      } else if (e.key === 'Enter' && canConfirm) {
        pressConfirma();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canConfirm, pressConfirma, pressCorrige, pressDigit]);

  return (
    <div className="rounded-3xl border border-slate-300 bg-[#dcdad3] p-4 shadow-xl sm:p-6">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-slate-600">
            Justiça Eleitoral Digital • Voto 100% Anonimizado
          </p>
          <h2 className="text-base font-bold text-slate-900">{electionTitle}</h2>
        </div>
        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-400/60 bg-white/70 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-white"
        >
          {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          {muted ? 'Som mudo' : 'Som ativo'}
        </button>
      </div>

      {error ? (
        <div className="mb-4 rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-800">
          {error}
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        {/* Visor da Urna */}
        <div className="flex min-h-[340px] flex-col justify-between rounded-2xl border-4 border-slate-700 bg-[#f5f6f1] p-5 shadow-inner">
          {finishedReceipt ? (
            <div className="flex flex-1 flex-col items-center justify-center text-center">
              <p className="font-mono-urna text-6xl font-black tracking-widest text-slate-900">
                FIM
              </p>
              <p className="mt-3 text-sm font-semibold text-emerald-800">
                Voto secreto computado com sucesso!
              </p>
              <div className="mt-5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs text-emerald-950">
                Comprovante de Quitação Eleitoral:{' '}
                <strong className="font-mono-urna text-sm">{finishedReceipt.receiptCode}</strong>
              </div>
            </div>
          ) : (
            <>
              <div>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Seu voto para
                    </p>
                    <p className="mt-0.5 text-xl font-extrabold uppercase tracking-tight text-slate-900">
                      Candidatura
                    </p>

                    <div className="mt-4 flex items-center gap-2">
                      <span className="mr-1 text-xs font-semibold text-slate-600">Número:</span>
                      {Array.from({ length: digitLength }).map((_, idx) => (
                        <span
                          key={idx}
                          className={`font-mono-urna flex h-12 w-10 items-center justify-center border-2 text-2xl font-bold ${
                            digits[idx]
                              ? 'border-slate-900 bg-white text-slate-900'
                              : idx === digits.length && !isBlank
                                ? 'animate-pulse border-emerald-700 bg-white text-slate-400'
                                : 'border-slate-400 bg-white/70 text-slate-400'
                          }`}
                        >
                          {digits[idx] ?? ''}
                        </span>
                      ))}
                    </div>
                  </div>

                  {matchedCandidate ? (
                    <div className="shrink-0 overflow-hidden rounded-xl border-2 border-slate-400 bg-white p-1 shadow-xs">
                      <img
                        src={resolveAssetUrl(matchedCandidate.photoUrl)}
                        alt={matchedCandidate.name}
                        className="h-32 w-24 rounded-lg object-cover"
                      />
                    </div>
                  ) : null}
                </div>

                <div className="mt-5 min-h-[110px]">
                  {isBlank ? (
                    <div className="rounded-xl border border-slate-300 bg-white/80 p-4 text-center">
                      <p className="text-2xl font-black tracking-wide text-slate-800">
                        VOTO EM BRANCO
                      </p>
                    </div>
                  ) : isNullVote ? (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
                      <p className="text-sm font-bold uppercase text-amber-900">NÚMERO ERRADO</p>
                      <p className="mt-1 text-2xl font-black tracking-wide text-amber-950">
                        VOTO NULO
                      </p>
                    </div>
                  ) : matchedCandidate ? (
                    <div className="space-y-1.5">
                      <p className="text-sm text-slate-700">
                        Nome:{' '}
                        <strong className="text-base font-bold text-slate-950">
                          {matchedCandidate.name}
                        </strong>
                      </p>
                      {matchedCandidate.partyOrSlate ? (
                        <p className="text-sm text-slate-700">
                          Chapa / Legenda:{' '}
                          <strong className="font-semibold text-slate-900">
                            {matchedCandidate.partyOrSlate}
                          </strong>
                        </p>
                      ) : null}
                      {matchedCandidate.bio ? (
                        <p className="line-clamp-2 text-xs text-slate-600">{matchedCandidate.bio}</p>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => onOpenPdf(matchedCandidate)}
                        className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-emerald-700/30 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Mais informações (PDF de propostas)
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Digite o número do candidato no teclado ao lado ou selecione{' '}
                      <strong>BRANCO</strong>.
                    </p>
                  )}
                </div>
              </div>

              <div className="border-t-2 border-slate-400 pt-2.5 text-[11px] leading-relaxed text-slate-700">
                <p className="font-bold">Aperte a tecla:</p>
                <p>
                  <strong>CONFIRMA</strong> para CONFIRMAR este voto • <strong>CORRIGE</strong>{' '}
                  para REINICIAR este voto
                </p>
              </div>
            </>
          )}
        </div>

        {/* Teclado da Urna */}
        <div className="flex flex-col justify-between rounded-2xl border-2 border-slate-900 bg-[#23262b] p-5 text-white shadow-inner">
          <div className="mb-4 flex items-center justify-between border-b border-slate-700 pb-3">
            <span className="text-xs font-bold uppercase tracking-widest text-slate-300">
              Urna Eletrônica
            </span>
            <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-emerald-400">
              PRONTO
            </span>
          </div>

          <div className="mx-auto grid w-full max-w-[260px] grid-cols-3 gap-2.5">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
              <button
                key={digit}
                type="button"
                disabled={Boolean(finishedReceipt) || submitting}
                onClick={() => pressDigit(digit)}
                className="font-mono-urna flex h-12 items-center justify-center rounded-lg border-b-4 border-black bg-[#141619] text-lg font-bold text-white shadow active:translate-y-0.5 active:border-b-2 disabled:opacity-40"
              >
                {digit}
              </button>
            ))}
            <div />
            <button
              type="button"
              disabled={Boolean(finishedReceipt) || submitting}
              onClick={() => pressDigit('0')}
              className="font-mono-urna flex h-12 items-center justify-center rounded-lg border-b-4 border-black bg-[#141619] text-lg font-bold text-white shadow active:translate-y-0.5 active:border-b-2 disabled:opacity-40"
            >
              0
            </button>
            <div />
          </div>

          <div className="mt-6 grid grid-cols-3 gap-2.5">
            <button
              type="button"
              disabled={Boolean(finishedReceipt) || submitting}
              onClick={pressBlank}
              className="h-12 rounded-lg border-b-4 border-slate-400 bg-white text-xs font-extrabold uppercase tracking-wide text-slate-900 shadow active:translate-y-0.5 active:border-b-2 disabled:opacity-40"
            >
              Branco
            </button>
            <button
              type="button"
              disabled={Boolean(finishedReceipt) || submitting}
              onClick={pressCorrige}
              className="h-12 rounded-lg border-b-4 border-orange-700 bg-orange-500 text-xs font-extrabold uppercase tracking-wide text-slate-950 shadow active:translate-y-0.5 active:border-b-2 disabled:opacity-40"
            >
              Corrige
            </button>
            <button
              type="button"
              disabled={!canConfirm || Boolean(finishedReceipt)}
              onClick={pressConfirma}
              className="flex h-12 items-center justify-center rounded-lg border-b-4 border-emerald-800 bg-emerald-500 text-xs font-extrabold uppercase tracking-wide text-slate-950 shadow active:translate-y-0.5 active:border-b-2 disabled:opacity-40"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Confirma'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
