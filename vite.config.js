import { defineConfig } from 'vite';

export default defineConfig({
  base: process.env.GITHUB_ACTIONS ? '/3D-Solar-System/' : '/',
  server: {
    open: true,
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        // Keep Three.js in its own long-cacheable chunk.
        manualChunks: { three: ['three'] },
      },
    },
  },
});
