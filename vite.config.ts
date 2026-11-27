import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Relative base so the same build works on Firebase Hosting (served at /)
// and on GitHub Pages (served under /<repo>/).
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'es2022',
    sourcemap: true,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
    // DOM-dependent suites opt in with a `// @vitest-environment jsdom` header.
    testTimeout: 60_000,
  },
});
