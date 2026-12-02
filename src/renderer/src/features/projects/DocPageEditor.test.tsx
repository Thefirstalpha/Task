import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ProjectDocPageSummary } from '@shared/workspace/model'
import { DocPageEditor } from './ProjectDocsView'

const basePage: ProjectDocPageSummary = {
  id: 'doc-1',
  projectId: 'project-1',
  parentId: null,
  title: 'Architecture',
  bodyMarkdown: 'Version initiale',
  position: 0,
  aiSuggested: false,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
}

const aiUpdatedPage: ProjectDocPageSummary = {
  ...basePage,
  title: 'Architecture cible',
  bodyMarkdown: 'Version mise à jour par l’IA',
  updatedAt: '2026-12-02T09:00:00.000Z',
}

function renderEditor(page: ProjectDocPageSummary) {
  const props = { allPages: [page], saving: false, onSave: vi.fn(), onConvertToTask: vi.fn() }
  const view = render(<DocPageEditor page={page} {...props} />)
  return {
    rerenderWith: (next: ProjectDocPageSummary) =>
      view.rerender(<DocPageEditor page={next} {...props} allPages={[next]} />),
  }
}

const titleInput = () => screen.getByRole('textbox', { name: 'Titre de la page' })

describe('DocPageEditor', () => {
  it('affiche la nouvelle version quand la page change ailleurs sans édition locale', () => {
    const { rerenderWith } = renderEditor(basePage)

    rerenderWith(aiUpdatedPage)

    expect(titleInput()).toHaveValue('Architecture cible')
    expect(screen.getByText('Version mise à jour par l’IA')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled()
  })

  it('préserve les éditions locales, prévient et permet de charger la version à jour', () => {
    const { rerenderWith } = renderEditor(basePage)
    fireEvent.change(titleInput(), { target: { value: 'Mon brouillon' } })

    rerenderWith(aiUpdatedPage)

    expect(titleInput()).toHaveValue('Mon brouillon')
    expect(screen.getByRole('alert')).toHaveTextContent(/modifiée ailleurs/)

    fireEvent.click(screen.getByRole('button', { name: 'Charger la version à jour' }))

    expect(titleInput()).toHaveValue('Architecture cible')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('ne signale rien après son propre enregistrement', () => {
    const { rerenderWith } = renderEditor(basePage)
    fireEvent.change(titleInput(), { target: { value: 'Architecture cible' } })

    rerenderWith({ ...basePage, title: 'Architecture cible', updatedAt: aiUpdatedPage.updatedAt })

    expect(titleInput()).toHaveValue('Architecture cible')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
