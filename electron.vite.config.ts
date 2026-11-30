import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

/**
 * Règle de bundling (cf. docs/architecture/vue-ensemble.md) :
 * - tout ce qui peut être bundlé est en devDependencies → rien n'est copié dans app.asar/node_modules ;
 * - seules les dépendances natives (SQLCipher en M1) iront en "dependencies".
 */
const sharedAlias = {
  '@shared': resolve('src/shared'),
}

export default defineConfig({
  main: {
    resolve: { alias: sharedAlias },
    build: {
      emptyOutDir: true,
      rolldownOptions: {
        input: {
          index: resolve('src/main/index.ts'),
          'data-service': resolve('src/data/index.ts'),
          'ingestion-parser': resolve('src/ingestion/index.ts'),
        },
      },
    },
  },
  preload: {
    resolve: { alias: sharedAlias },
    build: { emptyOutDir: true },
  },
  renderer: {
    resolve: {
      alias: {
        ...sharedAlias,
        '@renderer': resolve('src/renderer/src'),
      },
    },
    plugins: [react(), tailwindcss()],
    build: {
      emptyOutDir: true,
      minify: true,
      chunkSizeWarningLimit: 700,
    },
  },
})
