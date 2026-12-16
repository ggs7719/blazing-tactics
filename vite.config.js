import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        rig: resolve(__dirname, 'rig-demo.html')
      }
    }
  },
  server: {
    port: 5173,
    open: false
  }
});
