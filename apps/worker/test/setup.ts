import { applyD1Migrations, env } from 'cloudflare:test';
import { turnstile } from '../src/turnstile';

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

// No request may leave the test runtime: Turnstile passes unless the token is 'fail'.
turnstile.verify = async (token) => token !== 'fail';
