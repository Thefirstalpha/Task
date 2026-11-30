import { useEffect, useState } from 'react'
import type { AiConfigView } from '@shared/ai/model'
import { getApi } from './api'

const CONFIG_CHANGED_EVENT = 'task:ai-config-changed'

/** À appeler après toute modification de la configuration IA pour rafraîchir les écrans abonnés. */
export function notifyAiConfigChanged(): void {
  window.dispatchEvent(new Event(CONFIG_CHANGED_EVENT))
}

/** Vue publique de la configuration IA (jamais le token), rafraîchie à chaque modification. */
export function useAiConfig(): AiConfigView | null {
  const [config, setConfig] = useState<AiConfigView | null>(null)

  useEffect(() => {
    let active = true
    const load = (): void => {
      getApi()
        .ai.getConfig()
        .then((value) => {
          if (active) setConfig(value)
        })
        .catch(() => undefined)
    }
    load()
    window.addEventListener(CONFIG_CHANGED_EVENT, load)
    return () => {
      active = false
      window.removeEventListener(CONFIG_CHANGED_EVENT, load)
    }
  }, [])

  return config
}
