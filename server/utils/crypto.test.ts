import { describe, expect, it } from 'vitest';
import { computeContentHash, hmacIdentifier, maskThaiId } from './crypto';

describe('server crypto utilities', () => {
  it('masks Thai national IDs safely', () => {
    expect(maskThaiId('1100501234567')).toBe('x-xxxx-xxxxx-45-67');
    expect(maskThaiId('1-1005-01234-56-7')).toBe('x-xxxx-xxxxx-45-67');
    expect(maskThaiId('123')).toBe('xxxx-xxxx-xxxx');
  });

  it('produces deterministic HMAC-SHA256 regardless of case or whitespace', () => {
    const key = 'test-secret-key';
    expect(hmacIdentifier('  User@Example.COM ', key)).toBe(hmacIdentifier('user@example.com', key));
    expect(hmacIdentifier('user@example.com', key)).not.toBe(hmacIdentifier('user@example.com', 'other-key'));
  });

  it('computes deterministic contentHash independent of recipient/attachment order', () => {
    const hashA = computeContentHash({
      version: 1,
      to: ['b@example.com', 'a@example.com'],
      cc: ['d@example.com', 'c@example.com'],
      subject: '  Quotation ',
      body: 'Hello  ',
      attachments: [
        { name: 'b.pdf', sha256: '222', sizeKb: 10 },
        { name: 'a.pdf', sha256: '111', sizeKb: 20 },
      ],
    });
    const hashB = computeContentHash({
      version: 1,
      to: ['a@example.com', 'b@example.com'],
      cc: ['c@example.com', 'd@example.com'],
      subject: 'Quotation',
      body: 'Hello',
      attachments: [
        { name: 'a.pdf', sha256: '111', sizeKb: 20 },
        { name: 'b.pdf', sha256: '222', sizeKb: 10 },
      ],
    });
    expect(hashA).toBe(hashB);
  });
});
