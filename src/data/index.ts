/**
 * Point d'entrée du service de données (`utilityProcess` lancé par le process main).
 * Il détient la base SQLCipher et la clé déchiffrée en mémoire.
 */
import type { ServiceInit } from './api'
import { createMethods } from './methods'
import { createPortLogger, describeError, serveMethods } from './server'
import { resolveVaultDbPath, TaskVault } from './vault'

function isInit(value: unknown): value is ServiceInit {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Record<string, unknown>
  return (
    candidate.kind === 'init' &&
    typeof candidate.vaultDirectory === 'string' &&
    typeof candidate.appVersion === 'string'
  )
}

process.parentPort.once('message', (event) => {
  const [port] = event.ports
  if (!port || !isInit(event.data)) {
    process.exit(1)
  }
  const log = createPortLogger(port)
  const vault = new TaskVault(resolveVaultDbPath(event.data.vaultDirectory), log)
  try {
    serveMethods(port, createMethods(vault), log)
    process.on('exit', () => vault.lock())
    log('info', 'Service de données prêt.')
  } catch (error: unknown) {
    log('error', `Service de données : démarrage impossible (${describeError(error)}).`)
    process.exit(1)
  }
})
