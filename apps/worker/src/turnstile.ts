// Cloudflare Turnstile server-side verification.

export type TurnstileVerify = (token: string, ip: string | null, secret: string) => Promise<boolean>;

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export const siteverify: TurnstileVerify = async (token, ip, secret) => {
  const form = new FormData();
  form.append('secret', secret);
  form.append('response', token);
  if (ip) form.append('remoteip', ip);
  try {
    const res = await fetch(SITEVERIFY, { method: 'POST', body: form });
    if (!res.ok) return false;
    const body = (await res.json()) as { success?: boolean };
    return body.success === true;
  } catch (e) {
    console.error('turnstile siteverify failed', e);
    return false;
  }
};

/** Tests replace `verify` so that no request leaves the test runtime. */
export const turnstile: { verify: TurnstileVerify } = { verify: siteverify };

/** Fails closed: without a configured secret nothing passes. */
export async function verifyTurnstile(env: Env, token: string, ip: string | null): Promise<boolean> {
  if (!env.TURNSTILE_SECRET || !token) return false;
  return turnstile.verify(token, ip, env.TURNSTILE_SECRET);
}
