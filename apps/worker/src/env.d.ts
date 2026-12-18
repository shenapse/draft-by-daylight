declare namespace Cloudflare {
  interface Env {
    DRAFT_ROOM: DurableObjectNamespace<import('./draftRoom').DraftRoom>;
    DB: D1Database;
    TURNSTILE_SITE_KEY: string;
    TURNSTILE_SECRET?: string;
    IP_HASH_SALT?: string;
    /** Static assets (the SPA). Absent in unit tests. */
    ASSETS?: Fetcher;
    /** Per-IP limits (wrangler.jsonc `ratelimits`). Optional: absent → unlimited. */
    CREATE_RATE_LIMITER?: RateLimit;
    JOIN_RATE_LIMITER?: RateLimit;
    AUTH_FAIL_RATE_LIMITER?: RateLimit;
    WS_RATE_LIMITER?: RateLimit;
    SAVE_RATE_LIMITER?: RateLimit;
  }
}
interface Env extends Cloudflare.Env {}
