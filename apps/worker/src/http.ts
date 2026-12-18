// Small HTTP helpers shared by the API modules.
import type { Context } from 'hono';
import type { ErrorCode } from '@pb/core';

/** Worker clock (ms). Tests may replace `now` to move past an expiry. */
export const clock = { now: (): number => Date.now() };

/** Seconds a client should wait after a 429 from a per-minute limiter. */
export const RATE_LIMIT_RETRY_S = 60;

export type C = Context<{ Bindings: Env }>;

export const err = (c: C, error: ErrorCode, status: number, extra?: Record<string, unknown>) =>
  c.json({ error, ...extra }, status as 400);

export const rateLimited = (c: C, retryAfterS = RATE_LIMIT_RETRY_S) => {
  c.header('Retry-After', String(retryAfterS));
  return err(c, 'rate_limited', 429);
};

/** Read a JSON body of at most `maxBytes`: the parsed value, or the error response to send. */
export async function jsonBody(c: C, maxBytes: number): Promise<{ value: unknown } | { res: Response }> {
  if (Number(c.req.header('Content-Length') ?? 0) > maxBytes) return { res: err(c, 'bad_request', 413) };
  const buf = await c.req.arrayBuffer();
  if (buf.byteLength > maxBytes) return { res: err(c, 'bad_request', 413) };
  try {
    return { value: JSON.parse(new TextDecoder().decode(buf)) };
  } catch {
    return { res: err(c, 'bad_request', 400) };
  }
}
