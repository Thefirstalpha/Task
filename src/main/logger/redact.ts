/**
 * Masquage des données sensibles avant écriture dans les journaux.
 * Règle complémentaire : on ne journalise JAMAIS le contenu d'un e-mail, d'une note ou d'un jeton IA.
 */
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g
const BEARER_TOKEN = /\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi
const API_KEY = /\bsk-[A-Za-z0-9_-]{12,}\b|\bAIza[A-Za-z0-9_-]{20,}\b/g
const LONG_NUMBER = /\b(?:\d[ -]?){12,18}\d\b/g

export interface RedactOptions {
  /** Dossier personnel de l'utilisateur, remplacé par `~` (il contient souvent son nom). */
  homeDir?: string
}

export function redact(text: string, { homeDir }: RedactOptions = {}): string {
  let result = text
  if (homeDir && homeDir.length > 1) result = result.split(homeDir).join('~')
  return result
    .replace(BEARER_TOKEN, 'Bearer [secret]')
    .replace(API_KEY, '[clé-api]')
    .replace(EMAIL, '[email]')
    .replace(LONG_NUMBER, '[numéro]')
}
