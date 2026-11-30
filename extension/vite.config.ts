import { copyFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// Builds the Gmail Shield content script as one self-contained file, then copies the manifest and icon beside it.
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'extension/dist',
    emptyOutDir: true,
    lib: { entry: 'extension/src/content.ts', name: 'GloveboxShield', formats: ['iife'], fileName: () => 'content.js' },
  },
  plugins: [
    {
      name: 'copy-extension-files',
      closeBundle() {
        copyFileSync('extension/manifest.json', 'extension/dist/manifest.json');
        copyFileSync('extension/icon-128.png', 'extension/dist/icon-128.png');
      },
    },
  ],
});
