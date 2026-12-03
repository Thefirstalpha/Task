import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeTaskApi } from '../../test/fake-api'
import { SourceAttachmentsView } from './SourceAttachmentsView'

describe('SourceAttachmentsView', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
    vi.restoreAllMocks()
  })

  it('affiche les pièces jointes, prévisualise une image, ouvre et exporte', async () => {
    const readImageDataUrl = vi.fn(() => Promise.resolve('data:image/png;base64,AAAA'))
    const openAttachment = vi.fn(() => Promise.resolve(false))
    const exportAttachment = vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        filePath: 'C:\\out\\doc.pdf',
      }),
    )

    const { api } = createFakeTaskApi({
      ingestion: {
        ...createFakeTaskApi().api.ingestion,
        readImageDataUrl,
        openAttachment,
        exportAttachment,
      },
    })
    Object.defineProperty(window, 'task', { value: api, configurable: true })

    render(
      <SourceAttachmentsView
        attachments={[
          {
            id: 'a1',
            sourceId: 's1',
            filename: 'photo.png',
            mimeType: 'image/png',
            sizeBytes: 2048,
            sha256: 'sha-1',
            storageRef: 'ref-img',
            extractedText: '',
            isImage: true,
            createdAt: '2026-12-03T00:00:00Z',
          },
          {
            id: 'a2',
            sourceId: 's1',
            filename: 'compte-rendu.pdf',
            mimeType: 'application/pdf',
            sizeBytes: 2 * 1024 * 1024,
            sha256: 'sha-2',
            storageRef: 'ref-pdf',
            extractedText: '',
            isImage: false,
            createdAt: '2026-12-03T00:00:00Z',
          },
        ]}
      />,
    )

    expect(await screen.findByAltText('photo.png')).toBeInTheDocument()
    expect(screen.getByText('(2 Ko)')).toBeInTheDocument()
    expect(screen.getByText('(2.0 Mo)')).toBeInTheDocument()

    const openButtons = screen.getAllByRole('button', { name: /ouvrir/i })
    fireEvent.click(openButtons[0]!)
    await waitFor(() => {
      expect(screen.getByText(/Impossible d’ouvrir directement photo\.png/i)).toBeInTheDocument()
    })

    const exportButtons = screen.getAllByRole('button', { name: /exporter/i })
    fireEvent.click(exportButtons[1]!)
    await waitFor(() => {
      expect(screen.getByText(/Copie exportée : C:\\out\\doc\.pdf/i)).toBeInTheDocument()
    })
  })
})
