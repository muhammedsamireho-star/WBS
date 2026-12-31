import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';
import {viteSingleFile} from 'vite-plugin-singlefile';

export default defineConfig(({command}) => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: false,
        includeAssets: ['icon.svg', 'apple-touch-icon.png'],
        manifest: {
          id: '/',
          name: 'WBS Design',
          short_name: 'WBS Design',
          description:
            'WBS Design — Interactive Wellbore Schematic, Completion Design & Directional Survey Engineering Software',
          theme_color: '#0F172A',
          background_color: '#F8FAFC',
          display: 'standalone',
          orientation: 'any',
          scope: '/',
          start_url: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 24 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: ['assets/aistudio/**'],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/__\//],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'classic',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          // Strip unused chat upload attachments copied from public/assets/aistudio
          const unusedUploadDir = path.resolve(distDir, 'assets/aistudio');
          if (fs.existsSync(unusedUploadDir)) {
            fs.rmSync(unusedUploadDir, {recursive: true, force: true});
          }
        },
      },
      {
        name: 'serve-standalone-shell-in-dev',
        apply: 'serve',
        configureServer(server) {
          server.middlewares.use('/__wbs-standalone-shell.html', (_req, res) => {
            const distIndex = path.resolve(__dirname, 'dist/index.html');
            if (!fs.existsSync(distIndex)) {
              res.statusCode = 404;
              res.setHeader('Content-Type', 'text/plain; charset=utf-8');
              res.end('Single-file bundle not built yet.');
              return;
            }
            const html = fs.readFileSync(distIndex, 'utf8');
            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            res.end(html);
          });
        },
      },
      ...(command === 'build'
        ? [
            {
              name: 'escape-inline-script-tags',
              apply: 'build' as const,
              generateBundle(
                _options: unknown,
                bundle: Record<string, {type: string; code?: string}>,
              ) {
                for (const item of Object.values(bundle)) {
                  if (item.type === 'chunk' && typeof item.code === 'string') {
                    item.code = item.code.replace(/<\/(script)/gi, '<\\/$1');
                  }
                }
              },
            },
            viteSingleFile({removeViteModuleLoader: false}),
            {
              name: 'verify-singlefile-inline-script',
              enforce: 'post' as const,
              apply: 'build' as const,
              generateBundle(
                _options: unknown,
                bundle: Record<
                  string,
                  {type: string; source?: string | Uint8Array}
                >,
              ) {
                const htmlAsset = bundle['index.html'];
                if (
                  !htmlAsset ||
                  htmlAsset.type !== 'asset' ||
                  typeof htmlAsset.source !== 'string'
                ) {
                  return;
                }
                const html = htmlAsset.source;
                const modOpenMatch =
                  /<script\b[^>]*\btype=["']module["'][^>]*>/i.exec(html);
                if (!modOpenMatch || modOpenMatch.index === undefined) return;

                const bodyStart = modOpenMatch.index + modOpenMatch[0].length;
                const finalHeadClose = html.lastIndexOf('</head>');
                const searchEnd =
                  finalHeadClose > bodyStart ? finalHeadClose : html.length;
                const lastCloseRel = html
                  .slice(bodyStart, searchEnd)
                  .toLowerCase()
                  .lastIndexOf('</script>');
                if (lastCloseRel < 0) return;

                const bodyEnd = bodyStart + lastCloseRel;
                const scriptBody = html.slice(bodyStart, bodyEnd);
                // Escape any stray case-insensitive </script sequence inside the inlined JS body
                if (/<\/script/i.test(scriptBody)) {
                  const sanitizedBody = scriptBody.replace(
                    /<\/(script)/gi,
                    '<\\/$1',
                  );
                  htmlAsset.source =
                    html.slice(0, bodyStart) +
                    sanitizedBody +
                    html.slice(bodyEnd);
                }
              },
              closeBundle(error?: Error) {
                if (error) return;
                const distIndex = path.resolve(__dirname, 'dist/index.html');
                if (!fs.existsSync(distIndex)) return;
                const html = fs.readFileSync(distIndex, 'utf8');
                const modOpenMatch =
                  /<script\b[^>]*\btype=["']module["'][^>]*>/i.exec(html);
                if (!modOpenMatch || modOpenMatch.index === undefined) return;

                const bodyStart = modOpenMatch.index + modOpenMatch[0].length;
                const finalHeadClose = html.lastIndexOf('</head>');
                const searchEnd =
                  finalHeadClose > bodyStart ? finalHeadClose : html.length;
                const lastCloseRel = html
                  .slice(bodyStart, searchEnd)
                  .toLowerCase()
                  .lastIndexOf('</script>');
                if (lastCloseRel < 0) {
                  throw new Error(
                    'Single-file verification failed: missing closing </script> for inlined module bundle in dist/index.html.',
                  );
                }
                const scriptBody = html.slice(bodyStart, bodyStart + lastCloseRel);
                if (/<\/script/i.test(scriptBody)) {
                  throw new Error(
                    'Single-file verification failed: unescaped </script> detected inside inlined <script type="module"> body in dist/index.html.',
                  );
                }
              },
            },
          ]
        : []),
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
