import crypto from 'node:crypto';

export function hmacIdentifier(value: string, encryptionKey: string): string {
  return crypto.createHmac('sha256', encryptionKey).update(value.trim().toLowerCase()).digest('hex');
}

export function maskThaiId(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 4) return 'xxxx-xxxx-xxxx';
  return `x-xxxx-xxxxx-${digits.slice(-4, -2)}-${digits.slice(-2)}`;
}

export function computeContentHash(draft: {
  to: string[];
  cc: string[];
  subject: string;
  body: string;
  attachments: Array<{ name: string; sha256: string; sizeKb: number }>;
  version: number;
}): string {
  const canonical = JSON.stringify({
    version: draft.version,
    to: [...draft.to].sort(),
    cc: [...draft.cc].sort(),
    subject: draft.subject.trim(),
    body: draft.body.trim(),
    attachments: draft.attachments.map((a) => `${a.name}:${a.sha256}`).sort(),
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}
