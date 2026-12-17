const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getHmacKey(secret: string, usages: Array<'sign' | 'verify'>): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usages,
  );
}

/**
 * Constant-time comparison by HMAC-signing both inputs with an ephemeral random key.
 * Prevents timing leaks on secret length or prefix bytes.
 */
export async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const randomKeyBytes = new Uint8Array(32);
  crypto.getRandomValues(randomKeyBytes);
  const key = await crypto.subtle.importKey(
    'raw',
    randomKeyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const [sigA, sigB] = await Promise.all([
    crypto.subtle.sign('HMAC', key, encoder.encode(a)),
    crypto.subtle.sign('HMAC', key, encoder.encode(b)),
  ]);
  const bytesA = new Uint8Array(sigA);
  const bytesB = new Uint8Array(sigB);
  if (bytesA.length !== bytesB.length) return false;
  let diff = 0;
  for (let i = 0; i < bytesA.length; i += 1) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

export async function sha256Hex(data: ArrayBuffer | Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateOtpCode(): string {
  const buf = new Uint32Array(1);
  // Rejection sampling to avoid modulo bias on 6-digit codes
  const limit = Math.floor(0xffffffff / 1_000_000) * 1_000_000;
  let value = 0;
  do {
    crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);
  return String(value % 1_000_000).padStart(6, '0');
}

export function generateReceiptCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  let raw = '';
  for (let i = 0; i < bytes.length; i += 1) {
    raw += alphabet[bytes[i] % alphabet.length];
  }
  return `CHAPA-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

export async function hashOtp(secret: string, challengeId: string, code: string): Promise<string> {
  const key = await getHmacKey(secret, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(`${challengeId}:${code}`));
  return toBase64Url(new Uint8Array(sig));
}

export type TokenPayload =
  | {
      typ: 'admin';
      sub: 'admin';
      iat: number;
      exp: number;
    }
  | {
      typ: 'voter';
      sub: string;
      iat: number;
      exp: number;
    }
  | {
      typ: 'vote_unlock';
      sub: string;
      electionId: string;
      jti: string;
      iat: number;
      exp: number;
    };

export async function signToken(secret: string, payload: TokenPayload): Promise<string> {
  const headerPart = toBase64Url(encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const bodyPart = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const signingInput = `${headerPart}.${bodyPart}`;
  const key = await getHmacKey(secret, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(signingInput));
  return `${signingInput}.${toBase64Url(new Uint8Array(sig))}`;
}

export async function verifyToken<T extends TokenPayload['typ']>(
  secret: string,
  token: string,
  expectedType: T,
): Promise<Extract<TokenPayload, { typ: T }> | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerPart, bodyPart, sigPart] = parts;
  if (!headerPart || !bodyPart || !sigPart) return null;

  try {
    const key = await getHmacKey(secret, ['verify']);
    const ok = await crypto.subtle.verify(
      'HMAC',
      key,
      fromBase64Url(sigPart),
      encoder.encode(`${headerPart}.${bodyPart}`),
    );
    if (!ok) return null;

    const payload = JSON.parse(decoder.decode(fromBase64Url(bodyPart))) as TokenPayload;
    if (payload.typ !== expectedType) return null;
    if (typeof payload.exp !== 'number' || Date.now() > payload.exp) return null;
    return payload as Extract<TokenPayload, { typ: T }>;
  } catch {
    return null;
  }
}
