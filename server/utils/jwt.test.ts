import { describe, expect, it } from 'vitest';
import { signAuthToken, verifyAuthToken } from './jwt';

describe('JWT auth utilities', () => {
  it('signs and verifies a valid auth token', () => {
    const token = signAuthToken({
      sub: 'usr-admin',
      email: 'admin@insureadvice.co.th',
      role: 'ADMIN',
    });
    const decoded = verifyAuthToken(token);
    expect(decoded).toEqual({
      sub: 'usr-admin',
      email: 'admin@insureadvice.co.th',
      role: 'ADMIN',
    });
  });

  it('returns null for an invalid or tampered token', () => {
    expect(verifyAuthToken('invalid.token.value')).toBeNull();
  });
});
