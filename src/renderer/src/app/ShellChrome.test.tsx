import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import type { UpdateCheckResult } from '@shared/ipc'
import { createFakeTaskApi } from '../test/fake-api'
import GlobalIngestionLayer from './GlobalIngestionLayer'
import { StatusBar } from './StatusBar'
import { TitleBar } from './TitleBar'

function renderWithQuery(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <Router>{ui}</Router>
    </QueryClientProvider>,
  )
}

describe('StatusBar, TitleBar & GlobalIngestionLayer', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('gère les états de mise à jour et les boutons de StatusBar', async () => {
    const listeners = new Set<(status: UpdateCheckResult) => void>()
    const downloadUpdate = vi.fn(() => Promise.resolve(true))
    const installUpdate = vi.fn(() => Promise.resolve(true))
    const checkForUpdates = vi.fn((): Promise<UpdateCheckResult> =>
      Promise.resolve({
        status: 'up-to-date',
        currentVersion: '1.9.0',
      }),
    )

    const { api } = createFakeTaskApi()
    Object.defineProperty(window, 'task', {
      value: {
        ...api,
        app: {
          ...api.app,
          downloadUpdate,
          installUpdate,
          checkForUpdates,
          onUpdateStatus: (cb: (status: UpdateCheckResult) => void) => {
            listeners.add(cb)
            return () => {
              listeners.delete(cb)
            }
          },
        },
      },
      configurable: true,
    })

    renderWithQuery(<StatusBar />)

    // Vérifier les mises à jour
    const checkBtn = await screen.findByRole('button', { name: /v0\.1\.0/i })
    fireEvent.click(checkBtn)
    await waitFor(() => {
      expect(checkForUpdates).toHaveBeenCalledWith({ force: true })
    })

    // État available
    for (const cb of listeners)
      cb({
        status: 'available',
        currentVersion: '1.9.0',
        latestVersion: '2.0.0',
        tag: 'v2.0.0',
        releaseUrl: 'https://github.com/org/repo/releases/tag/v2.0.0',
        assetUrl: null,
        assetName: null,
      })
    const updateBtn = await screen.findByRole('button', { name: /Mettre à jour v2\.0\.0/i })
    fireEvent.click(updateBtn)
    expect(downloadUpdate).toHaveBeenCalled()

    // État downloading
    for (const cb of listeners)
      cb({
        status: 'downloading',
        currentVersion: '1.9.0',
        latestVersion: '2.0.0',
        tag: 'v2.0.0',
        percent: 55,
      })
    expect(await screen.findByText(/Téléchargement v2\.0\.0 \(55 %\)/i)).toBeInTheDocument()

    // État downloaded
    for (const cb of listeners)
      cb({
        status: 'downloaded',
        currentVersion: '1.9.0',
        latestVersion: '2.0.0',
        tag: 'v2.0.0',
      })
    const restartBtn = await screen.findByRole('button', { name: /Redémarrer pour v2\.0\.0/i })
    fireEvent.click(restartBtn)
    expect(installUpdate).toHaveBeenCalled()
  })

  it('gère les contrôles de TitleBar', async () => {
    const { api } = createFakeTaskApi()
    Object.defineProperty(window, 'task', {
      value: api,
      configurable: true,
    })

    renderWithQuery(<TitleBar />)

    fireEvent.click(screen.getByRole('button', { name: /rechercher/i }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()

    // Toggle theme
    fireEvent.click(screen.getByRole('button', { name: /thème/i }))
    // Ctrl+K shortcut
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))
  })

  it('gère le glisser-déposer global et le collage dans GlobalIngestionLayer', async () => {
    const stageDroppedFile = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        sourceId: 's-drop',
        duplicateOfId: null,
      }),
    )
    const stageClipboardPayload = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        sourceId: 's-clip',
        duplicateOfId: null,
      }),
    )

    const { api } = createFakeTaskApi()
    Object.defineProperty(window, 'task', {
      value: {
        ...api,
        ingestion: { ...api.ingestion, stageDroppedFile, stageClipboardPayload },
      },
      configurable: true,
    })

    renderWithQuery(<GlobalIngestionLayer />)

    const file = new File(['hello'], 'note.txt', { type: 'text/plain' })
    const dragEnter = new Event('dragenter', {
      bubbles: true,
      cancelable: true,
    }) as unknown as DragEvent
    Object.defineProperty(dragEnter, 'dataTransfer', { value: { types: ['Files'], files: [file] } })
    window.dispatchEvent(dragEnter)
    expect(await screen.findByText(/Déposer dans la boîte d’ingestion/i)).toBeInTheDocument()

    const drop = new Event('drop', { bubbles: true, cancelable: true }) as unknown as DragEvent
    Object.defineProperty(drop, 'dataTransfer', { value: { types: ['Files'], files: [file] } })
    window.dispatchEvent(drop)
    await waitFor(() => {
      expect(stageDroppedFile).toHaveBeenCalledWith(file)
    })

    const paste = new Event('paste', {
      bubbles: true,
      cancelable: true,
    }) as unknown as ClipboardEvent
    Object.defineProperty(paste, 'clipboardData', {
      value: {
        files: [],
        getData: (t: string) => (t === 'text/plain' ? 'Texte collé global' : ''),
      },
    })
    window.dispatchEvent(paste)
    await waitFor(() => {
      expect(stageClipboardPayload).toHaveBeenCalledWith({ text: 'Texte collé global', html: '' })
    })
  })
})
