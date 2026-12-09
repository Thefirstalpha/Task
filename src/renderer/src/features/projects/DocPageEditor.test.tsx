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

function renderEditor(page: ProjectDocPageSummary, initialEditing = true) {
  const onSave = vi.fn(() => Promise.resolve())
  const props = { allPages: [page], saving: false, onSave, onConvertToTask: vi.fn() }
  const view = render(<DocPageEditor page={page} initialEditing={initialEditing} {...props} />)
  return {
    onSave,
    rerenderWith: (next: ProjectDocPageSummary) =>
      view.rerender(
        <DocPageEditor page={next} initialEditing={initialEditing} {...props} allPages={[next]} />,
      ),
  }
}

const titleInput = () => screen.getByRole('textbox', { name: 'Titre de la page' })

describe('DocPageEditor', () => {
  it('affiche la page en lecture par défaut et ouvre l’éditeur à la demande', () => {
    renderEditor({ ...basePage, bodyMarkdown: '## Contexte\n\nTexte **important**' }, false)

    expect(screen.queryByRole('textbox', { name: 'Titre de la page' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Architecture' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Contexte' })).toBeInTheDocument()
    expect(screen.getByText('important').tagName).toBe('STRONG')

    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }))

    expect(titleInput()).toHaveValue('Architecture')
  })

  it('« Terminer » enregistre les modifications puis revient à la lecture', async () => {
    const { onSave } = renderEditor(basePage)
    fireEvent.change(titleInput(), { target: { value: 'Architecture v2' } })

    fireEvent.click(screen.getByRole('button', { name: 'Terminer' }))

    expect(onSave).toHaveBeenCalledWith({
      title: 'Architecture v2',
      parentId: null,
      bodyMarkdown: 'Version initiale',
    })
    expect(await screen.findByRole('button', { name: 'Modifier' })).toBeInTheDocument()
  })

  it('« Annuler » abandonne les modifications et revient à la lecture', () => {
    const { onSave } = renderEditor(basePage)
    fireEvent.change(titleInput(), { target: { value: 'Brouillon jeté' } })

    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))

    expect(onSave).not.toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: 'Architecture' })).toBeInTheDocument()
    expect(screen.queryByText('Brouillon jeté')).not.toBeInTheDocument()
  })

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
