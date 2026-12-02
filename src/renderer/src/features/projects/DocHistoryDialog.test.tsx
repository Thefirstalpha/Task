import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { ProjectDocPageSummary, ProjectDocRevision } from '@shared/workspace/model'
import { createFakeTaskApi } from '../../test/fake-api'
import { DocHistoryDialog } from './DocHistoryDialog'

const PAGE_ID = '019abcde-0000-7000-8000-000000000020'

const page: ProjectDocPageSummary = {
  id: PAGE_ID,
  projectId: '019abcde-0000-7000-8000-000000000001',
  parentId: null,
  title: 'Glossaire IA',
  bodyMarkdown: 'Ligne A\nLigne C',
  position: 0,
  aiSuggested: true,
  createdAt: '2026-12-01T09:00:00.000Z',
  updatedAt: '2026-12-02T09:00:00.000Z',
}

// Ordre renvoyé par le service : plus récente d'abord.
const revisions: ProjectDocRevision[] = [
  {
    id: 3,
    pageId: PAGE_ID,
    title: 'Glossaire IA',
    bodyMarkdown: 'Ligne A\nLigne C',
    origin: 'ai',
    recordedAt: '2026-12-02T09:00:00.000Z',
  },
  {
    id: 2,
    pageId: PAGE_ID,
    title: 'Glossaire',
    bodyMarkdown: 'Ligne A\nLigne B',
    origin: 'user',
    recordedAt: '2026-12-01T15:00:00.000Z',
  },
  {
    id: 1,
    pageId: PAGE_ID,
    title: 'Glossaire',
    bodyMarkdown: 'Ligne A',
    origin: 'user',
    recordedAt: '2026-12-01T09:00:00.000Z',
  },
]

describe('DocHistoryDialog', () => {
  beforeAll(() => {
    // jsdom n'implémente pas showModal/close.
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '')
    }
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.removeAttribute('open')
    }
  })

  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
  })

  it('liste les versions et affiche les modifications de la version choisie', async () => {
    const { api } = createFakeTaskApi({
      workspace: new Proxy(
        {},
        {
          get: (_target, prop) => async () => {
            await Promise.resolve()
            return prop === 'projectDocRevisionsList'
              ? { ok: true, value: revisions }
              : { ok: true, value: null }
          },
        },
      ) as ReturnType<typeof createFakeTaskApi>['api']['workspace'],
    })
    Object.defineProperty(window, 'task', { value: api, configurable: true })

    render(
      <QueryClientProvider client={new QueryClient()}>
        <DocHistoryDialog page={page} open onClose={() => undefined} />
      </QueryClientProvider>,
    )

    const list = await screen.findByRole('list', { name: 'Versions de la page' })
    const items = within(list).getAllByRole('button')
    expect(items).toHaveLength(3)
    expect(items[0]).toHaveAttribute('aria-current', 'true')
    expect(within(items[0] as HTMLElement).getByText('Actuelle')).toBeInTheDocument()
    expect(within(items[0] as HTMLElement).getByLabelText('Modifiée par l’IA')).toBeInTheDocument()

    // Version actuelle : changement de titre et remplacement de « Ligne B » par « Ligne C ».
    const detail = screen.getByRole('region', { name: 'Détail de la version' })
    expect(within(detail).getByText('Glossaire', { selector: 'del' })).toBeInTheDocument()
    expect(
      within(detail).getByRole('table', { name: /1 ligne\(s\) ajoutée\(s\), 1 supprimée\(s\)/ }),
    ).toBeInTheDocument()

    // Version de création : tout le contenu apparaît comme ajouté.
    fireEvent.click(items[2] as HTMLElement)
    expect(items[2]).toHaveAttribute('aria-current', 'true')
    expect(
      within(detail).getByRole('table', { name: /1 ligne\(s\) ajoutée\(s\), 0 supprimée\(s\)/ }),
    ).toBeInTheDocument()

    fireEvent.click(within(detail).getByRole('radio', { name: 'Contenu complet' }))
    expect(within(detail).getByText('Ligne A')).toBeInTheDocument()
    expect(within(detail).queryByRole('table')).not.toBeInTheDocument()
  })
})
