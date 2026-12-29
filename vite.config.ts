import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Injeta automaticamente no dist/sw.js a lista de chunks core com hash referenciados
 * no index.html + telas principais de boot e calcula uma versão determinística por build,
 * preservando integralmente o Service Worker customizado de lembretes e push.
 */
function pwaPrecacheManifestPlugin(): Plugin {
  return {
    name: 'meutreino-pwa-precache-manifest',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve(__dirname, 'dist');
      const indexHtmlPath = path.join(distDir, 'index.html');
      const swPath = path.join(distDir, 'sw.js');

      if (!fs.existsSync(indexHtmlPath) || !fs.existsSync(swPath)) {
        return;
      }

      const indexHtml = fs.readFileSync(indexHtmlPath, 'utf8');
      const assetUrls = new Set<string>();

      // Extrai scripts, modulepreload e stylesheets essenciais gerados no index.html
      const assetRefRegex = /(?:src|href)=["'](\/assets\/[^"']+)["']/g;
      let match: RegExpExecArray | null;
      while ((match = assetRefRegex.exec(indexHtml)) !== null) {
        assetUrls.add(match[1]);
      }

      // Garante também pré-cache dos chunks leves de idioma padrão e das 2 telas iniciais
      const assetsDir = path.join(distDir, 'assets');
      if (fs.existsSync(assetsDir)) {
        const corePrefixes = ['locale-pt-', 'HomeView-', 'WorkoutListView-', 'ActiveWorkoutView-'];
        for (const filename of fs.readdirSync(assetsDir)) {
          if (corePrefixes.some((prefix) => filename.startsWith(prefix)) && filename.endsWith('.js')) {
            assetUrls.add(`/assets/${filename}`);
          }
        }
      }

      const sortedAssets = Array.from(assetUrls).sort();
      const buildHash = crypto
        .createHash('sha256')
        .update(indexHtml)
        .update(sortedAssets.join('\n'))
        .digest('hex')
        .slice(0, 10);

      let swSource = fs.readFileSync(swPath, 'utf8');
      swSource = swSource.replace(
        /const SW_VERSION = '[^']+';/,
        `const SW_VERSION = 'meutreino-sw-${buildHash}';`
      );
      swSource = swSource.replace(
        /const BUILD_PRECACHE_ASSETS = \[[^\]]*\];/,
        `const BUILD_PRECACHE_ASSETS = ${JSON.stringify(sortedAssets)};`
      );

      fs.writeFileSync(swPath, swSource, 'utf8');
    },
  };
}

export default defineConfig(({ command }) => {
  return {
    plugins: [react(), tailwindcss(), pwaPrecacheManifestPlugin()],
    define:
      command === 'build'
        ? {
            'process.env.NODE_ENV': JSON.stringify('production'),
          }
        : undefined,
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
        'react': path.resolve(__dirname, 'node_modules/react'),
        'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
        'html2canvas': path.resolve(__dirname, 'src/utils/emptyModule.ts'),
        'canvg': path.resolve(__dirname, 'src/utils/emptyModule.ts'),
        'dompurify': path.resolve(__dirname, 'src/utils/emptyModule.ts'),
      },
    },
    build: {
      chunkSizeWarningLimit: 750,
      rollupOptions: {
        output: {
          manualChunks(id) {
            const normalizedId = id.replace(/\\/g, '/');
            if (normalizedId.includes('/src/utils/i18nLocales/pt')) {
              return 'locale-pt';
            }
            if (normalizedId.includes('/src/utils/i18nLocales/en')) {
              return 'locale-en';
            }
            if (normalizedId.includes('/src/utils/i18nLocales/es')) {
              return 'locale-es';
            }
            if (normalizedId.includes('node_modules')) {
              if (normalizedId.includes('/@firebase/auth') || normalizedId.includes('/firebase/auth')) {
                return 'vendor-firebase-auth';
              }
              if (normalizedId.includes('/@firebase/firestore') || normalizedId.includes('/firebase/firestore')) {
                return 'vendor-firebase-firestore';
              }
              if (normalizedId.includes('/firebase/') || normalizedId.includes('/@firebase/')) {
                return 'vendor-firebase-core';
              }
              if (
                normalizedId.includes('/react/') ||
                normalizedId.includes('/react-dom/') ||
                normalizedId.includes('/scheduler/')
              ) {
                return 'vendor-react';
              }
            }
          },
        },
      },
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'lucide-react',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
        'jspdf',
      ],
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
