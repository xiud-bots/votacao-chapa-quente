'use client';

import type { ElectionPhase } from '@/lib/api';

export function PhaseBadge({ phase }: { phase: ElectionPhase }) {
  if (phase === 'open') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
        <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-600" />
        Votação Aberta
      </span>
    );
  }
  if (phase === 'upcoming') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
        Pré-visualização
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
      Encerrada
    </span>
  );
}
