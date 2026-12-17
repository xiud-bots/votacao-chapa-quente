# Votação Chapa Quente

Sistema de votação eletrônica segura com verificação de identidade por SMS via **TextBee auto-hospedado**, armazenamento e regras de negócio em **Cloudflare Workers + D1**, interface **Next.js na Vercel** (painel administrativo + urna eleitoral brasileira) e exposição de túnel via **Cloudflared**.

## Arquitetura do Projeto

- **Frontend (`src/`, raiz do repositório)** — Next.js App Router + Tailwind CSS, pronto para deploy na **Vercel** conectado a `xiud-bots/votacao-chapa-quente`:
  - `/` — Portal do eleitor (login SMS, lista de eleições aptas, pré-visualização antes da abertura, validador público de comprovante).
  - `/eleicao/[id]` — Página da eleição com candidatos (foto, nome, número e botão **Mais informações** abrindo PDF de propostas), verificação SMS obrigatória por eleição, **Urna Eletrônica Brasileira** (Branco, Corrige, Confirma, voto nulo automático para número inexistente) e apuração oficial somente após o encerramento.
  - `/perfil` — Perfil do eleitor com **Comprovantes de Quitação Eleitoral** (versão imprimível).
  - `/admin` — Painel administrativo para criar eleições, cadastrar candidatos (foto + PDF), importar lista de telefones aptos (com bloqueio automático **5 minutos antes do início**) e consultar resultados após o fim da votação.
- **Backend (`worker/`)** — **Cloudflare Worker** (Hono + TypeScript) + **Cloudflare D1** (`votacao-chapa-quente-db`):
  - Cédulas armazenadas na tabela `ballots` (`WITHOUT ROWID` + `ballot_id` UUID aleatório, sem telefone, sem recibo e sem timestamp) em transação atômica com `voter_receipts`, impossibilitando vincular eleitor e voto.
  - Fotos e PDFs armazenados em chunks no D1 (`/api/assets/:id`) com validação por *magic bytes*.
- **Gateway SMS (`infra/textbee/`)** — Provisionamento Docker Compose do **TextBee auto-hospedado** + guia de configuração Firebase (FCM), Android e Cloudflare Tunnel.
- **Túnel (`infra/cloudflared/`)** — Scripts reutilizáveis para execução do `cloudflared` via token do Cloudflare Zero Trust.

---

## Como rodar e fazer deploy

### 1. Cloudflare Worker & D1 (`worker/`)

```bash
cd worker
pnpm install
cp .dev.vars.example .dev.vars   # ajuste ADMIN_ACCESS_KEY, SESSION_SECRET e TEXTBEE_*
pnpm db:migrate:local            # aplica worker/migrations/0001_init.sql no D1 local
pnpm dev                         # inicia em http://localhost:8787
```

Para publicar em produção na Cloudflare:
```bash
cd worker
pnpm wrangler login
pnpm db:migrate:remote
pnpm wrangler secret put ADMIN_ACCESS_KEY
pnpm wrangler secret put SESSION_SECRET
pnpm wrangler secret put TEXTBEE_API_KEY
pnpm deploy
```
*(Defina `TEXTBEE_API_URL` e `CORS_ORIGIN` em `worker/wrangler.jsonc` ou via dashboard da Cloudflare Workers.)*

### 2. Frontend na Vercel (raiz)

Localmente:
```bash
cp .env.example .env.local       # defina NEXT_PUBLIC_API_URL=http://localhost:8787
pnpm install
pnpm dev
```

Na **Vercel** (projeto `votacao-chapa-quente` já conectado ao GitHub):
- Configure a variável de ambiente `NEXT_PUBLIC_API_URL` com a URL pública do seu Worker (ex: `https://votacao-chapa-quente-api.<seu-subdominio>.workers.dev`).

### 3. TextBee Auto-Hospedado & Cloudflared

Siga o passo a passo completo em [infra/textbee/README.md](infra/textbee/README.md) e [infra/cloudflared/run-tunnel.sh](infra/cloudflared/run-tunnel.sh).
