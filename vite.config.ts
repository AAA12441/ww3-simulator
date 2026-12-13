import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// GitHub Pages では https://<ユーザー>.github.io/ww3-simulator/ に置くので base を合わせる
export default defineConfig({
  base: process.env.BASE_PATH ?? './',
  plugins: [preact()],
  worker: { format: 'es' },
  build: { target: 'es2020', chunkSizeWarningLimit: 3000 },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 600000 },
} as never);
