import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  _electron as electron,
  expect,
  test as base,
  type ElectronApplication,
  type Page,
} from '@playwright/test'

export interface TaskFixtures {
  userDataDir: string
  launch: () => Promise<{ app: ElectronApplication; page: Page }>
}

export const test = base.extend<TaskFixtures>({
  // eslint-disable-next-line no-empty-pattern -- signature imposée par Playwright
  userDataDir: async ({}, use) => {
    const directory = mkdtempSync(join(tmpdir(), 'task-e2e-'))
    await use(directory)
    rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  },
  launch: async ({ userDataDir }, use) => {
    const launched: ElectronApplication[] = []
    await use(async () => {
      const { ELECTRON_RUN_AS_NODE: _ignored, ...env } = process.env
      const app = await electron.launch({
        args: ['.'],
        env: {
          ...env,
          TASK_USER_DATA_DIR: userDataDir,
          TASK_HIDDEN_WINDOW: process.env.TASK_E2E_SHOW_WINDOW === '1' ? '0' : '1',
        },
        colorScheme: null,
      })
      launched.push(app)
      const page = await app.firstWindow()
      await page.waitForLoadState('domcontentloaded')
      return { app, page }
    })
    await Promise.all(launched.map((app) => app.close().catch(() => undefined)))
  },
})

export { expect }
