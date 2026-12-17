# Provisionamento Auto-Hospedado do TextBee (Gateway SMS)

O sistema de votação utiliza uma instância **auto-hospedada do TextBee** (`vernu/textbee`) para enviar os códigos SMS de verificação usando um aparelho Android com chip SIM físico.

## 1. Gerar estrutura e segredos locais

Execute o script de provisionamento:

```bash
chmod +x infra/textbee/setup.sh
TEXTBEE_PUBLIC_WEB_URL="https://sms.odominoapp.win" \
TEXTBEE_PUBLIC_API_URL="https://sms-api.odominoapp.win" \
  ./infra/textbee/setup.sh
```

> Caso ainda vá testar apenas localmente antes de publicar o subdomínio, você pode rodar `./infra/textbee/setup.sh` sem variáveis (usará `http://localhost:3002` para o painel Web e `http://localhost:3001` para a API, evitando conflito com a porta `3000` do Next.js).

O script clona `vernu/textbee` em `infra/textbee/upstream/` (ignorado pelo Git) e cria `.env`, `api/.env` e `web/.env` com segredos criptográficos gerados automaticamente (`MONGO_ROOT_PASS`, `JWT_SECRET`, `EMAIL_LINK_SECRET`, `NEXTAUTH_SECRET`) e `TRUSTED_PROXY=cloudflare`.

---

## 2. Configurações manuais obrigatórias (Firebase + Android)

O TextBee usa **Firebase Cloud Messaging (FCM)** para acordar o aplicativo Android no momento em que o Cloudflare Worker envia um SMS pela API.

1. Acesse o [Firebase Console](https://console.firebase.google.com/) e crie um projeto.
2. Vá em **Configurações do Projeto → Contas de serviço → Gerar nova chave privada** para baixar o arquivo JSON da Service Account.
3. Abra `infra/textbee/upstream/api/.env` e preencha os campos com os valores do JSON baixado:
   - `FIREBASE_PROJECT_ID` (`project_id`)
   - `FIREBASE_PRIVATE_KEY_ID` (`private_key_id`)
   - `FIREBASE_PRIVATE_KEY` (`private_key`, mantendo os `\n` entre aspas duplas: `"-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"`)
   - `FIREBASE_CLIENT_EMAIL` (`client_email`)
   - `FIREBASE_CLIENT_ID` (`client_id`)
   - `FIREBASE_CLIENT_C509_CERT_URL` (`client_x509_cert_url`)
4. **App Android do TextBee**:
   - No mesmo projeto Firebase, registre o app Android (ex: `com.vernu.sms`), baixe o `google-services.json` e faça o build do APK em `infra/textbee/upstream/android` apontando para a URL da sua API self-hosted (conforme documentação oficial do TextBee), ou utilize o APK configurado para a sua instância.
   - Instale no aparelho Android com chip ativo, conceda permissão de **SMS** e desative otimizações agressivas de bateria para o app.

---

## 3. Subir os containers Docker

```bash
cd infra/textbee/upstream
docker compose up -d --build
```

Serviços iniciados:
- **textbee-web**: `http://localhost:3002` (painel web para criar conta, parear dispositivo e gerar API Key — mapeado na `3002` via `docker-compose.override.yaml` para não conflitar com a porta `3000`)
- **textbee-api**: `http://localhost:3001` (endpoint usado pelo Cloudflare Worker: `POST /api/v1/gateway/send-sms`)
- **textbee-db** (MongoDB) e **textbee-redis** (BullMQ)

---

## 4. Expor via Cloudflare Tunnel para o Cloudflare Worker

Como o backend da votação roda na borda da Cloudflare (Cloudflare Workers), ele precisa alcançar o TextBee através de uma URL **HTTPS pública**.

No painel **Cloudflare Zero Trust** (`Networks` → `Tunnels`):
1. Adicione duas rotas de *Public Hostname* no seu túnel (por exemplo, aproveitando a zona `odominoapp.win`):
   - `sms-api.odominoapp.win` → `http://127.0.0.1:3001`
   - `sms.odominoapp.win` → `http://127.0.0.1:3002`
2. Caso utilize um túnel dedicado para este projeto, execute `./infra/cloudflared/run-tunnel.sh` com o token do túnel.

---

## 5. Gerar API Key e conectar ao Worker

1. Acesse `https://sms.odominoapp.win` (ou `http://localhost:3002`), crie seu usuário e pareie o celular Android na aba **Devices**.
   - **Dica (sem servidor SMTP configurado):** caso o painel bloqueie o envio pedindo verificação de e-mail (`MAIL_HOST` vazio em `api/.env`), você pode confirmar o usuário diretamente no MongoDB local da instância auto-hospedada:
     ```bash
     docker exec textbee-db mongosh -u "$MONGO_ROOT_USER" -p "$MONGO_ROOT_PASS" --authenticationDatabase admin textbee \
       --eval 'db.users.updateOne({ email: "SEU_EMAIL" }, { $set: { emailVerifiedAt: new Date(), "onboarding.currentStepId": "first_message" } })'
     ```
2. Copie o **Device ID** (opcional se definir um dispositivo padrão) e gere uma **API Key**.
3. Configure no Cloudflare Worker (`worker/`):
   - Variável `TEXTBEE_API_URL` = `https://sms-api.odominoapp.win`
   - Secret `TEXTBEE_API_KEY` = `<sua-api-key>`
   - Variável `TEXTBEE_DEVICE_ID` = `<id-do-dispositivo>` (opcional; se vazio, usa o dispositivo padrão da conta)
