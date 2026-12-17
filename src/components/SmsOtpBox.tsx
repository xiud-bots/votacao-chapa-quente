'use client';

import { useState } from 'react';
import { KeyRound, Loader2, MessageSquareCode, Send, Smartphone } from 'lucide-react';
import { apiFetch, storage } from '@/lib/api';

interface SmsOtpBoxProps {
  purpose: 'voter_login' | 'election_vote';
  electionId?: string;
  initialPhone?: string;
  title: string;
  subtitle: string;
  onVerified: (result: {
    voterToken: string;
    phoneE164: string;
    maskedPhone: string;
    voteUnlockToken?: string;
  }) => void;
}

export function SmsOtpBox({
  purpose,
  electionId,
  initialPhone = '',
  title,
  subtitle,
  onVerified,
}: SmsOtpBoxProps) {
  const [phone, setPhone] = useState(initialPhone);
  const [code, setCode] = useState('');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [maskedPhone, setMaskedPhone] = useState<string>('');
  const [debugCode, setDebugCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        challengeId: string;
        maskedPhone: string;
        debugCode?: string;
      }>('/api/auth/request-otp', {
        method: 'POST',
        body: JSON.stringify({ phone, purpose, electionId }),
      });
      setChallengeId(res.challengeId);
      setMaskedPhone(res.maskedPhone);
      setDebugCode(res.debugCode || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível enviar o SMS.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challengeId) return;
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        voterToken: string;
        phoneE164: string;
        maskedPhone: string;
        voteUnlockToken?: string;
      }>('/api/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ challengeId, phone, code }),
      });
      storage.setVoterSession(res.voterToken, res.phoneE164);
      onVerified(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Código inválido.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-4 flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
          <MessageSquareCode className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          <p className="text-sm text-slate-600">{subtitle}</p>
        </div>
      </div>

      {error ? (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      ) : null}

      {debugCode ? (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          Modo desenvolvimento local ativo (sem TextBee configurado): código OTP ={' '}
          <strong className="font-mono text-sm">{debugCode}</strong>
        </div>
      ) : null}

      {!challengeId ? (
        <form onSubmit={handleRequestOtp} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Número de telefone cadastrado
            </label>
            <div className="relative">
              <Smartphone className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(11) 99999-9999 ou +5511999999999"
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-4 pl-10 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              />
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              Enviaremos um código de 6 dígitos via SMS (TextBee) para confirmar sua identidade.
            </p>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Enviar código via SMS
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="space-y-4">
          <div className="rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-600">
            Código enviado via SMS para <strong className="text-slate-900">{maskedPhone}</strong>.
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Código de verificação (6 dígitos)
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="font-mono-urna w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-4 pl-10 text-lg tracking-[0.35em] text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
              />
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="submit"
              disabled={loading || code.length !== 6}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Verificar código
            </button>
            <button
              type="button"
              onClick={() => {
                setChallengeId(null);
                setCode('');
                setError(null);
              }}
              className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Alterar / Reenviar
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
