import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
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
