import { describe, expect, it } from 'vitest'
import { compareSemver, parseLatestRelease } from './update-checker'

describe('compareSemver', () => {
  it('compare correctement les versions SemVer avec ou sans préfixe v', () => {
    expect(compareSemver('0.2.0', '0.1.0')).toBe(1)
    expect(compareSemver('v1.0.0', '0.9.9')).toBe(1)
    expect(compareSemver('0.1.0', '0.1.1')).toBe(-1)
    expect(compareSemver('v0.1.0', '0.1.0')).toBe(0)
  })
})

describe('parseLatestRelease', () => {
  it('détecte une nouvelle release avec son installateur .exe', () => {
    const result = parseLatestRelease(
      {
        tag_name: 'v0.2.0',
        html_url: 'https://github.com/Thefirstalpha/Task/releases/tag/v0.2.0',
        assets: [
          {
            name: 'Task-0.2.0-portable.exe',
            browser_download_url:
              'https://github.com/Thefirstalpha/Task/releases/download/v0.2.0/Task-0.2.0-portable.exe',
          },
          {
            name: 'Task-Setup-0.2.0.exe',
            browser_download_url:
              'https://github.com/Thefirstalpha/Task/releases/download/v0.2.0/Task-Setup-0.2.0.exe',
          },
        ],
      },
      '0.1.0',
    )

    expect(result).toEqual({
      status: 'available',
      currentVersion: '0.1.0',
      latestVersion: '0.2.0',
      tag: 'v0.2.0',
      releaseUrl: 'https://github.com/Thefirstalpha/Task/releases/tag/v0.2.0',
      assetUrl:
        'https://github.com/Thefirstalpha/Task/releases/download/v0.2.0/Task-Setup-0.2.0.exe',
      assetName: 'Task-Setup-0.2.0.exe',
    })
  })

  it('retourne up-to-date quand la version courante est déjà à jour', () => {
    const result = parseLatestRelease({ tag_name: 'v0.1.0' }, '0.1.0')
    expect(result).toEqual({ status: 'up-to-date', currentVersion: '0.1.0' })
  })

  it('ignore les URLs non-GitHub pour la sécurité', () => {
    const result = parseLatestRelease(
      {
        tag_name: 'v0.2.0',
        html_url: 'https://evil.example.com/phish',
        assets: [
          {
            name: 'Task-Setup-0.2.0.exe',
            browser_download_url: 'https://evil.example.com/malware.exe',
          },
        ],
      },
      '0.1.0',
    )
    expect(result).toEqual({
      status: 'available',
      currentVersion: '0.1.0',
      latestVersion: '0.2.0',
      tag: 'v0.2.0',
      releaseUrl: 'https://github.com/Thefirstalpha/Task/releases/tag/v0.2.0',
      assetUrl: null,
      assetName: null,
    })
  })
})
