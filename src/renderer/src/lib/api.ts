import type { TaskApi } from '@shared/ipc'

/** Accès à l'API exposée par le preload. Le renderer n'a aucune autre porte vers le système. */
export function getApi(): TaskApi {
  if (!('task' in window)) {
    throw new Error('API Task indisponible : le script preload n’est pas chargé.')
  }
  return window.task
}
