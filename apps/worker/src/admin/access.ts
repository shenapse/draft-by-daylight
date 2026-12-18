// Cloudflare Access in front of the admin Worker. Access signs every request it lets through with
// a JWT (`Cf-Access-Jwt-Assertion`); the Worker verifies it again, so a request that reaches the
// Worker some other way (an Access misconfiguration, a disabled switch) is still refused.
//
// Fails closed: without ACCESS_TEAM_DOMAIN and ACCESS_AUD nothing passes. The only exception is
// local development, with ADMIN_DEV_NO_ACCESS=1 in .dev.vars and a localhost request.

export interface Jwk {
  kid: string;
  kty: string;
  alg?: string;
  n: string;
  e: string;
}

const JWKS_TTL_MS = 3600_000;
const CLOCK_SKEW_S = 60;

/** Tests replace `fetchJwks` so that no request leaves the test runtime. */
export const access = {
  fetchJwks: async (teamDomain: string): Promise<Jwk[]> => {
    const res = await fetch(`${teamDomain}/cdn-cgi/access/certs`);
    if (!res.ok) throw new Error(`Access certs: HTTP ${res.status}`);
    return ((await res.json()) as { keys?: Jwk[] }).keys ?? [];
  },
};

let cache: { domain: string; at: number; keys: Jwk[] } | null = null;

/** Forget cached signing keys (tests; also after an unknown key id, which may mean rotation). */
export function clearJwksCache(): void {
  cache = null;
}

async function keysFor(domain: string, now: number, refresh: boolean): Promise<Jwk[]> {
  if (!refresh && cache && cache.domain === domain && now - cache.at < JWKS_TTL_MS) return cache.keys;
  const keys = await access.fetchJwks(domain);
  cache = { domain, at: now, keys };
  return keys;
}

function b64urlBytes(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

function b64urlJson(s: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(new TextDecoder().decode(b64urlBytes(s))) as unknown;
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export type AccessIdentity = { email: string } | null;

/** Normalize `myteam`, `myteam.cloudflareaccess.com` or a full URL to `https://myteam.cloudflareaccess.com`. */
export function teamOrigin(domain: string): string {
  const d = domain.trim().replace(/\/+$/, '');
  if (/^https:\/\//.test(d)) return d;
  return `https://${d.includes('.') ? d : `${d}.cloudflareaccess.com`}`;
}

/** The verified identity of an Access JWT, or null. */
export async function verifyAccessJwt(jwt: string, teamDomain: string, aud: string, nowMs: number): Promise<AccessIdentity> {
  const parts = jwt.split('.');
  if (parts.length !== 3) return null;
  const [h, p, sig] = parts as [string, string, string];
  const header = b64urlJson(h);
  const payload = b64urlJson(p);
  if (!header || !payload || header.alg !== 'RS256' || typeof header.kid !== 'string') return null;

  const issuer = teamOrigin(teamDomain);
  let keys = await keysFor(issuer, nowMs, false);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    keys = await keysFor(issuer, nowMs, true);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk || jwk.kty !== 'RSA') return null;

  let ok = false;
  try {
    const key = await crypto.subtle.importKey(
      'jwk',
      { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(sig), new TextEncoder().encode(`${h}.${p}`));
  } catch {
    return null;
  }
  if (!ok) return null;

  const now = Math.floor(nowMs / 1000);
  const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!auds.includes(aud)) return null;
  if (payload.iss !== issuer) return null;
  if (typeof payload.exp !== 'number' || payload.exp + CLOCK_SKEW_S < now) return null;
  if (typeof payload.nbf === 'number' && payload.nbf - CLOCK_SKEW_S > now) return null;
  const email = typeof payload.email === 'string' ? payload.email : typeof payload.sub === 'string' ? payload.sub : '';
  return email ? { email } : null;
}

/** Who is making this admin request, or null to refuse it. */
export async function adminIdentity(req: Request, env: Env, nowMs: number): Promise<AccessIdentity> {
  const host = new URL(req.url).hostname;
  if (env.ADMIN_DEV_NO_ACCESS === '1' && (host === 'localhost' || host === '127.0.0.1')) return { email: 'local developer' };
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;
  const jwt = req.headers.get('Cf-Access-Jwt-Assertion');
  if (!jwt) return null;
  try {
    return await verifyAccessJwt(jwt, env.ACCESS_TEAM_DOMAIN, env.ACCESS_AUD, nowMs);
  } catch (e) {
    console.error('Access JWT verification failed', e);
    return null;
  }
}
