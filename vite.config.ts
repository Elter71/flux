/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Listen on all interfaces so the app is reachable over Tailscale.
    host: true,
    port: 5180,
    strictPort: true,
    // Allow Tailscale MagicDNS names (e.g. my-mac.tailnet.ts.net).
    allowedHosts: ['.ts.net'],
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
