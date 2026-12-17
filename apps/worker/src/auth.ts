// Secrets, ids and hashing helpers.
import { TOKEN_RE } from '@pb/core';

const enc = new TextEncoder();

export function toHex(buf: ArrayBuffer | Uint8Array): string {
  return Array.from(buf instanceof Uint8Array ? buf : new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** SHA-256 of a string, as lowercase hex. */
export async function sha256Hex(s: string): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
}

/** HMAC-SHA256(key, message) as lowercase hex. */
export async function hmacHex(key: string, message: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', k, enc.encode(message)));
}

/** Constant-time comparison of two equal-length hex digests. */
export function digestEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return crypto.subtle.timingSafeEqual(enc.encode(a), enc.encode(b));
}

/** 64 hex chars (256 bits): link and session secrets. */
export function newToken(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}

/** 22 chars of base64url (128 bits): room and result ids. */
export function newId(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(16)));
}

/** 16 chars of base64url (96 bits): participant ids (public within a room). */
export function newParticipantId(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(12)));
}

function base64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Uniform float in [0, 1) from the crypto RNG (for drawing the random plan). */
export function cryptoRng(): number {
  const [a, b] = crypto.getRandomValues(new Uint32Array(2)) as unknown as [number, number];
  // 53 random bits.
  return ((a >>> 5) * 67108864 + (b >>> 6)) / 9007199254740992;
}

/** The bearer token of a request, or null. */
export function bearer(req: Request): string | null {
  const h = req.headers.get('Authorization');
  if (!h) return null;
  const m = /^Bearer\s+(\S+)\s*$/i.exec(h);
  return m ? m[1]! : null;
}

/** A well-formed link token (64 hex chars) from the Authorization header, or null. */
export function linkToken(req: Request): string | null {
  const t = bearer(req);
  return t && TOKEN_RE.test(t) ? t : null;
}
