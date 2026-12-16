import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { resolve } from 'path';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

function getBuildSerial() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const yy = String(now.getFullYear()).slice(-2);
  const mm = pad(now.getMonth() + 1);
  const dd = pad(now.getDate());
  const hh = pad(now.getHours());
  const min = pad(now.getMinutes());
  return `${yy}${mm}${dd} ${hh}:${min}`;
}

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(`iAc ${pkg.version} v03`),
    __BUILD_SERIAL__: JSON.stringify(getBuildSerial())
  },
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
