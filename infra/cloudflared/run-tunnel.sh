#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PROJECT_NAME="$(basename "${ROOT_DIR}")"
DEFAULT_TOKEN_FILE="${HOME}/.config/cloudflared/${PROJECT_NAME}.token"

# Carrega .env local se existir e nenhuma fonte de token tiver sido informada
if [[ -z "${CLOUDFLARED_TUNNEL_TOKEN:-}" && -z "${CLOUDFLARED_TOKEN_FILE:-}" && -f "${ROOT_DIR}/.env" ]]; then
  while IFS= read -r line || [[ -n "${line}" ]]; do
    [[ -z "${line}" || "${line}" =~ ^[[:space:]]*# ]] && continue
    key="${line%%=*}"
    val="${line#*=}"
    key="${key// /}"
    if [[ "${key}" == "CLOUDFLARED_TUNNEL_TOKEN" || "${key}" == "CLOUDFLARED_TOKEN_FILE" ]]; then
      val="${val%\"}"
      val="${val#\"}"
      val="${val%\'}"
      val="${val#\'}"
      export "${key}=${val}"
    fi
  done < "${ROOT_DIR}/.env"
fi

if [[ -n "${CLOUDFLARED_TOKEN_FILE:-}" ]]; then
  if [[ ! -f "${CLOUDFLARED_TOKEN_FILE}" ]]; then
    echo "Erro: arquivo de token não encontrado em '${CLOUDFLARED_TOKEN_FILE}'." >&2
    exit 1
  fi
  exec cloudflared --no-autoupdate tunnel run --token-file "${CLOUDFLARED_TOKEN_FILE}"
fi

if [[ -n "${CLOUDFLARED_TUNNEL_TOKEN:-}" ]]; then
  exec cloudflared --no-autoupdate tunnel run --token "${CLOUDFLARED_TUNNEL_TOKEN}"
fi

if [[ -f "${DEFAULT_TOKEN_FILE}" ]]; then
  exec cloudflared --no-autoupdate tunnel run --token-file "${DEFAULT_TOKEN_FILE}"
fi

cat >&2 <<EOF
Nenhum token do Cloudflare Tunnel configurado para '${PROJECT_NAME}'.
Configure de uma das formas abaixo:
  1) Defina CLOUDFLARED_TUNNEL_TOKEN no arquivo .env (baseado em .env.example)
  2) Salve o token em '${DEFAULT_TOKEN_FILE}' (chmod 600)
  3) Exporte CLOUDFLARED_TOKEN_FILE=/caminho/para/token
EOF
exit 1
