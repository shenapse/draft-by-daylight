import path from 'node:path';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-pool-workers';
import { defineConfig } from 'vitest/config';

export default defineConfig(async () => {
  const migrations = await readD1Migrations(path.join(import.meta.dirname, 'migrations'));
  return {
    plugins: [
      cloudflareTest({
        main: './src/index.ts',
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            // Cloudflare's always-pass Turnstile test keys (wrangler.jsonc holds the production site key).
            TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
            TURNSTILE_SECRET: '1x0000000000000000000000000000000AA',
            IP_HASH_SALT: 'test-ip-hash-salt',
          },
          // The real limiters stay bound, but with limits the suite never reaches; limit behaviour
          // is tested with fakes (see test/rateLimit.test.ts).
          ratelimits: {
            CREATE_RATE_LIMITER: { namespace_id: '42001', simple: { limit: 1_000_000, period: 60 } },
            JOIN_RATE_LIMITER: { namespace_id: '42002', simple: { limit: 1_000_000, period: 60 } },
            AUTH_FAIL_RATE_LIMITER: { namespace_id: '42003', simple: { limit: 1_000_000, period: 60 } },
            WS_RATE_LIMITER: { namespace_id: '42004', simple: { limit: 1_000_000, period: 60 } },
            SAVE_RATE_LIMITER: { namespace_id: '42005', simple: { limit: 1_000_000, period: 60 } },
          },
        },
      }),
    ],
    test: {
      setupFiles: ['./test/setup.ts'],
    },
  };
});
