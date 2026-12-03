import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { useSettingsStore } from '../../stores/settings'
import { createFakeTaskApi } from '../../test/fake-api'
import SettingsPage from './SettingsPage'

describe('SettingsPage vault exports & privacy toggles', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('déclenche sauvegarde, exports JSON/Markdown et bascule les options de confidentialité', async () => {
    const backupDatabase = vi.fn(() =>
      Promise.resolve({ ok: true as const, filePath: 'C:\\bak.sqlite' }),
    )
    const exportJson = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        filePath: 'C:\\out.json',
        itemCount: 4,
      }),
    )
    const exportMarkdown = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        filePath: 'C:\\out.md',
        itemCount: 4,
      }),
    )
    const update = vi.fn((patch: Partial<typeof DEFAULT_SETTINGS>) =>
      Promise.resolve({
        ...DEFAULT_SETTINGS,
        ...patch,
      }),
    )

    const base = createFakeTaskApi().api
    const { api } = createFakeTaskApi({
      vault: { ...base.vault, backupDatabase, exportJson, exportMarkdown },
      settings: { ...base.settings, update },
    })
    Object.defineProperty(window, 'task', { value: api, configurable: true })
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS }, ready: true })

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <SettingsPage />
      </QueryClientProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: /sauvegarder la base/i }))
    await waitFor(() => {
      expect(backupDatabase).toHaveBeenCalled()
    })

    fireEvent.click(screen.getByRole('button', { name: /exporter en json/i }))
    await waitFor(() => {
      expect(exportJson).toHaveBeenCalled()
    })

    fireEvent.click(screen.getByRole('button', { name: /exporter en markdown/i }))
    await waitFor(() => {
      expect(exportMarkdown).toHaveBeenCalled()
    })

    const switches = screen.getAllByRole('switch')
    for (const sw of switches) {
      fireEvent.click(sw)
    }
    await waitFor(() => {
      expect(update).toHaveBeenCalled()
    })
  })
})
