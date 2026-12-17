import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { readFileSync } from 'node:fs'
import { VitePWA } from 'vite-plugin-pwa'
import { FORCE_UPDATE_EPOCH } from './src/lib/forceUpdate.ts'

// A build for another deployment than production (the Docker build passes
// VITE_KARPUL_ENVIRONMENT, see lib/environment.ts) installs under its own
// name, so "Karpul Staging" on a home screen is not mistaken for the real one.
const deployment = (process.env.VITE_KARPUL_ENVIRONMENT ?? '').trim().toLowerCase()
const appName =
  deployment && deployment !== 'production'
    ? `Karpul ${deployment.charAt(0).toUpperCase()}${deployment.slice(1)}`
    : 'Karpul'

// The worker's half of forcing old pages onto a new build
// (src/sw/force-update-sw.js), emitted with the epoch it must hold pages to.
// sw.js imports it with the epoch in the address, so raising the epoch always
// changes the worker and the browser fetches the script afresh.
const forceUpdateScript = `force-update-sw.js?epoch=${FORCE_UPDATE_EPOCH}`
const forceUpdate: Plugin = {
  name: 'karpul-force-update',
  apply: 'build',
  generateBundle() {
    const body = readFileSync(new URL('./src/sw/force-update-sw.js', import.meta.url), 'utf8')
    this.emitFile({
      type: 'asset',
      fileName: 'force-update-sw.js',
      source: `self.KARPUL_FORCE_EPOCH = ${FORCE_UPDATE_EPOCH}\n${body}`,
    })
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    forceUpdate,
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
        // An old page that will not take a new build is made to
        // (src/sw/force-update-sw.js, lib/forceUpdate.ts).
        importScripts: ['push-sw.js', forceUpdateScript],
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
