import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';

const currentDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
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
          const distDir = path.resolve(currentDir, 'dist');
          const srcAssets = path.resolve(currentDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      dedupe: ['react', 'react-dom', 'react-is'],
      alias: {
        '@': path.resolve(currentDir, '.'),
      },
    },
    optimizeDeps: {
      include: ['recharts', 'react-is', 'es-toolkit'],
    },
    build: {
      chunkSizeWarningLimit: 1200,
      commonjsOptions: {
        include: [/node_modules/],
        transformMixedEsModules: true,
      },
      rollupOptions: {
        shimMissingExports: true,
        onwarn(warning, warn) {
          if (
            warning.code === 'CIRCULAR_DEPENDENCY' ||
            warning.code === 'THIS_IS_UNDEFINED' ||
            warning.code === 'MODULE_LEVEL_DIRECTIVE' ||
            warning.code === 'INVALID_ANNOTATION'
          ) {
            return;
          }
          if (
            typeof warning.message === 'string' &&
            (warning.message.includes('recharts') || warning.message.includes('victory-vendor'))
          ) {
            return;
          }
          warn(warning);
        },
        output: {
          manualChunks(id) {
            const normalizedId = id.replace(/\\/g, '/');
            if (!normalizedId.includes('/node_modules/')) {
              return;
            }
            if (
              normalizedId.includes('/node_modules/react/') ||
              normalizedId.includes('/node_modules/react-dom/') ||
              normalizedId.includes('/node_modules/scheduler/')
            ) {
              return 'vendor-react';
            }
            if (
              normalizedId.includes('/node_modules/recharts/') ||
              normalizedId.includes('/node_modules/victory-vendor/') ||
              normalizedId.includes('/node_modules/d3-') ||
              normalizedId.includes('/node_modules/es-toolkit/') ||
              normalizedId.includes('/node_modules/decimal.js-light/') ||
              normalizedId.includes('/node_modules/@reduxjs/toolkit/') ||
              normalizedId.includes('/node_modules/react-redux/') ||
              normalizedId.includes('/node_modules/reselect/') ||
              normalizedId.includes('/node_modules/immer/') ||
              normalizedId.includes('/node_modules/eventemitter3/') ||
              normalizedId.includes('/node_modules/tiny-invariant/') ||
              normalizedId.includes('/node_modules/use-sync-external-store/') ||
              normalizedId.includes('/node_modules/react-is/')
            ) {
              return 'vendor-recharts';
            }
            if (
              normalizedId.includes('/node_modules/firebase/') ||
              normalizedId.includes('/node_modules/@firebase/')
            ) {
              return 'vendor-firebase';
            }
            if (
              normalizedId.includes('/node_modules/motion/') ||
              normalizedId.includes('/node_modules/framer-motion/')
            ) {
              return 'vendor-motion';
            }
            if (normalizedId.includes('/node_modules/lucide-react/')) {
              return 'vendor-icons';
            }
          },
        },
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
