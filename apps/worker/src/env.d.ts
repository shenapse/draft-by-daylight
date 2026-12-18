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
    /**
     * Admin Worker only (wrangler.admin.jsonc). Cloudflare Access team domain, e.g.
     * `https://<team>.cloudflareaccess.com`, and the Access application's audience tag.
     */
    ACCESS_TEAM_DOMAIN?: string;
    ACCESS_AUD?: string;
    /** Admin Worker, local development only (.dev.vars): skip Access on localhost. */
    ADMIN_DEV_NO_ACCESS?: string;
  }
}
interface Env extends Cloudflare.Env {}
