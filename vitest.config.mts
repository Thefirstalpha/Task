import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Lancer via `npm test` (scripts/vitest.mjs) : corrige la casse du lecteur sous Windows.
export default defineConfig({
  resolve: {
    alias: {
      '@shared': resolve('src/shared'),
      '@renderer': resolve('src/renderer/src'),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: [
            'src/main/**/*.test.ts',
            'src/data/**/*.test.ts',
            'src/ingestion/**/*.test.ts',
            'src/shared/**/*.test.ts',
          ],
        },
      },
      {
        extends: true,
        plugins: [react()],
        test: {
          name: 'renderer',
          environment: 'happy-dom',
          include: ['src/renderer/**/*.test.{ts,tsx}'],
          setupFiles: ['src/renderer/src/test/setup.ts'],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/**/*.d.ts',
        'src/renderer/src/test/**',
        'src/main/index.ts',
        'src/main/menu.ts',
        'src/main/protocol.ts',
        'src/main/window.ts',
        'src/main/theme.ts',
        'src/main/data/data-service.ts',
        'src/preload/index.ts',
        'src/renderer/src/main.tsx',
        'src/data/index.ts',
        'src/data/server.ts',
        'src/ingestion/index.ts',
        'src/ingestion/protocol.ts',
      ],
      reporter: ['text', 'html', 'lcov'],
    },
  },
})
