import { describe, expect, it } from 'vitest'
import { redact } from './redact'

describe('redact', () => {
  it('masque les e-mails, clés API, jetons Bearer et longues suites de chiffres', () => {
    expect(redact('contact jane.doe+pro@example.fr')).toBe('contact [email]')
    expect(redact('Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.abc==')).toBe(
      'Authorization: Bearer [secret]',
    )
    expect(redact('clé sk-ant-api03-abcdef1234567890')).toBe('clé [clé-api]')
    expect(redact('ref 4111 1111 1111 1111')).toBe('ref [numéro]')
  })

  it('remplace le dossier personnel', () => {
    expect(redact('C:\\Users\\jdupont\\AppData\\task.log', { homeDir: 'C:\\Users\\jdupont' })).toBe(
      '~\\AppData\\task.log',
    )
  })

  it('laisse intacts les messages ordinaires', () => {
    expect(redact('Task 0.1.0 démarré (win32/x64)')).toBe('Task 0.1.0 démarré (win32/x64)')
  })
})
