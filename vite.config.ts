import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// The app is served from https://<user>.github.io/degree-planner/, so every URL starts with /degree-planner/.
export default defineConfig({
  base: '/degree-planner/',
  plugins: [
    react(),
    // Makes it installable ("Add to Home Screen") and work offline: a service worker caches the built app.
    // registerType 'prompt': when a new version is deployed, the app shows "Update available" instead of
    // reloading under you (see src/ui/UpdateBanner.tsx).
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon-32.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'Degree Planner',
        short_name: 'Degree Plan',
        description: 'Plan your Mechanical Engineering terms: prerequisites, timetable clashes and graduation date.',
        theme_color: '#1f2a44',
        background_color: '#11151f',
        display: 'standalone',
        start_url: '/degree-planner/',
        scope: '/degree-planner/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,json}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024, // the graph layout engine is ~1.5 MB
        navigateFallback: '/degree-planner/index.html',
      },
    }),
  ],
  server: { port: 5173 },
  test: { include: ['tests/**/*.test.ts'] },
} as never);
