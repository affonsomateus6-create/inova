import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Capacitor carrega os arquivos como file:// no Android, por isso o
  // caminho dos assets precisa ser relativo, não absoluto ("/assets/...")
  base: './',
  build: {
    outDir: 'dist',
  },
});
