import { resolve } from 'node:path';
import { defineConfig } from 'vite';

import { gyawunAddonPlugin } from '@gyawun/addon-sdk/vite';
import { addonManifest } from './src/manifest.ts';

export default defineConfig({
  plugins: [gyawunAddonPlugin(addonManifest)],
  build: {
    emptyOutDir: true,
    lib: {
      entry: resolve(import.meta.dirname, 'src/index.ts'),
      formats: ['iife'],
      name: 'GyawunYtMusicAddon',
      fileName: () => 'main.js',
    },
  },
});
