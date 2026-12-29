import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// `vite dev` cannot run the serverless functions in api/, so in development
// /api is proxied to a deployed copy. Override with API_ORIGIN=... if needed.
const apiOrigin = process.env.API_ORIGIN ?? 'https://deal-triage-gamma.vercel.app';

export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': { target: apiOrigin, changeOrigin: true } } },
  test: { include: ['src/**/*.test.ts', 'api/**/*.test.ts'] },
});
