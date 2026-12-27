import { defineConfig } from 'vitest/config';

// Unit tests of the room's pure logic. Not vite.config.ts: that one starts the Worker.
export default defineConfig({ test: { include: ['test/**/*.test.ts'] } });
