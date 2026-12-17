# Votação Chapa Quente

Repositório e estrutura base de conexões (GitHub, Vercel e Cloudflare Tunnel) para desenvolvimento e deploy do projeto `votacao-chapa-quente`.

## Conexões configuradas

- **GitHub**: repositório `xiud-bots/votacao-chapa-quente` (via `gh` CLI).
- **Vercel**: projeto `votacao-chapa-quente` vinculado ao time `xiudbots` e conectado ao repositório GitHub para builds/deploys.
- **Cloudflared**: execução reutilizável por token do Cloudflare Zero Trust (via `.env`, arquivo em `~/.config/cloudflared/` ou serviço `systemd --user`).

## Como usar o Cloudflare Tunnel (Zero Trust Token)

1. No painel do **Cloudflare Zero Trust** (`Networks` → `Tunnels`), crie um túnel (`Cloudflared`) e aponte o *Public Hostname* para `http://localhost:3000` (ou a porta definida em `APP_PORT`).
2. Copie o token do túnel e escolha uma das opções abaixo:
   - **Por `.env` (desenvolvimento local)**:
     ```bash
     cp .env.example .env
     # preencha CLOUDFLARED_TUNNEL_TOKEN=...
     ./infra/cloudflared/run-tunnel.sh
     ```
   - **Por arquivo dedicado + `systemd --user` (persistente em background)**:
     ```bash
     mkdir -p ~/.config/cloudflared ~/.config/systemd/user
     install -m 600 /dev/stdin ~/.config/cloudflared/votacao-chapa-quente.token <<< "SEU_TOKEN_AQUI"
     cp infra/cloudflared/cloudflared-votacao-chapa-quente.service.example \
        ~/.config/systemd/user/cloudflared-votacao-chapa-quente.service
     systemctl --user daemon-reload
     systemctl --user enable --now cloudflared-votacao-chapa-quente.service
     ```
