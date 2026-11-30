import { lazy, Suspense, type ReactNode } from 'react'
import { Sidebar } from './Sidebar'
import { StatusBar } from './StatusBar'
import { TitleBar } from './TitleBar'

const GlobalIngestionLayer = lazy(() => import('./GlobalIngestionLayer'))
const AiChatBubble = lazy(() => import('./AiChatBubble'))

export function AppShell({ children }: { children: ReactNode }) {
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
