export type AppEnv = Omit<
  Cloudflare.Env,
  'ENVIRONMENT' | 'CORS_ORIGIN' | 'TEXTBEE_API_URL' | 'TEXTBEE_DEVICE_ID' | 'DEV_OTP_DEBUG'
> & {
  ENVIRONMENT?: string;
  CORS_ORIGIN?: string;
  TEXTBEE_API_URL?: string;
  TEXTBEE_DEVICE_ID?: string;
  DEV_OTP_DEBUG?: string;
  ADMIN_ACCESS_KEY?: string;
  SESSION_SECRET?: string;
  TEXTBEE_API_KEY?: string;
};

export type ElectionPhase = 'upcoming' | 'open' | 'closed';

export interface ElectionRow {
  id: string;
  title: string;
  description: string;
  starts_at: number;
  ends_at: number;
  created_at: number;
  updated_at: number;
}

export interface CandidateRow {
  id: string;
  election_id: string;
  number: string;
  name: string;
  party_or_slate: string;
  bio: string;
  photo_asset_id: string;
  proposal_pdf_asset_id: string;
  created_at: number;
}

export interface AssetRow {
  id: string;
  kind: 'photo' | 'proposal_pdf';
  mime_type: string;
  filename: string;
  size_bytes: number;
  sha256: string;
  created_at: number;
}
