import { sha256Hex } from './crypto';
import type { AssetRow } from '../types';

const CHUNK_SIZE_BYTES = 192 * 1024; // 192 KB raw -> ~256 KB base64 (safe within D1 row limits)
const MAX_PHOTO_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_PDF_BYTES = 8 * 1024 * 1024; // 8 MB

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, i + step);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function decodeBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function detectImageMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

function isPdfSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d // -
  );
}

function sanitizeFilename(name: string, fallback: string): string {
  const clean = name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
  return clean || fallback;
}

export async function storeUploadedAsset(
  db: D1Database,
  file: File,
  kind: 'photo' | 'proposal_pdf',
): Promise<string> {
  const maxBytes = kind === 'photo' ? MAX_PHOTO_BYTES : MAX_PDF_BYTES;
  if (file.size <= 0 || file.size > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(
      kind === 'photo'
        ? `Foto deve ter entre 1 byte e ${limitMb} MB.`
        : `PDF de propostas deve ter entre 1 byte e ${limitMb} MB.`,
    );
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  let verifiedMime: string;
  if (kind === 'photo') {
    const detected = detectImageMime(bytes);
    if (!detected || !ALLOWED_IMAGE_MIME.has(detected)) {
      throw new Error('Formato de foto inválido. Envie PNG, JPG ou WebP.');
    }
    verifiedMime = detected;
  } else {
    if (!isPdfSignature(bytes)) {
      throw new Error('Arquivo de propostas inválido. Envie um documento PDF válido.');
    }
    verifiedMime = 'application/pdf';
  }

  const assetId = crypto.randomUUID();
  const hash = await sha256Hex(bytes);
  const now = Date.now();
  const filename = sanitizeFilename(
    file.name,
    kind === 'photo' ? `${assetId}.jpg` : `${assetId}.pdf`,
  );

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO assets (id, kind, mime_type, filename, size_bytes, sha256, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(assetId, kind, verifiedMime, filename, bytes.length, hash, now),
  ];

  let chunkIndex = 0;
  for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE_BYTES) {
    const slice = bytes.subarray(offset, Math.min(offset + CHUNK_SIZE_BYTES, bytes.length));
    statements.push(
      db
        .prepare(
          `INSERT INTO asset_chunks (asset_id, chunk_index, data_base64)
           VALUES (?, ?, ?)`,
        )
        .bind(assetId, chunkIndex, encodeBase64(slice)),
    );
    chunkIndex += 1;
  }

  await db.batch(statements);
  return assetId;
}

export async function loadAsset(
  db: D1Database,
  assetId: string,
): Promise<{ meta: AssetRow; data: Uint8Array } | null> {
  const meta = await db
    .prepare(
      `SELECT id, kind, mime_type, filename, size_bytes, sha256, created_at
       FROM assets WHERE id = ?`,
    )
    .bind(assetId)
    .first<AssetRow>();

  if (!meta) return null;

  const chunksResult = await db
    .prepare(
      `SELECT chunk_index, data_base64
       FROM asset_chunks
       WHERE asset_id = ?
       ORDER BY chunk_index ASC`,
    )
    .bind(assetId)
    .all<{ chunk_index: number; data_base64: string }>();

  const chunks = chunksResult.results ?? [];
  const decodedChunks = chunks.map((chunk) => decodeBase64(chunk.data_base64));
  const totalLen = decodedChunks.reduce((acc, c) => acc + c.length, 0);
  const output = new Uint8Array(totalLen);
  let cursor = 0;
  for (const part of decodedChunks) {
    output.set(part, cursor);
    cursor += part.length;
  }

  return { meta, data: output };
}
