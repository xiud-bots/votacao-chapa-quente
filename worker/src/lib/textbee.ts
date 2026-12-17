import type { AppEnv } from '../types';

export interface SmsDispatchResult {
  delivered: boolean;
  provider: 'textbee' | 'dev_debug';
  debugCode?: string;
}

export async function sendVerificationSms(
  env: AppEnv,
  phoneE164: string,
  code: string,
  contextLabel: string,
  idempotencyKey: string,
): Promise<SmsDispatchResult> {
  const baseUrl = (env.TEXTBEE_API_URL ?? '').trim().replace(/\/+$/, '');
  const apiKey = (env.TEXTBEE_API_KEY ?? '').trim();
  const deviceId = (env.TEXTBEE_DEVICE_ID ?? '').trim();

  if (!baseUrl || !apiKey) {
    if (env.DEV_OTP_DEBUG === 'true' && env.ENVIRONMENT !== 'production') {
      console.log(
        JSON.stringify({
          event: 'otp_dev_debug',
          contextLabel,
          phoneLast4: phoneE164.slice(-4),
        }),
      );
      return {
        delivered: true,
        provider: 'dev_debug',
        debugCode: code,
      };
    }

    throw new Error(
      'TextBee não configurado no Worker (TEXTBEE_API_URL e TEXTBEE_API_KEY são obrigatórios).',
    );
  }

  const endpoint = deviceId
    ? `${baseUrl}/api/v1/gateway/devices/${encodeURIComponent(deviceId)}/send-sms`
    : `${baseUrl}/api/v1/gateway/send-sms`;

  const message = `Chapa Quente (${contextLabel}): seu codigo de verificacao e ${code}. Valido por 5 minutos. Nao compartilhe.`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify({
      recipients: [phoneE164],
      message,
    }),
  });

  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    console.error(
      JSON.stringify({
        event: 'textbee_send_failed',
        status: res.status,
        bodyPreview: bodyText.slice(0, 300),
      }),
    );
    throw new Error(`Falha ao enviar SMS pelo TextBee (HTTP ${res.status}).`);
  }

  return {
    delivered: true,
    provider: 'textbee',
  };
}
