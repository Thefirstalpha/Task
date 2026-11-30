import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

/**
 * Écriture atomique d'un fichier (texte ou binaire) : fichier temporaire puis renommage.
 */
export async function writeFileAtomic(
  filePath: string,
  content: string | Uint8Array,
): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true })
  const temporary = `${filePath}.tmp`
  if (typeof content === 'string') {
    await writeFile(temporary, content, { encoding: 'utf8', mode: 0o600 })
  } else {
    await writeFile(temporary, content, { mode: 0o600 })
  }
  await rename(temporary, filePath)
}

/** Variante synchrone de `writeFileAtomic` (utilisée à la fermeture de l'application). */
export function writeFileAtomicSync(filePath: string, content: string | Uint8Array): void {
  mkdirSync(dirname(filePath), { recursive: true })
  const temporary = `${filePath}.tmp`
  if (typeof content === 'string') {
    writeFileSync(temporary, content, { encoding: 'utf8', mode: 0o600 })
  } else {
    writeFileSync(temporary, content, { mode: 0o600 })
  }
  renameSync(temporary, filePath)
}

export function isMissingFileError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}
