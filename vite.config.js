import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { open: true },
  build: {
    rollupOptions: {
      output: {
        // keep three.js in its own file so app changes don't bust its cache
        manualChunks: { three: ['three'], react: ['react', 'react-dom'] },
      },
    },
    chunkSizeWarningLimit: 700,
  },
});
