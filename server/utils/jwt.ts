import jwt from 'jsonwebtoken';

export interface AuthTokenPayload {
  sub: string;
  email: string;
  role: string;
}

function getJwtSecret(): string {
  return process.env.JWT_SECRET || process.env.ENCRYPTION_KEY || 'insure-advice-dev-jwt-secret-2026';
}

export function signAuthToken(payload: AuthTokenPayload, expiresIn: string = '12h'): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: expiresIn as jwt.SignOptions['expiresIn'] });
}

export function verifyAuthToken(token: string): AuthTokenPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (typeof decoded === 'string' || !decoded.sub) return null;
    return {
      sub: String(decoded.sub),
      email: String(decoded.email || ''),
      role: String(decoded.role || ''),
    };
  } catch {
    return null;
  }
}
