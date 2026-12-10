import { QueryClientProvider } from '@tanstack/react-query'
import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { Redirect, Route, Router, Switch, useLocation } from 'wouter'
import { AppShell } from './app/AppShell'
import { SETTINGS_PATH, WORK_CONTEXT_PATH } from './app/navigation'
import { ErrorBoundary } from './components/ErrorBoundary'
import { StartupLoader } from './components/StartupLoader'
import { useAppLocation } from './lib/hash-location'
import { useResolvedTheme } from './lib/theme'
import { queryClient } from './lib/workspace'

const CockpitPage = lazy(() => import('./features/cockpit/CockpitPage'))
const InboxPage = lazy(() => import('./features/inbox/InboxPage'))
const PlanningPage = lazy(() => import('./features/planning/PlanningPage'))
const ProjectsPage = lazy(() => import('./features/projects/ProjectsPage'))
const ProjectDetailPage = lazy(() => import('./features/projects/ProjectDetailPage'))
const TransversePage = lazy(() => import('./features/transverse/TransversePage'))
const NotesPage = lazy(() => import('./features/notes/NotesPage'))
const SettingsPage = lazy(() => import('./features/settings/SettingsPage'))
const WorkContextPage = lazy(() => import('./features/context/WorkContextPage'))

function useDocumentAttributes(): void {
  const theme = useResolvedTheme()
  useEffect(() => {
    document.documentElement.lang = 'fr'
    document.documentElement.dataset.theme = theme
  }, [theme])
}

function PageBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation()
  return (
    <ErrorBoundary key={location} scope="page">
      {children}
    </ErrorBoundary>
  )
}

export function App() {
  useDocumentAttributes()
  return (
    <QueryClientProvider client={queryClient}>
      <Router hook={useAppLocation}>
        <AppShell>
          <PageBoundary>
            <Suspense fallback={<StartupLoader />}>
              <Switch>
                <Route path="/">
                  <CockpitPage />
                </Route>
                <Route path="/projects">
                  <ProjectsPage />
                </Route>
                <Route path="/projects/:id">
                  <ProjectDetailPage />
                </Route>
                <Route path="/transverse">
                  <TransversePage />
                </Route>
                <Route path="/notes">
                  <NotesPage />
                </Route>
                <Route path="/inbox">
                  <InboxPage />
                </Route>
                <Route path="/planning">
                  <PlanningPage />
                </Route>
                <Route path={WORK_CONTEXT_PATH}>
                  <WorkContextPage />
                </Route>
                <Route path={SETTINGS_PATH}>
                  <SettingsPage />
                </Route>
                <Route>
                  <Redirect to="/" />
                </Route>
              </Switch>
            </Suspense>
          </PageBoundary>
        </AppShell>
      </Router>
    </QueryClientProvider>
  )
}
