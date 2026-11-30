import { RefreshCw, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { LogEntry, LogLevel } from '@shared/ipc'
import { Button } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { cx } from '../lib/cx'
import { getApi } from '../lib/api'

type LevelFilter = 'all' | LogLevel

const LEVEL_STYLES: Record<LogLevel, string> = {
  error: 'text-danger border-danger/40',
  warn: 'text-amber-400 border-amber-500/40',
  info: 'text-teal border-teal/40',
  debug: 'text-muted border-border',
}

export default function LogViewerDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Journaux d’application"
      subtitle="Événements locaux récents (les clés API, jetons et e-mails sont expurgés)."
    >
      {open ? <LogViewerBody /> : null}
    </Dialog>
  )
}

function LogViewerBody() {
  const [entries, setEntries] = useState<LogEntry[]>([])
  const [filter, setFilter] = useState<LevelFilter>('all')
  const [loading, setLoading] = useState(true)

  const refresh = () => {
    setLoading(true)
    void getApi()
      .app.getLogs()
      .then((list) => {
        setEntries([...list].reverse())
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    let active = true
    void getApi()
      .app.getLogs()
      .then((list) => {
        if (active) setEntries([...list].reverse())
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const clear = async () => {
    await getApi().app.clearLogs()
    setEntries([])
  }

  const visible = filter === 'all' ? entries : entries.filter((entry) => entry.level === filter)

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          ariaLabel="Filtrer les journaux par niveau"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `Tous (${entries.length})` },
            { value: 'error', label: 'Erreurs' },
            { value: 'warn', label: 'Alertes' },
            { value: 'info', label: 'Infos' },
          ]}
        />
        <div className="flex items-center gap-1.5">
          <Button variant="secondary" onClick={refresh} disabled={loading}>
            <RefreshCw size={13} aria-hidden />
            Actualiser
          </Button>
          <Button variant="ghost" onClick={() => void clear()}>
            <Trash2 size={13} aria-hidden />
            Effacer
          </Button>
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="rounded-lg border border-border bg-surface-2 p-4 text-xs text-muted">
          {loading ? 'Chargement des journaux…' : 'Aucune entrée dans ce filtre.'}
        </p>
      ) : (
        <ul className="max-h-80 divide-y divide-border overflow-y-auto rounded-lg border border-border bg-surface-2">
          {visible.map((entry) => (
            <li key={entry.id} className="grid gap-1 px-3 py-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] text-muted tk-tabular">
                  {entry.timestamp.replace('T', ' ').slice(0, 19)}
                </span>
                <span
                  className={cx(
                    'rounded-full border px-1.5 py-0 text-[10px] font-semibold uppercase',
                    LEVEL_STYLES[entry.level],
                  )}
                >
                  {entry.level}
                </span>
              </div>
              <pre className="whitespace-pre-wrap break-words font-mono text-[11px] text-fg">
                {entry.message}
              </pre>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
