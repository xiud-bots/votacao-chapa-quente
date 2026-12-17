'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FileCheck2, LogOut, ShieldCheck, Vote } from 'lucide-react';
import { storage } from '@/lib/api';

interface NavbarProps {
  voterPhone?: string | null;
  onVoterLogout?: () => void;
}

export function Navbar({ voterPhone, onVoterLogout }: NavbarProps) {
  const pathname = usePathname();

  const handleLogout = () => {
    storage.clearVoterSession();
    onVoterLogout?.();
  };

  return (
    <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-700 text-white shadow-sm">
            <Vote className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-bold tracking-tight text-slate-900">
              Votação Chapa Quente
            </p>
            <p className="text-[11px] font-medium text-slate-500">
              Urna Eletrônica &amp; Quitação Anonimizada
            </p>
          </div>
        </Link>

        <nav className="flex items-center gap-2 sm:gap-3">
          <Link
            href="/"
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              pathname === '/'
                ? 'bg-emerald-50 text-emerald-800'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Eleições
          </Link>
          <Link
            href="/perfil"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              pathname === '/perfil'
                ? 'bg-emerald-50 text-emerald-800'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <FileCheck2 className="h-4 w-4" />
            <span className="hidden sm:inline">Quitação Eleitoral</span>
            <span className="sm:hidden">Perfil</span>
          </Link>
          <Link
            href="/admin"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              pathname.startsWith('/admin')
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            <span>Admin</span>
          </Link>

          {voterPhone ? (
            <div className="ml-1 flex items-center gap-2 border-l border-slate-200 pl-3">
              <span className="hidden rounded-full bg-slate-100 px-2.5 py-1 font-mono text-xs text-slate-700 md:inline">
                {voterPhone}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                title="Sair da sessão"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sair</span>
              </button>
            </div>
          ) : null}
        </nav>
      </div>
    </header>
  );
}
