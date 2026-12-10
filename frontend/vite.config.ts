import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// A build for another deployment than production (the Docker build passes
// VITE_KARPUL_ENVIRONMENT, see lib/environment.ts) installs under its own
// name, so "Karpul Staging" on a home screen is not mistaken for the real one.
const deployment = (process.env.VITE_KARPUL_ENVIRONMENT ?? '').trim().toLowerCase()
const appName =
  deployment && deployment !== 'production'
    ? `Karpul ${deployment.charAt(0).toUpperCase()}${deployment.slice(1)}`
    : 'Karpul'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Installable app: the manifest below, and a Workbox service worker that
    // precaches the built shell (index.html, the hashed bundles, the fonts and
    // the icons) so the board opens offline and starts instantly on a phone.
    // The API is never cached: /api stays live, and the socket is not a fetch.
    VitePWA({
      // lib/pwa.ts registers the worker and turns "a new build is waiting" into
      // a toast instead of reloading under the user's fingers.
      registerType: 'prompt',
      injectRegister: null,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: appName,
        short_name: appName,
        description: 'Community carpooling: who is driving, who is riding along.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f2f2f7',
        theme_color: '#f2f2f7',
        lang: 'en',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Push notifications: the handlers live in public/push-sw.js and are
        // pulled into the generated worker (lib/push.ts subscribes).
        importScripts: ['push-sw.js'],
        // Navigations fall back to the shell, except the backend's own pages:
        // the API, the OpenAPI docs and the schema are served by FastAPI.
        navigateFallbackDenylist: [/^\/api\//, /^\/docs/, /^\/redoc/, /^\/openapi\.json/],
        cleanupOutdatedCaches: true,
        // Nothing else under /api is cached, but a profile photo's address
        // changes with the picture (routers/photos.py), so it can be kept for
        // good and an installed app shows faces offline.
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/api/avatars/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'karpul-photos',
              expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 90 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Map tiles (components/MapView.tsx), from whichever tile server
            // /api/map/config names: the commute's few hundred tiles are
            // kept, so an installed app still shows its maps offline. Never
            // anything under /api.
            urlPattern: ({ url, request }) =>
              request.destination === 'image' && !url.pathname.startsWith('/api/') && /\/\d+\/\d+\/\d+(@2x)?\.(png|jpe?g|webp)$/.test(url.pathname),
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'karpul-tiles',
              expiration: { maxEntries: 500, maxAgeSeconds: 60 * 60 * 24 * 30 },
              // Another origin's tiles are opaque (status 0) to the worker.
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
        // A build the user applies must take over the open page at once, or a
        // page the previous worker never controlled (the first visit) would see
        // no controller change and never reload (lib/pwa.ts).
        clientsClaim: true,
      },
    }),
  ],
  server: {
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY ?? 'http://localhost:8000',
        changeOrigin: true,
        // /api/ws is the live-updates socket.
        ws: true,
      },
    },
  },
})
