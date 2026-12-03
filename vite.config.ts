import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const SW_CACHE_VERSION = 'noorpath-layout-v13';

function swCacheBustVersionPlugin(): Plugin {
  let outDir = 'dist';
  return {
    name: 'noorpath-sw-cache-bust-version',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const swPath = path.resolve(outDir, 'sw.js');
      if (!fs.existsSync(swPath)) return;
      const existing = fs.readFileSync(swPath, 'utf8');
      const banner = `// NoorPath SW Cache Version: ${SW_CACHE_VERSION}\n`;
      if (!existing.startsWith(banner)) {
        fs.writeFileSync(swPath, banner + existing, 'utf8');
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      selfDestroying: true,
      injectRegister: false,
      manifest: {
        name: 'NoorPath — คลังอัลกุรอาน ท่องจำ และฮะดีษ',
        short_name: 'NoorPath',
        description:
          'เว็บแอปส่วนตัวสำหรับอ่าน ศึกษา ท่องจำอัลกุรอาน เสียงอ่าน และฮะดีษบน iPad และมือถือ',
        theme_color: '#0F6B53',
        background_color: '#FBF7EE',
        display: 'standalone',
        orientation: 'any',
        start_url: './',
        scope: './',
        lang: 'th',
        icons: [
          {
            src: './icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: './icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: './icons/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
    }),
    swCacheBustVersionPlugin(),
  ],
});
