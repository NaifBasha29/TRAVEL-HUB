import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ command, mode }) => {
  // Enable self-signed HTTPS only for `npm run dev` (so LAN phone testing supports geolocation).
  // Keep `npm run preview` plain HTTP and `npm run build` clean static output.
  const isDevServer =
    command === 'serve'
    && mode === 'development'
    && process.env.npm_lifecycle_event !== 'preview';

  return {
    base: '/',
    plugins: [
      ...(isDevServer ? [basicSsl()] : []),
      VitePWA({
        registerType: 'prompt',
        injectRegister: null,
        devOptions: {
          enabled: false,
        },
        manifest: {
          name: 'TransportHub — Chennai Journey Companion',
          short_name: 'TransportHub',
          description: 'Free, open-source public transit companion for daily commuters in Chennai, India.',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          background_color: '#f8fafc',
          theme_color: '#2563eb',
          icons: [
            {
              src: '/icons/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icons/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icons/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{html,js,css,svg,png,woff2,webmanifest}'],
          globIgnores: ['**/maplibre-gl*', '**/data/**'],
          navigateFallback: null,
          cleanupOutdatedCaches: true,
          runtimeCaching: [
            {
              urlPattern: ({ request }) => request.mode === 'navigate',
              handler: 'NetworkFirst',
              options: {
                cacheName: 'html-nav',
                networkTimeoutSeconds: 3,
                expiration: {
                  maxEntries: 3,
                },
              },
            },
            {
              urlPattern: ({ url }) =>
                url.pathname.startsWith('/data/') && url.pathname.endsWith('.json'),
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'transit-data-v1',
                expiration: {
                  maxEntries: 6,
                  maxAgeSeconds: 30 * 24 * 60 * 60,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
          ],
        },
      }),
    ],
    build: {
      outDir: 'dist',
      target: 'es2022',
    },
    worker: {
      format: 'es',
    },
  };
});
