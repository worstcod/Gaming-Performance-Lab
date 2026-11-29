import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

export default defineConfig({
  base: '/Gaming-Performance-Lab/',
  plugins: [react(), tailwindcss()],
  define: {
    'import.meta.env.VITE_WEB_DEMO': JSON.stringify('true'),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@shared': path.resolve(__dirname, 'src/types'),
      '@core': path.resolve(__dirname, 'src/core'),
    },
  },
  build: {
    outDir: 'dist-web',
    emptyOutDir: true,
  },
});
