'use client';

import { Download, ExternalLink, FileText, X } from 'lucide-react';
import { resolveAssetUrl } from '@/lib/api';

interface PdfModalProps {
  open: boolean;
  candidateName: string;
  candidateNumber: string;
  pdfPath: string;
  onClose: () => void;
}

export function PdfModal({
  open,
  candidateName,
  candidateNumber,
  pdfPath,
  onClose,
}: PdfModalProps) {
  if (!open) return null;
  const fullUrl = resolveAssetUrl(pdfPath);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-xs sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Propostas de ${candidateName}`}
    >
      <div className="flex h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <FileText className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                Propostas &amp; Material de Campanha — {candidateName} ({candidateNumber})
              </h3>
              <p className="text-xs text-slate-500">Documento oficial em PDF</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={fullUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Abrir aba
            </a>
            <a
              href={fullUrl}
              download={`propostas-${candidateNumber}.pdf`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <Download className="h-3.5 w-3.5" />
              Baixar PDF
            </a>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              aria-label="Fechar visualizador"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-slate-100">
          <iframe
            src={fullUrl}
            title={`PDF de propostas - ${candidateName}`}
            className="h-full w-full border-0"
          />
        </div>
      </div>
    </div>
  );
}
