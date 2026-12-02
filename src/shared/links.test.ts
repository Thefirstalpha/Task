import { describe, expect, it } from 'vitest'
import { isOpenableLinkUrl } from './links'

describe('isOpenableLinkUrl', () => {
  it('accepte les liens HTTPS, y compris SharePoint avec paramètres encodés', () => {
    expect(
      isOpenableLinkUrl(
        'https://contoso.sharepoint.com/:p:/r/teams/X/Documents%20partages/%5BDDI%5D.pptx?d=w56&web=1',
      ),
    ).toBe(true)
  })

  it('refuse les autres protocoles, les identifiants intégrés et les URL invalides', () => {
    expect(isOpenableLinkUrl('http://exemple.fr')).toBe(false)
    expect(isOpenableLinkUrl('file:///C:/Windows/system32/cmd.exe')).toBe(false)
    expect(isOpenableLinkUrl('javascript:alert(1)')).toBe(false)
    expect(isOpenableLinkUrl('https://user:pass@exemple.fr')).toBe(false)
    expect(isOpenableLinkUrl('pas une url')).toBe(false)
    expect(isOpenableLinkUrl(`https://exemple.fr/${'a'.repeat(2050)}`)).toBe(false)
  })
})
