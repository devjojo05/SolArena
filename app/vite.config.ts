import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  define: { global: 'globalThis' },
  resolve: { alias: { buffer: 'buffer/' } },
  optimizeDeps: { include: ['buffer'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200, sourcemap: false },
  server: { port: 5173 },
});
