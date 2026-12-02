import { useWorkspaceQuery } from '../lib/workspace'
import type { AiUsageTotals } from '@shared/ai/model'
import { Dialog } from '../components/ui/Dialog'
import { StartupLoader } from '../components/StartupLoader'
import { AI_PRICING_SOURCE } from '@shared/ai/pricing'
import { formatTokens, formatUsd } from '../lib/format-usage'

const COUNT_FULL = new Intl.NumberFormat('fr-FR')
const DAY = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' })

/** Tokens consommés (entrée + sortie) ; le cache est affiché à part dans le détail. */
function billedTokens(totals: AiUsageTotals): number {
  return totals.inputTokens + totals.outputTokens + totals.cacheReadTokens + totals.cacheWriteTokens
}

function UsageRow({ label, totals }: { label: string; totals: AiUsageTotals }) {
  return (
    <tr className="border-t border-border">
      <th scope="row" className="py-1.5 pr-3 text-left font-medium text-fg">
        {label}
      </th>
      <td className="py-1.5 pr-3 text-right tk-tabular">{COUNT_FULL.format(totals.calls)}</td>
      <td
        className="py-1.5 pr-3 text-right tk-tabular"
        title={COUNT_FULL.format(billedTokens(totals)) + ' tokens'}
      >
        {formatTokens(billedTokens(totals))}
      </td>
      <td className="py-1.5 text-right font-semibold text-fg tk-tabular">
        {formatUsd(totals.costUsd)}
        {totals.unpricedCalls > 0 ? (
          <span className="ml-1 text-[10px] font-normal text-muted">
            (+{totals.unpricedCalls} non tarifé)
          </span>
        ) : null}
      </td>
    </tr>
  )
}

export function AiUsageDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="wide"
      title="Consommation IA"
      subtitle="Estimation locale à partir des tokens renvoyés par le fournisseur."
    >
      {open ? <AiUsageBody /> : null}
    </Dialog>
  )
}

function AiUsageBody() {
  const query = useWorkspaceQuery('aiUsageSummary', {}, { refetchInterval: 20_000 })
  const summary = query.data

  if (!summary) return <StartupLoader label="Calcul de la consommation…" />

  const featureLabels: Record<string, string> = {
    test: 'Test de connexion',
    analysis: 'Analyse de source',
    chat: 'Bulle IA',
    briefing: 'Briefing quotidien',
    docs: 'Documentation',
    reminders: 'Rappels de tâches',
    notes: 'Reformatage de notes',
  }

  return (
    <div className="grid gap-5">
      <table className="w-full border-collapse text-xs">
        <caption className="sr-only">Consommation par période</caption>
        <thead>
          <tr className="text-muted">
            <th scope="col" className="pb-1 text-left font-medium">
              Période
            </th>
            <th scope="col" className="pb-1 text-right font-medium">
              Appels
            </th>
            <th scope="col" className="pb-1 text-right font-medium">
              Tokens
            </th>
            <th scope="col" className="pb-1 text-right font-medium">
              Coût estimé
            </th>
          </tr>
        </thead>
        <tbody>
          <UsageRow label="Aujourd’hui" totals={summary.today} />
          <UsageRow label="Ce mois" totals={summary.month} />
          <UsageRow label="Depuis le début" totals={summary.allTime} />
        </tbody>
      </table>

      {summary.monthByFeature.length > 0 ? (
        <section aria-label="Ce mois par fonctionnalité" className="grid gap-2">
          <h3 className="text-xs font-semibold text-fg">Ce mois, par fonctionnalité</h3>
          <ul className="grid gap-1 text-xs">
            {summary.monthByFeature.map((row) => (
              <li key={row.feature} className="flex items-center justify-between gap-3">
                <span className="text-fg-2">{featureLabels[row.feature] ?? row.feature}</span>
                <span className="tk-tabular text-muted">
                  {formatTokens(billedTokens(row))} · {formatUsd(row.costUsd)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {summary.monthByModel.length > 0 ? (
        <section aria-label="Ce mois par modèle" className="grid gap-2">
          <h3 className="text-xs font-semibold text-fg">Ce mois, par modèle</h3>
          <ul className="grid gap-1 text-xs">
            {summary.monthByModel.map((row) => (
              <li key={row.model} className="flex items-center justify-between gap-3">
                <code className="text-fg-2">{row.model}</code>
                <span className="tk-tabular text-muted">
                  {formatTokens(billedTokens(row))} · {formatUsd(row.costUsd)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <p className="text-[11px] text-muted">
        {summary.firstRecordedAt
          ? `Suivi depuis le ${DAY.format(new Date(summary.firstRecordedAt))}. `
          : 'Aucun appel enregistré pour le moment. '}
        Coûts calculés avec les {AI_PRICING_SOURCE} ; une passerelle d’entreprise peut facturer
        autrement. Les contenus envoyés à l’IA ne sont pas conservés, seuls les compteurs le sont.
      </p>
    </div>
  )
}
