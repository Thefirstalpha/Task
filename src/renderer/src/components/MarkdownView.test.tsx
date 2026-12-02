import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeTaskApi } from '../test/fake-api'
import { MarkdownView } from './MarkdownView'

describe('MarkdownView', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'task')
  })

  it('ouvre les liens HTTPS dans le navigateur système sans naviguer dans l’application', () => {
    const { api } = createFakeTaskApi()
    const openExternal = vi.fn(async () => Promise.resolve(true))
    Object.defineProperty(window, 'task', {
      value: { ...api, app: { ...api.app, openExternal } },
      configurable: true,
    })
    const url = 'https://contoso.sharepoint.com/:p:/r/teams/X/Roadmap.pptx?web=1'
    render(<MarkdownView content={`Voir [Roadmap 2027](${url}) et [local](http://intra/page)`} />)

    const link = screen.getByRole('link', { name: 'Roadmap 2027' })
    expect(link).toHaveAttribute('title', url)
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    fireEvent(link, click)
    expect(click.defaultPrevented).toBe(true)
    expect(openExternal).toHaveBeenCalledWith(url)

    expect(screen.queryByRole('link', { name: 'local' })).toBeNull()
    expect(screen.getByText('local')).toHaveAttribute('title', 'http://intra/page')
  })

})
