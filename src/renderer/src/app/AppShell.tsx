import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { getApi } from '../lib/api'
import { useAiConfig } from '../lib/ai'
import { queryClient } from '../lib/workspace'
import { Sidebar } from './Sidebar'
import { StatusBar } from './StatusBar'
import { TitleBar } from './TitleBar'

const GlobalIngestionLayer = lazy(() => import('./GlobalIngestionLayer'))
const AiChatBubble = lazy(() => import('./AiChatBubble'))

/** Une seule demande par session de l'application (le cache du jour évite la régénération). */
let briefingRequestedThisSession = false

/**
 * À l'ouverture de l'application, génère le briefing du jour s'il n'existe pas encore.
 * Sans effet si l'IA n'est pas configurée ; les erreurs restent silencieuses (le cockpit
 * propose toujours la génération manuelle).
 */
function useDailyBriefingOnOpen(): void {
  const aiConfig = useAiConfig()
  const ready = aiConfig?.ready === true

  useEffect(() => {
    if (!ready || briefingRequestedThisSession) return
    briefingRequestedThisSession = true
    void getApi()
      .ai.generateBriefing({ force: false })
      .then((outcome) => {
        if (outcome.ok) void queryClient.invalidateQueries({ queryKey: ['workspace'] })
      })
      .catch(() => undefined)
  }, [ready])
}

export function AppShell({ children }: { children: ReactNode }) {
  useDailyBriefingOnOpen()
  return (
    <div className="flex h-full flex-col bg-bg">
      <TitleBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className="min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1360px] px-8 py-7">{children}</div>
        </main>
        <Suspense fallback={null}>
          <AiChatBubble />
        </Suspense>
      </div>
      <StatusBar />
      <Suspense fallback={null}>
        <GlobalIngestionLayer />
      </Suspense>
    </div>
  )
}
