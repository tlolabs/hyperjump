import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { shareMetadata } from './hosting.ts';

export default defineConfig({
  base: './',
  publicDir: fileURLToPath(new URL('../packaging/web', import.meta.url)),
  plugins: [{
    name: 'hyper-jump-preview',
    transformIndexHtml(html) {
      return shareMetadata(html, process.env.HYPER_JUMP_PUBLIC_URL);
    },
    generateBundle() {
      // This package omits the upstream MIT text from its npm files.
      const fileName = 'REACT-THREE-FIBER-LICENSE.txt';
      this.emitFile({ type: 'asset', fileName, source: readFileSync(new URL(fileName, import.meta.url)) });
    },
  }],
  server: {
    // The browser and desktop builds share the MP3 files in the repository root.
    fs: { allow: [fileURLToPath(new URL('..', import.meta.url))] },
  },
  build: {
    license: { fileName: 'THIRD-PARTY-LICENSES.txt' },
    chunkSizeWarningLimit: 1000,
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: 'three', test: /[\\/]node_modules[\\/]three[\\/]/ }] },
      },
    },
  },
});
