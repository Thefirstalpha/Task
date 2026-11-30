import './styles/index.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { StartupLoader } from './components/StartupLoader'
import { getApi } from './lib/api'
import { installGlobalErrorHandlers, reportError } from './lib/error-reporting'
import { initSettings } from './stores/settings'

installGlobalErrorHandlers()

let rootInstance: ReturnType<typeof createRoot> | null = null

function mount(): ReturnType<typeof createRoot> {
  if (rootInstance) return rootInstance
  const container = document.getElementById('root')
  if (!container) throw new Error('Élément #root introuvable.')
  rootInstance = createRoot(container)
  return rootInstance
}

async function bootstrap(): Promise<void> {
  document.documentElement.dataset.platform = getApi().platform
  const root = mount()
  root.render(<StartupLoader fullscreen />)
  await initSettings()
  root.render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  )
}

bootstrap().catch((error: unknown) => {
  reportError('bootstrap', error)
  const Fail = () => {
    throw error
  }
  mount().render(
    <ErrorBoundary>
      <Fail />
    </ErrorBoundary>,
  )
})
