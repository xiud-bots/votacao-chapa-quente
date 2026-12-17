#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UPSTREAM_DIR="${SCRIPT_DIR}/upstream"
REPO_URL="https://github.com/vernu/textbee.git"

WEB_PORT="${TEXTBEE_WEB_PORT:-3002}"
WEB_URL="${TEXTBEE_PUBLIC_WEB_URL:-http://localhost:${WEB_PORT}}"
API_URL="${TEXTBEE_PUBLIC_API_URL:-http://localhost:3001}"

if ! command -v openssl >/dev/null 2>&1; then
  echo "Erro: 'openssl' é necessário para gerar segredos aleatórios." >&2
  exit 1
fi

if [[ ! -d "${UPSTREAM_DIR}/.git" ]]; then
  echo "Clonando repositório oficial do TextBee em ${UPSTREAM_DIR}..."
  git clone --depth 1 "${REPO_URL}" "${UPSTREAM_DIR}"
else
  echo "Repositório TextBee já existe em ${UPSTREAM_DIR}."
fi

set_env_var() {
  local file="$1"
  local key="$2"
  local value="$3"
  python3 - "$file" "$key" "$value" <<'PY'
import sys
path, key, val = sys.argv[1], sys.argv[2], sys.argv[3]
with open(path, "r", encoding="utf-8") as f:
    lines = f.read().splitlines()
out = []
found = False
for line in lines:
    if line.startswith(f"{key}="):
        out.append(f"{key}={val}")
        found = True
    else:
        out.append(line)
if not found:
    out.append(f"{key}={val}")
with open(path, "w", encoding="utf-8") as f:
    f.write("\n".join(out) + "\n")
PY
}

MONGO_USER="textbee_admin"
MONGO_PASS="$(openssl rand -hex 20)"
JWT_SECRET="$(openssl rand -hex 32)"
EMAIL_LINK_SECRET="$(openssl rand -hex 32)"
NEXTAUTH_SECRET="$(openssl rand -hex 32)"

if [[ ! -f "${UPSTREAM_DIR}/.env" ]]; then
  cp "${UPSTREAM_DIR}/.env.example" "${UPSTREAM_DIR}/.env"
  set_env_var "${UPSTREAM_DIR}/.env" "MONGO_ROOT_USER" "${MONGO_USER}"
  set_env_var "${UPSTREAM_DIR}/.env" "MONGO_ROOT_PASS" "${MONGO_PASS}"
  echo "Criado ${UPSTREAM_DIR}/.env com credenciais aleatórias do MongoDB."
else
  echo "Mantendo ${UPSTREAM_DIR}/.env existente."
  MONGO_USER="$(grep -E '^MONGO_ROOT_USER=' "${UPSTREAM_DIR}/.env" | head -n1 | cut -d= -f2- || echo "${MONGO_USER}")"
  MONGO_PASS="$(grep -E '^MONGO_ROOT_PASS=' "${UPSTREAM_DIR}/.env" | head -n1 | cut -d= -f2- || echo "${MONGO_PASS}")"
fi

if [[ ! -f "${UPSTREAM_DIR}/api/.env" ]]; then
  cp "${UPSTREAM_DIR}/api/.env.example" "${UPSTREAM_DIR}/api/.env"
  set_env_var "${UPSTREAM_DIR}/api/.env" "MONGO_URI" "mongodb://${MONGO_USER}:${MONGO_PASS}@textbee-db:27017/textbee?authSource=admin"
  set_env_var "${UPSTREAM_DIR}/api/.env" "JWT_SECRET" "${JWT_SECRET}"
  set_env_var "${UPSTREAM_DIR}/api/.env" "EMAIL_LINK_SECRET" "${EMAIL_LINK_SECRET}"
  set_env_var "${UPSTREAM_DIR}/api/.env" "FRONTEND_URL" "${WEB_URL}"
  set_env_var "${UPSTREAM_DIR}/api/.env" "APP_PUBLIC_URL" "${WEB_URL}"
  set_env_var "${UPSTREAM_DIR}/api/.env" "API_PUBLIC_URL" "${API_URL}"
  set_env_var "${UPSTREAM_DIR}/api/.env" "USE_SMS_QUEUE" "true"
  set_env_var "${UPSTREAM_DIR}/api/.env" "REDIS_URL" "redis://textbee-redis:6379"
  set_env_var "${UPSTREAM_DIR}/api/.env" "TRUSTED_PROXY" "cloudflare"
  set_env_var "${UPSTREAM_DIR}/api/.env" "TRUSTED_PROXY_HOPS" "1"
  echo "Criado ${UPSTREAM_DIR}/api/.env."
else
  echo "Mantendo ${UPSTREAM_DIR}/api/.env existente."
fi

if [[ ! -f "${UPSTREAM_DIR}/web/.env" ]]; then
  cp "${UPSTREAM_DIR}/web/.env.example" "${UPSTREAM_DIR}/web/.env"
  set_env_var "${UPSTREAM_DIR}/web/.env" "NEXT_PUBLIC_SITE_URL" "${WEB_URL}"
  set_env_var "${UPSTREAM_DIR}/web/.env" "NEXT_PUBLIC_API_BASE_URL" "${API_URL}/api/v1"
  set_env_var "${UPSTREAM_DIR}/web/.env" "NEXTAUTH_URL" "${WEB_URL}"
  set_env_var "${UPSTREAM_DIR}/web/.env" "NEXTAUTH_SECRET" "${NEXTAUTH_SECRET}"
  echo "Criado ${UPSTREAM_DIR}/web/.env."
else
  echo "Mantendo ${UPSTREAM_DIR}/web/.env existente."
fi

if [[ ! -f "${UPSTREAM_DIR}/docker-compose.override.yaml" ]]; then
  cat > "${UPSTREAM_DIR}/docker-compose.override.yaml" <<YAML
services:
  textbee-web:
    ports: !override
      - "\${TEXTBEE_WEB_PORT:-${WEB_PORT}}:3000"
YAML
  echo "Criado ${UPSTREAM_DIR}/docker-compose.override.yaml (textbee-web na porta ${WEB_PORT} para evitar conflito com Next.js na 3000)."
fi

cat <<EOF

Provisionamento base do TextBee concluído em:
  ${UPSTREAM_DIR}

Próximos passos manuais obrigatórios:
  1. Preencha as credenciais do Firebase (FCM) em:
       ${UPSTREAM_DIR}/api/.env
     (FIREBASE_PROJECT_ID, FIREBASE_PRIVATE_KEY_ID, FIREBASE_PRIVATE_KEY,
      FIREBASE_CLIENT_EMAIL, FIREBASE_CLIENT_ID, FIREBASE_CLIENT_C509_CERT_URL)
  2. Suba os containers:
       cd ${UPSTREAM_DIR} && docker compose up -d --build
  3. Exponha a API (porta 3001) via Cloudflare Tunnel com HTTPS e configure
     TEXTBEE_API_URL e TEXTBEE_API_KEY no Cloudflare Worker.

Consulte infra/textbee/README.md para detalhes completos.
EOF
