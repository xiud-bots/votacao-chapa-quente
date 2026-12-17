/**
 * Normalizes phone numbers to E.164 format.
 * Supports Brazilian numbers with or without +55 (10 or 11 local digits)
 * as well as explicit international +E.164 numbers.
 */
export function normalizePhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hasPlus = trimmed.startsWith('+');
  let digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;

  if (hasPlus) {
    if (digits.length < 8 || digits.length > 15) return null;
    return `+${digits}`;
  }

  // Strip leading trunk 0 common in Brazilian dialing (e.g. 011999999999)
  if (digits.length === 12 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  // Brazilian 10-digit (landline) or 11-digit (mobile) local number
  if (digits.length === 10 || digits.length === 11) {
    return `+55${digits}`;
  }

  // Already includes country code 55 without '+'
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
    return `+${digits}`;
  }

  if (digits.length >= 8 && digits.length <= 15) {
    return `+${digits}`;
  }

  return null;
}

export function maskPhone(phoneE164: string): string {
  if (phoneE164.length <= 6) return '***';
  const prefix = phoneE164.slice(0, 5);
  const suffix = phoneE164.slice(-4);
  return `${prefix}****${suffix}`;
}

export function parsePhoneList(input: string | string[]): {
  valid: string[];
  invalid: string[];
} {
  const rawItems = Array.isArray(input)
    ? input
    : input
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);

  const validSet = new Set<string>();
  const invalid: string[] = [];

  for (const item of rawItems) {
    const normalized = normalizePhone(item);
    if (normalized) {
      validSet.add(normalized);
    } else if (item.trim()) {
      invalid.push(item.trim());
    }
  }

  return { valid: Array.from(validSet), invalid };
}
