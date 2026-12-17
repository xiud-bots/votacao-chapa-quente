'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  CalendarPlus,
  CheckCircle2,
  Clock,
  FileText,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Plus,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { PdfModal } from '@/components/PdfModal';
import { PhaseBadge } from '@/components/PhaseBadge';
import {
  apiFetch,
  formatDateTime,
  resolveAssetUrl,
  storage,
  type Candidate,
  type ElectionPhase,
  type ElectionResults,
  type ElectionSummary,
} from '@/lib/api';

interface AdminElectionDetail {
  election: {
    id: string;
    title: string;
    description: string;
    startsAt: number;
    endsAt: number;
    rosterDeadlineAt: number;
    canModifyRoster: boolean;
    phase: ElectionPhase;
  };
  candidates: Candidate[];
  voters: Array<{
    phoneE164: string;
    addedAt: number;
    hasVoted: boolean;
  }>;
  results: ElectionResults | null;
}

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function AdminPage() {
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [accessKey, setAccessKey] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  const [elections, setElections] = useState<ElectionSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminElectionDetail | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null,
  );

  // Criar eleição
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newStartsAt, setNewStartsAt] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 20 * 60 * 1000)),
  );
  const [newEndsAt, setNewEndsAt] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 2 * 60 * 60 * 1000)),
  );
  const [newInitialPhones, setNewInitialPhones] = useState('');
  const [creatingElection, setCreatingElection] = useState(false);

  // Cadastrar candidato
  const [candNumber, setCandNumber] = useState('');
  const [candName, setCandName] = useState('');
  const [candParty, setCandParty] = useState('');
  const [candBio, setCandBio] = useState('');
  const [candPhoto, setCandPhoto] = useState<File | null>(null);
  const [candPdf, setCandPdf] = useState<File | null>(null);
  const [addingCandidate, setAddingCandidate] = useState(false);

  // Cadastrar eleitores
  const [bulkPhones, setBulkPhones] = useState('');
  const [addingVoters, setAddingVoters] = useState(false);

  const [pdfCandidate, setPdfCandidate] = useState<Candidate | null>(null);

  const loadElections = useCallback(async (token: string) => {
    setLoadingList(true);
    try {
      const res = await apiFetch<{ elections: ElectionSummary[] }>('/api/admin/elections', {
        token,
      });
      setElections(res.elections);
      setSelectedId((prev) => prev || res.elections[0]?.id || null);
    } catch (err) {
      storage.clearAdminToken();
      setAdminToken(null);
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Sessão administrativa expirada.',
      });
    } finally {
      setLoadingList(false);
    }
  }, []);

  const loadDetail = useCallback(async (token: string, id: string) => {
    setLoadingDetail(true);
    try {
      const res = await apiFetch<AdminElectionDetail>(`/api/admin/elections/${id}`, { token });
      setDetail(res);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao carregar detalhes da eleição.',
      });
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    const saved = storage.getAdminToken();
    if (saved) {
      setAdminToken(saved);
      loadElections(saved);
    }
  }, [loadElections]);

  useEffect(() => {
    if (adminToken && selectedId) {
      loadDetail(adminToken, selectedId);
    } else {
      setDetail(null);
    }
  }, [adminToken, selectedId, loadDetail]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setLoginLoading(true);
    try {
      const res = await apiFetch<{ token: string }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ accessKey }),
      });
      storage.setAdminToken(res.token);
      setAdminToken(res.token);
      setAccessKey('');
      loadElections(res.token);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha no login administrativo.',
      });
    } finally {
      setLoginLoading(false);
    }
  };

  const handleCreateElection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setFeedback(null);
    setCreatingElection(true);
    try {
      const startsAt = new Date(newStartsAt).getTime();
      const endsAt = new Date(newEndsAt).getTime();
      const res = await apiFetch<{ election: { id: string; title: string } }>(
        '/api/admin/elections',
        {
          method: 'POST',
          token: adminToken,
          body: JSON.stringify({
            title: newTitle,
            description: newDescription,
            startsAt,
            endsAt,
            phones: newInitialPhones.trim() ? newInitialPhones : undefined,
          }),
        },
      );
      setNewTitle('');
      setNewDescription('');
      setNewInitialPhones('');
      setFeedback({ type: 'success', text: `Eleição "${res.election.title}" criada com sucesso!` });
      await loadElections(adminToken);
      setSelectedId(res.election.id);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao criar eleição.',
      });
    } finally {
      setCreatingElection(false);
    }
  };

  const handleAddCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !selectedId) return;
    if (!candPhoto || !candPdf) {
      setFeedback({ type: 'error', text: 'Selecione a foto e o PDF de propostas do candidato.' });
      return;
    }
    setFeedback(null);
    setAddingCandidate(true);
    try {
      const form = new FormData();
      form.append('number', candNumber);
      form.append('name', candName);
      form.append('partyOrSlate', candParty);
      form.append('bio', candBio);
      form.append('photo', candPhoto);
      form.append('proposalPdf', candPdf);

      await apiFetch(`/api/admin/elections/${selectedId}/candidates`, {
        method: 'POST',
        token: adminToken,
        body: form,
      });

      setCandNumber('');
      setCandName('');
      setCandParty('');
      setCandBio('');
      setCandPhoto(null);
      setCandPdf(null);
      setFeedback({ type: 'success', text: 'Candidato cadastrado com sucesso!' });
      await Promise.all([loadElections(adminToken), loadDetail(adminToken, selectedId)]);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao cadastrar candidato.',
      });
    } finally {
      setAddingCandidate(false);
    }
  };

  const handleDeleteCandidate = async (candidateId: string) => {
    if (!adminToken || !selectedId) return;
    setFeedback(null);
    try {
      await apiFetch(`/api/admin/elections/${selectedId}/candidates/${candidateId}`, {
        method: 'DELETE',
        token: adminToken,
      });
      await Promise.all([loadElections(adminToken), loadDetail(adminToken, selectedId)]);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao remover candidato.',
      });
    }
  };

  const handleAddVoters = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !selectedId) return;
    setFeedback(null);
    setAddingVoters(true);
    try {
      const res = await apiFetch<{ processedCount: number }>(
        `/api/admin/elections/${selectedId}/voters`,
        {
          method: 'POST',
          token: adminToken,
          body: JSON.stringify({ phones: bulkPhones }),
        },
      );
      setBulkPhones('');
      setFeedback({
        type: 'success',
        text: `${res.processedCount} telefone(s) processado(s) na lista de eleitores.`,
      });
      await Promise.all([loadElections(adminToken), loadDetail(adminToken, selectedId)]);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao cadastrar telefones.',
      });
    } finally {
      setAddingVoters(false);
    }
  };

  const handleRemoveVoter = async (phoneE164: string) => {
    if (!adminToken || !selectedId) return;
    setFeedback(null);
    try {
      await apiFetch(`/api/admin/elections/${selectedId}/voters`, {
        method: 'DELETE',
        token: adminToken,
        body: JSON.stringify({ phone: phoneE164 }),
      });
      await Promise.all([loadElections(adminToken), loadDetail(adminToken, selectedId)]);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao remover eleitor.',
      });
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f6f9]">
      <Navbar />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
              <ShieldCheck className="h-6 w-6 text-emerald-700" />
              Painel Administrativo Eleitoral
            </h1>
            <p className="text-sm text-slate-600">
              Gerencie eleições, candidatos (foto + PDF), listas de eleitores aptos e apuração
              pós-encerramento.
            </p>
          </div>
          {adminToken ? (
            <button
              type="button"
              onClick={() => {
                storage.clearAdminToken();
                setAdminToken(null);
                setDetail(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-4 w-4" />
              Sair do Admin
            </button>
          ) : null}
        </div>

        {feedback ? (
          <div
            className={`rounded-2xl border px-4 py-3 text-sm font-medium ${
              feedback.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            {feedback.text}
          </div>
        ) : null}

        {!adminToken ? (
          <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-bold text-slate-900">Autenticação Administrativa</h2>
            <p className="mt-1 text-xs text-slate-500">
              Informe a chave `ADMIN_ACCESS_KEY` configurada no Cloudflare Worker.
            </p>
            <form onSubmit={handleLogin} className="mt-4 space-y-4">
              <div className="relative">
                <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  required
                  value={accessKey}
                  onChange={(e) => setAccessKey(e.target.value)}
                  placeholder="Chave administrativa"
                  className="w-full rounded-xl border border-slate-300 py-2.5 pr-4 pl-10 text-sm outline-none focus:border-emerald-600"
                />
              </div>
              <button
                type="submit"
                disabled={loginLoading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {loginLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Entrar no Painel
              </button>
            </form>
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
            {/* Coluna esquerda: nova eleição + lista */}
            <aside className="space-y-6">
              <form
                onSubmit={handleCreateElection}
                className="space-y-3.5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <CalendarPlus className="h-4 w-4 text-emerald-700" />
                  Nova Eleição
                </h2>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">Título</label>
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Ex: Eleição Chapa Quente 2026"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Descrição (opcional)
                  </label>
                  <textarea
                    rows={2}
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    placeholder="Detalhes da votação..."
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Início da Votação
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={newStartsAt}
                    onChange={(e) => setNewStartsAt(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Encerramento da Votação
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={newEndsAt}
                    onChange={(e) => setNewEndsAt(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Telefones aptos iniciais (opcional)
                  </label>
                  <textarea
                    rows={3}
                    value={newInitialPhones}
                    onChange={(e) => setNewInitialPhones(e.target.value)}
                    placeholder={'11999999999\n+5511988887777'}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs outline-none focus:border-emerald-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={creatingElection}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {creatingElection ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  Criar Eleição
                </button>
              </form>

              <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <h2 className="px-1 text-sm font-bold text-slate-900">
                  Eleições Cadastradas ({elections.length})
                </h2>
                {loadingList ? (
                  <p className="p-3 text-xs text-slate-500">Atualizando...</p>
                ) : elections.length === 0 ? (
                  <p className="p-3 text-xs text-slate-500">Nenhuma eleição cadastrada.</p>
                ) : (
                  <div className="space-y-2">
                    {elections.map((el) => (
                      <button
                        key={el.id}
                        type="button"
                        onClick={() => setSelectedId(el.id)}
                        className={`w-full rounded-xl border p-3 text-left transition ${
                          selectedId === el.id
                            ? 'border-emerald-600 bg-emerald-50/70'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <PhaseBadge phase={el.phase} />
                          <span className="text-[11px] text-slate-500">
                            {el.turnoutCount ?? 0}/{el.voterCount ?? 0} votos
                          </span>
                        </div>
                        <p className="truncate text-sm font-bold text-slate-900">{el.title}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {formatDateTime(el.startsAt)} → {formatDateTime(el.endsAt)}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </aside>

            {/* Coluna direita: gestão da eleição selecionada */}
            <section className="space-y-6">
              {loadingDetail ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
                  Carregando eleição...
                </div>
              ) : !detail ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
                  Crie ou selecione uma eleição ao lado para gerenciar candidatos e eleitores.
                </div>
              ) : (
                <>
                  {/* Resumo e regra dos 5 minutos */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="mb-2 flex items-center gap-2">
                          <PhaseBadge phase={detail.election.phase} />
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              detail.election.canModifyRoster
                                ? 'bg-blue-50 text-blue-800'
                                : 'bg-red-100 text-red-800'
                            }`}
                          >
                            <Clock className="h-3.5 w-3.5" />
                            {detail.election.canModifyRoster
                              ? `Cadastros abertos até ${formatDateTime(detail.election.rosterDeadlineAt)}`
                              : 'Prazo de cadastro encerrado (5 min antes do início)'}
                          </span>
                        </div>
                        <h2 className="text-xl font-extrabold text-slate-900">
                          {detail.election.title}
                        </h2>
                        {detail.election.description ? (
                          <p className="mt-1 text-sm text-slate-600">
                            {detail.election.description}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {/* Gestão de Candidatos */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                    <h3 className="mb-4 flex items-center gap-2 text-base font-bold text-slate-900">
                      <UserPlus className="h-5 w-5 text-emerald-700" />
                      Candidatos ({detail.candidates.length})
                    </h3>

                    {detail.election.canModifyRoster ? (
                      <form
                        onSubmit={handleAddCandidate}
                        className="mb-6 grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2"
                      >
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-600">
                            Número na Urna (1-5 dígitos)
                          </label>
                          <input
                            type="text"
                            required
                            pattern="\d{1,5}"
                            value={candNumber}
                            onChange={(e) => setCandNumber(e.target.value.replace(/\D/g, '').slice(0, 5))}
                            placeholder="Ex: 10"
                            className="font-mono-urna w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-600">
                            Nome do Candidato / Chapa
                          </label>
                          <input
                            type="text"
                            required
                            value={candName}
                            onChange={(e) => setCandName(e.target.value)}
                            placeholder="Ex: Maria Silva"
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-600">
                            Legenda / Chapa (opcional)
                          </label>
                          <input
                            type="text"
                            value={candParty}
                            onChange={(e) => setCandParty(e.target.value)}
                            placeholder="Ex: Chapa Renovar"
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-600">
                            Resumo / Bio (opcional)
                          </label>
                          <input
                            type="text"
                            value={candBio}
                            onChange={(e) => setCandBio(e.target.value)}
                            placeholder="Breve apresentação..."
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-600">
                            Foto do Candidato (PNG/JPG/WebP até 2 MB)
                          </label>
                          <input
                            type="file"
                            required
                            accept="image/png,image/jpeg,image/webp"
                            onChange={(e) => setCandPhoto(e.target.files?.[0] ?? null)}
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-600">
                            PDF de Propostas &amp; Propaganda (até 8 MB)
                          </label>
                          <input
                            type="file"
                            required
                            accept="application/pdf"
                            onChange={(e) => setCandPdf(e.target.files?.[0] ?? null)}
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <button
                            type="submit"
                            disabled={addingCandidate}
                            className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                          >
                            {addingCandidate ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Plus className="h-4 w-4" />
                            )}
                            Adicionar Candidato
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                        Cadastro e remoção de candidatos bloqueados (limite de 5 minutos antes da
                        abertura atingido).
                      </div>
                    )}

                    <div className="grid gap-3 sm:grid-cols-2">
                      {detail.candidates.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <img
                              src={resolveAssetUrl(c.photoUrl)}
                              alt={c.name}
                              className="h-14 w-12 shrink-0 rounded-lg object-cover"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-slate-900">
                                <span className="font-mono-urna text-emerald-700">{c.number}</span>{' '}
                                — {c.name}
                              </p>
                              {c.partyOrSlate ? (
                                <p className="truncate text-xs text-slate-500">{c.partyOrSlate}</p>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => setPdfCandidate(c)}
                                className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                              >
                                <FileText className="h-3.5 w-3.5" />
                                Ver PDF
                              </button>
                            </div>
                          </div>
                          {detail.election.canModifyRoster ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteCandidate(c.id)}
                              className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              title="Remover candidato"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Gestão de Eleitores Aptos */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                    <h3 className="mb-4 flex items-center gap-2 text-base font-bold text-slate-900">
                      <Users className="h-5 w-5 text-emerald-700" />
                      Eleitores Aptos ({detail.voters.length})
                    </h3>

                    {detail.election.canModifyRoster ? (
                      <form onSubmit={handleAddVoters} className="mb-5 space-y-3">
                        <textarea
                          rows={3}
                          required
                          value={bulkPhones}
                          onChange={(e) => setBulkPhones(e.target.value)}
                          placeholder={'Insira os telefones (um por linha ou separados por vírgula):\n11999999999\n(11) 98888-7777\n+5511977776666'}
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-xs outline-none focus:border-emerald-600"
                        />
                        <button
                          type="submit"
                          disabled={addingVoters}
                          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                        >
                          {addingVoters ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Plus className="h-4 w-4" />
                          )}
                          Cadastrar Lista de Eleitores
                        </button>
                      </form>
                    ) : (
                      <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                        Cadastro e remoção de eleitores bloqueados (limite de 5 minutos antes da
                        abertura atingido).
                      </div>
                    )}

                    {detail.voters.length === 0 ? (
                      <p className="text-xs text-slate-500">Nenhum telefone cadastrado ainda.</p>
                    ) : (
                      <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200">
                        <table className="w-full text-left text-xs">
                          <thead className="sticky top-0 bg-slate-50 text-slate-500">
                            <tr>
                              <th className="px-4 py-2.5 font-semibold">Telefone (E.164)</th>
                              <th className="px-4 py-2.5 font-semibold">Quitação</th>
                              <th className="px-4 py-2.5 text-right font-semibold">Ação</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {detail.voters.map((v) => (
                              <tr key={v.phoneE164}>
                                <td className="px-4 py-2.5 font-mono font-semibold text-slate-800">
                                  {v.phoneE164}
                                </td>
                                <td className="px-4 py-2.5">
                                  {v.hasVoted ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                                      <CheckCircle2 className="h-3 w-3" />
                                      Votou
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">Pendente</span>
                                  )}
                                </td>
                                <td className="px-4 py-2.5 text-right">
                                  {detail.election.canModifyRoster && !v.hasVoted ? (
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveVoter(v.phoneE164)}
                                      className="text-red-600 hover:underline"
                                    >
                                      Remover
                                    </button>
                                  ) : (
                                    <span className="text-slate-300">—</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Resultados pós-encerramento */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                    <h3 className="mb-3 flex items-center gap-2 text-base font-bold text-slate-900">
                      <BarChart3 className="h-5 w-5 text-emerald-700" />
                      Apuração de Resultados
                    </h3>
                    {detail.election.phase !== 'closed' || !detail.results ? (
                      <p className="flex items-center gap-2 text-xs text-slate-500">
                        <Lock className="h-4 w-4 text-slate-400" />
                        Por segurança eleitoral, os resultados só ficam disponíveis após{' '}
                        <strong>{formatDateTime(detail.election.endsAt)}</strong>.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        <p className="text-xs text-slate-600">
                          Total de votos: <strong>{detail.results.totalVotes}</strong> de{' '}
                          <strong>{detail.results.eligibleCount}</strong> (
                          {detail.results.turnoutPercent}%) • Brancos:{' '}
                          <strong>{detail.results.blankVotes}</strong> • Nulos:{' '}
                          <strong>{detail.results.nullVotes}</strong>
                        </p>
                        {detail.results.candidates.map((c) => (
                          <div
                            key={c.id}
                            className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-2.5 text-sm"
                          >
                            <span>
                              <strong className="font-mono-urna">{c.number}</strong> — {c.name}
                            </span>
                            <strong className="text-emerald-700">{c.votes} voto(s)</strong>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
          </div>
        )}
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
