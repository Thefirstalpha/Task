import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveInsideRoot } from './paths'

const root = resolve('/tmp/task-renderer')

describe('resolveInsideRoot', () => {
  it('résout / et la chaîne vide vers index.html', () => {
    expect(resolveInsideRoot(root, '/')).toBe(resolve(root, 'index.html'))
    expect(resolveInsideRoot(root, '')).toBe(resolve(root, 'index.html'))
  })

  it('résout un actif dans le dossier racine', () => {
    expect(resolveInsideRoot(root, '/assets/app.js')).toBe(resolve(root, 'assets/app.js'))
  })

  it('bloque toute tentative de traversée ou chemin invalide', () => {
    expect(resolveInsideRoot(root, '/../secrets.txt')).toBeNull()
    expect(resolveInsideRoot(root, '/%2e%2e/secrets.txt')).toBeNull()
    expect(resolveInsideRoot(root, '/%zz')).toBeNull()
    expect(resolveInsideRoot(root, '/a\\b')).toBeNull()
    expect(resolveInsideRoot(root, '/a\0b')).toBeNull()
    expect(resolveInsideRoot(root, '/C:/Windows/win.ini')).toBeNull()
  })
})
