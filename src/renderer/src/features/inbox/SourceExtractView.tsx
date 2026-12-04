import { Check, Pencil, Sparkles, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import {
  EXTRACT_ITEM_KINDS,
  SOURCE_DOC_TYPES,
  type SourceDocType,
  type SourceExtract,
  type SourceExtractItem,
  type SourceExtractTable,
} from '@shared/ai/extract'
import { formatIsoDateFr } from '@shared/dates'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n'
import { useAiConfig } from '../../lib/ai'
import { getApi } from '../../lib/api'
import { queryClient, useWorkspaceMutation, useWorkspaceQuery } from '../../lib/workspace'

/** Lignes affichées par tableau ; la fiche complète reste disponible pour l'agent IA. */
const VISIBLE_ROWS = 50

/** La réponse est validée côté `data-service`, mais une valeur inattendue ne doit pas casser l'écran. */
function asExtract(value: unknown): SourceExtract | null {
  if (!value || typeof value !== 'object') return null
  const candidate = value as Partial<SourceExtract>
  return Array.isArray(candidate.items) && Array.isArray(candidate.tables)
    ? (value as SourceExtract)
    : null
}

/**
 * Fiche d'extraction structurée d'une source (ADR-026) : toujours présente (extraction locale à
 * l'import), enrichie par l'IA à la demande, corrigeable par l'utilisateur. Chaque élément garde
 * l'extrait d'origine qui le justifie.
 */
export function SourceExtractView({ sourceId }: { sourceId: string }) {
  const t = useT()
  const config = useAiConfig()
  const query = useWorkspaceQuery('sourceExtractGet', { sourceId })
  const save = useWorkspaceMutation('sourceExtractSave')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const extract = asExtract(query.data)
  if (!extract) return null

  const persist = (next: SourceExtract) =>
    save.mutateAsync({ sourceId, extract: { ...next, editedByUser: true } })

  const structure = async () => {
    setBusy(true)
    setError(null)
    try {
      const outcome = await getApi().ai.extractSource({ sourceId })
      if (!outcome.ok) {
        const base = t.ai.errors[outcome.reason]
        setError(outcome.detail ? `${base} (${outcome.detail})` : base)
      }
      await queryClient.invalidateQueries({ queryKey: ['workspace'] })
    } catch {
      setError(t.ai.errors['provider-error'])
    } finally {
      setBusy(false)
    }
  }

  const origin = extract.model ? `Structurée par l’IA (${extract.model})` : 'Extraction locale'
  const isEmpty =
    !extract.summary &&
    extract.items.length === 0 &&
    extract.tables.length === 0 &&
    extract.dates.length === 0

  return (
    <section
      aria-label="Fiche structurée"
      className="mt-4 rounded-lg border border-border bg-surface-2/40 p-3"
    >
      <header className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="text-[13px] font-semibold text-fg">Fiche structurée</h3>
        <label className="sr-only" htmlFor={`extract-doc-type-${sourceId}`}>
          Type de document
        </label>
        <select
          id={`extract-doc-type-${sourceId}`}
          className="h-7 rounded-md border border-border-strong bg-surface px-2 text-xs text-fg"
          value={extract.docType}
          onChange={(event) =>
            void persist({ ...extract, docType: event.target.value as SourceDocType })
          }
        >
          {SOURCE_DOC_TYPES.map((docType) => (
            <option key={docType} value={docType}>
              {t.extract.docTypes[docType]}
            </option>
          ))}
        </select>
        <span className="text-xs text-muted">
          {origin}
          {extract.editedByUser ? ' · corrigée' : ''}
        </span>
        {config?.ready ? (
          <Button
            className="ml-auto"
            disabled={busy}
            title={
              extract.editedByUser
                ? 'Remplace la fiche actuelle, corrections comprises.'
                : 'Transmet le texte de la source au fournisseur IA configuré.'
            }
            onClick={() => void structure()}
          >
            <Sparkles size={14} aria-hidden />
            {busy
              ? 'Structuration…'
              : extract.model
                ? 'Relancer la structuration'
                : 'Structurer avec l’IA'}
          </Button>
        ) : null}
      </header>

      {error ? (
        <p role="alert" className="mb-2 text-xs text-danger">
          {error}
        </p>
      ) : null}

      {extract.summary ? <p className="mb-3 text-xs text-fg-2">{extract.summary}</p> : null}
      {isEmpty ? (
        <p className="text-xs text-muted">
          Aucun tableau détecté. La structuration par l’IA repère fonctionnalités, décisions,
          jalons, risques et dates.
        </p>
      ) : null}

      {EXTRACT_ITEM_KINDS.map((kind) => {
        const items = extract.items.filter((item) => item.kind === kind)
        if (items.length === 0) return null
        return (
          <div key={kind} className="mb-3">
            <h4 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-pink">
              {t.extract.itemKinds[kind]} ({items.length})
            </h4>
            <ul className="grid gap-1.5">
              {items.map((item) => (
                <ExtractItemRow
                  key={item.key}
                  item={item}
                  onSave={(next) =>
                    void persist({
                      ...extract,
                      items: extract.items.map((entry) => (entry.key === item.key ? next : entry)),
                    })
                  }
                  onDelete={() =>
                    void persist({
                      ...extract,
                      items: extract.items.filter((entry) => entry.key !== item.key),
                    })
                  }
                />
              ))}
            </ul>
          </div>
        )
      })}

      {extract.tables.map((table) => (
        <ExtractTableView key={table.key} table={table} />
      ))}

      {extract.entities.length > 0 ? (
        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-semibold text-fg-2">Personnes et systèmes :</span>
          {extract.entities.map((entity) => (
            <Badge key={entity.name}>
              {entity.name}
              <span className="font-normal normal-case text-muted">
                · {entity.role || t.extract.entityKinds[entity.kind]}
              </span>
            </Badge>
          ))}
        </div>
      ) : null}

      {extract.dates.length > 0 ? (
        <ul className="grid gap-0.5 text-xs text-fg-2">
          {extract.dates.map((date) => (
            <li key={`${date.date}-${date.label}`}>
              <span className="tk-tabular font-semibold text-fg">{formatIsoDateFr(date.date)}</span>{' '}
              · {date.label}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

function ExtractItemRow({
  item,
  onSave,
  onDelete,
}: {
  item: SourceExtractItem
  onSave: (next: SourceExtractItem) => void
  onDelete: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(item.title)
  const [details, setDetails] = useState(item.details)
  const attributes = Object.entries(item.attributes)

  if (editing) {
    return (
      <li className="grid gap-1.5 rounded-md border border-border bg-surface p-2">
        <input
          aria-label="Titre de l’élément"
          className="h-8 rounded-md border border-border-strong bg-surface px-2 text-xs text-fg"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
        <textarea
          aria-label="Détails de l’élément"
          className="min-h-16 rounded-md border border-border-strong bg-surface px-2 py-1.5 text-xs text-fg"
          value={details}
          onChange={(event) => setDetails(event.target.value)}
        />
        <div className="flex gap-1.5">
          <Button
            variant="primary"
            disabled={title.trim() === ''}
            onClick={() => {
              onSave({ ...item, title: title.trim(), details: details.trim() })
              setEditing(false)
            }}
          >
            <Check size={14} aria-hidden />
            Enregistrer
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setTitle(item.title)
              setDetails(item.details)
              setEditing(false)
            }}
          >
            <X size={14} aria-hidden />
            Annuler
          </Button>
        </div>
      </li>
    )
  }

  return (
    <li className="group rounded-md border border-border bg-surface p-2 text-xs">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-fg">{item.title}</p>
          {item.details ? <p className="mt-0.5 text-fg-2">{item.details}</p> : null}
          {attributes.length > 0 ? (
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-muted">
              {attributes.map(([key, value]) => (
                <span key={key}>
                  {key} : <span className="text-fg-2">{String(value)}</span>
                </span>
              ))}
            </p>
          ) : null}
          {item.excerpt ? (
            <details className="mt-1">
              <summary className="cursor-pointer text-muted">Extrait d’origine</summary>
              <blockquote className="mt-1 border-l-2 border-border-strong pl-2 italic text-fg-2">
                {item.excerpt}
              </blockquote>
            </details>
          ) : null}
        </div>
        <Button
          variant="ghost"
          iconOnly
          aria-label={`Modifier « ${item.title} »`}
          onClick={() => setEditing(true)}
        >
          <Pencil size={13} aria-hidden />
        </Button>
        <Button
          variant="ghost"
          iconOnly
          aria-label={`Retirer « ${item.title} »`}
          onClick={onDelete}
        >
          <Trash2 size={13} aria-hidden />
        </Button>
      </div>
    </li>
  )
}

function ExtractTableView({ table }: { table: SourceExtractTable }) {
  const t = useT()
  const hidden = table.rows.length - VISIBLE_ROWS
  return (
    <div className="mb-3">
      <p className="mb-1 text-xs">
        <span className="font-semibold text-fg">{table.title || 'Tableau'}</span>
        <span className="text-muted">
          {' '}
          · {table.origin} · {table.rows.length} ligne(s)
          {table.rowKind ? ` · ${t.extract.itemKinds[table.rowKind]}` : ''}
        </span>
      </p>
      {table.description ? <p className="mb-1 text-xs text-fg-2">{table.description}</p> : null}
      <div className="max-h-72 overflow-auto rounded-md border border-border">
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 bg-surface-2">
            <tr>
              {table.columns.map((column, index) => (
                <th
                  key={index}
                  scope="col"
                  className="border-b border-border-strong px-2 py-1 text-left font-semibold text-fg"
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.slice(0, VISIBLE_ROWS).map((row, rowIndex) => (
              <tr key={rowIndex} className="border-t border-border first:border-t-0">
                {row.map((cell, column) => (
                  <td key={column} className="px-2 py-1 align-top text-fg-2">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {hidden > 0 ? (
        <p className="mt-1 text-xs text-muted">… {hidden} ligne(s) de plus dans la source.</p>
      ) : null}
    </div>
  )
}
