import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// The service worker keeps the app itself and pictures. It never touches other answers from the server: the app keeps
// its own copy of the board (store.ts) and shows it only when the server can't be reached.
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // A new version waits until update.ts finds a moment when nothing can be lost.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'House Projects',
        short_name: 'House',
        description: 'Our house projects, in order',
        start_url: '/',
        display: 'standalone',
        background_color: '#dfe7f5',
        theme_color: '#dfe7f5',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/robots\.txt$/],
        // Offline works from the first visit on, not the second.
        clientsClaim: true,
        runtimeCaching: [
          {
            // A picture never changes under its address. offline.ts fills and cleans this one.
            urlPattern: ({ url }) => /^\/api\/pictures\/[0-9a-f]+\/card$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'cards', cacheableResponse: { statuses: [200] } },
          },
          {
            urlPattern: ({ url }) => /^\/api\/pictures\/[0-9a-f]+\/full$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'full', cacheableResponse: { statuses: [200] }, expiration: { maxEntries: 60 } },
          },
        ],
      },
    }),
  ],
  server: { port: 5174, proxy: { '/api': 'http://127.0.0.1:8340' } },
});
