import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// One Worker serves both the SPA (static assets + SPA fallback) and /api/*.
// NO_CF=1 disables the Cloudflare plugin and proxies /api (incl. WebSockets) to a separately
// running `wrangler dev` (default http://localhost:8787, override with API_TARGET).
const workerConfig = fileURLToPath(new URL('../worker/wrangler.jsonc', import.meta.url));
const useCf = process.env.NO_CF !== '1' && existsSync(workerConfig);
const apiTarget = process.env.API_TARGET ?? 'http://localhost:8787';
const proxy = { '/api': { target: apiTarget, ws: true, changeOrigin: true } };

export default defineConfig({
  plugins: [react(), tailwindcss(), ...(useCf ? [cloudflare({ configPath: '../worker/wrangler.jsonc' })] : [])],
  // Font pieces stay separate files: each is fetched only when a page uses its characters.
  build: { assetsInlineLimit: (file) => (file.endsWith('.woff2') || file.endsWith('.woff') ? false : undefined) },
  server: useCf ? {} : { proxy },
  preview: useCf ? {} : { proxy },
});
