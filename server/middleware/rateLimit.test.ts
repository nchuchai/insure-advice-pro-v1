import { describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import { createRateLimiter } from './rateLimit';

function createMockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: unknown = null;
  const res = {
    setHeader: (k: string, v: string) => {
      headers[k] = v;
    },
    status: (code: number) => {
      statusCode = code;
      return res;
    },
    json: (payload: unknown) => {
      body = payload;
      return res;
    },
  } as unknown as Response;
  return { res, getStatus: () => statusCode, getBody: () => body, headers };
}

describe('rateLimit middleware', () => {
  it('allows requests within the limit and blocks excess requests with 429', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 2 });
    const req = { ip: '127.0.0.1', socket: { remoteAddress: '127.0.0.1' } } as unknown as Request;
    const next = vi.fn() as unknown as NextFunction;

    const r1 = createMockRes();
    limiter(req, r1.res, next);
    expect(next).toHaveBeenCalledTimes(1);

    const r2 = createMockRes();
    limiter(req, r2.res, next);
    expect(next).toHaveBeenCalledTimes(2);

    const r3 = createMockRes();
    limiter(req, r3.res, next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(r3.getStatus()).toBe(429);
    expect(r3.headers['Retry-After']).toBeDefined();
  });
});
