import { Eye, EyeOff, Plus, Trash2 } from 'lucide-react'
import { useId, useState, type KeyboardEvent } from 'react'
import {
  formatPropertyValue,
  inferPropertyType,
  normalizePropertyValue,
  PROPERTY_TYPES,
  type EntityProperty,
  type PropertyEntityKind,
  type PropertyType,
} from '@shared/properties'
import { useT } from '../i18n'
import { useWorkspaceMutation, useWorkspaceQuery, workspaceErrorCode } from '../lib/workspace'
import { ContentLink } from './ContentLink'
import { Button } from './ui/Button'

const TYPE_LABELS: Record<PropertyType, string> = {
  text: 'Texte',
  number: 'Nombre',
  date: 'Date',
  boolean: 'Oui / non',
  person: 'Personne',
  url: 'Lien',
  status: 'Statut',
  list: 'Liste',
}

const ORIGIN_LABELS: Record<EntityProperty['origin'], string> = {
  user: 'saisie',
  ai: 'IA',
  system: 'système',
}

const FIELD = 'h-8 rounded-md border border-border-strong bg-surface-2 px-2 text-xs text-fg'

/** La réponse est validée côté `data-service`, mais une valeur inattendue ne doit pas casser l'écran. */
function asProperties(value: unknown): EntityProperty[] {
  return Array.isArray(value) ? (value as EntityProperty[]) : []
}

/**
 * Propriétés typées libres d'une entité (ADR-031) : aucune configuration, une clé et une valeur
 * suffisent (le type est déduit de la saisie et reste modifiable). Les métadonnées cachées,
 * produites par l'IA ou le système, s'affichent à la demande.
 */
export function PropertiesPanel({
  entityKind,
  entityId,
}: {
  entityKind: PropertyEntityKind
  entityId: string
}) {
  const t = useT()
  const [showHidden, setShowHidden] = useState(false)
  const [adding, setAdding] = useState(false)
  const query = useWorkspaceQuery('entityPropertiesList', {
    entityKind,
    entityIds: [entityId],
    includeHidden: true,
  })
  const remove = useWorkspaceMutation('entityPropertyDelete')
  const set = useWorkspaceMutation('entityPropertySet')

  const all = asProperties(query.data)
  const hiddenCount = all.filter((property) => property.visibility === 'hidden').length
  const shown = showHidden ? all : all.filter((property) => property.visibility === 'visible')

  return (
    <section aria-label="Propriétés" className="grid gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-[11px] font-semibold tracking-wide text-muted uppercase">Propriétés</h3>
        {hiddenCount > 0 ? (
          <button
            type="button"
            onClick={() => setShowHidden((value) => !value)}
            className="inline-flex items-center gap-1 text-[11px] text-muted hover:text-fg"
            aria-pressed={showHidden}
          >
            {showHidden ? <EyeOff size={12} aria-hidden /> : <Eye size={12} aria-hidden />}
            {showHidden ? 'Masquer' : 'Afficher'} les métadonnées cachées ({hiddenCount})
          </button>
        ) : null}
        <Button
          variant="ghost"
          className="ml-auto"
          onClick={() => setAdding((value) => !value)}
          aria-expanded={adding}
        >
          <Plus size={13} aria-hidden />
          Propriété
        </Button>
      </div>

      {shown.length === 0 && !adding ? (
        <p className="text-xs text-muted">
          Aucune propriété. Ajoute une échéance, un responsable, un budget… sans configuration.
        </p>
      ) : null}

      {shown.length > 0 ? (
        <dl className="grid gap-x-3 gap-y-1 text-xs sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_auto]">
          {shown.map((property) => (
            <div key={property.id} className="contents">
              <dt
                className={`truncate font-medium ${
                  property.visibility === 'hidden' ? 'text-muted italic' : 'text-fg-2'
                }`}
                title={`${TYPE_LABELS[property.type]} · ${ORIGIN_LABELS[property.origin]}`}
              >
                {property.key}
              </dt>
              <dd className="min-w-0 break-words text-fg">
                {property.type === 'url' && typeof property.value === 'string' ? (
                  <ContentLink href={property.value} label={property.value} />
                ) : (
                  formatPropertyValue(property.type, property.value)
                )}
                {property.origin !== 'user' ? (
                  <span className="ml-1.5 text-[10px] text-muted">
                    ({ORIGIN_LABELS[property.origin]})
                  </span>
                ) : null}
              </dd>
              <dd className="flex items-center gap-0.5">
                {property.visibility === 'hidden' ? (
                  <Button
                    variant="ghost"
                    iconOnly
                    aria-label={`Rendre visible « ${property.key} »`}
                    onClick={() =>
                      void set.mutateAsync({
                        entityKind,
                        entityId,
                        key: property.key,
                        type: property.type,
                        value: property.value,
                        visibility: 'visible',
                      })
                    }
                  >
                    <Eye size={12} aria-hidden />
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  iconOnly
                  aria-label={`Supprimer la propriété « ${property.key} »`}
                  onClick={() => void remove.mutateAsync({ id: property.id })}
                >
                  <Trash2 size={12} aria-hidden />
                </Button>
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      {adding ? (
        <PropertyForm entityKind={entityKind} entityId={entityId} onDone={() => setAdding(false)} />
      ) : null}
      {remove.error ? (
        <p role="alert" className="text-xs text-danger">
          {t.errors[workspaceErrorCode(remove.error)]}
        </p>
      ) : null}
    </section>
  )
}

function PropertyForm({
  entityKind,
  entityId,
  onDone,
}: {
  entityKind: PropertyEntityKind
  entityId: string
  onDone: () => void
}) {
  const t = useT()
  const listId = useId()
  const keysQuery = useWorkspaceQuery('entityPropertyKeys', { entityKind })
  const set = useWorkspaceMutation('entityPropertySet')
  const [key, setKey] = useState('')
  const [raw, setRaw] = useState('')
  const [type, setType] = useState<PropertyType>('text')
  const [typeTouched, setTypeTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const knownKeys = Array.isArray(keysQuery.data) ? keysQuery.data : []
  const value = type === 'boolean' ? (raw === '' ? 'non' : raw) : raw
  const normalized = normalizePropertyValue(type, value)
  const canSubmit = key.trim() !== '' && normalized !== null

  const changeKey = (next: string) => {
    setKey(next)
    // Clé déjà employée : on reprend son type, par cohérence.
    const usage = knownKeys.find((entry) => entry.key.toLowerCase() === next.trim().toLowerCase())
    if (usage && !typeTouched) setType(usage.type)
  }

  const changeValue = (next: string) => {
    setRaw(next)
    if (!typeTouched) setType(inferPropertyType(next))
  }

  const submit = async () => {
    if (!canSubmit || set.isPending) return
    setError(null)
    try {
      await set.mutateAsync({ entityKind, entityId, key: key.trim(), type, value: normalized })
      onDone()
    } catch (caught) {
      setError(t.errors[workspaceErrorCode(caught)])
    }
  }

  // Pas de `<form>` : le panneau est aussi rendu dans le formulaire d'une tâche, et des
  // formulaires imbriqués ne sont pas valides (le clic sur « Ajouter » ne faisait rien).
  // Entrée valide la saisie sans déclencher la soumission implicite du formulaire parent.
  const submitOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    void submit()
  }

  return (
    <div
      role="group"
      aria-label="Nouvelle propriété"
      className="grid gap-2 rounded-md border border-border p-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,8rem)_auto]"
    >
      <input
        aria-label="Nom de la propriété"
        className={`${FIELD} w-full min-w-0`}
        list={listId}
        value={key}
        maxLength={80}
        placeholder="Ex. Mise en production"
        onChange={(event) => changeKey(event.target.value)}
        onKeyDown={submitOnEnter}
      />
      <datalist id={listId}>
        {knownKeys.map((entry) => (
          <option key={`${entry.key}-${entry.type}`} value={entry.key} />
        ))}
      </datalist>
      {type === 'boolean' ? (
        <select
          aria-label="Valeur de la propriété"
          className={`${FIELD} w-full min-w-0`}
          value={/^(oui|vrai|true)$/i.test(raw) ? 'oui' : 'non'}
          onChange={(event) => setRaw(event.target.value)}
        >
          <option value="oui">Oui</option>
          <option value="non">Non</option>
        </select>
      ) : (
        <input
          aria-label="Valeur de la propriété"
          type={type === 'date' ? 'date' : type === 'number' ? 'number' : 'text'}
          className={`${FIELD} w-full min-w-0`}
          value={raw}
          placeholder={type === 'list' ? 'valeur 1, valeur 2' : ''}
          onChange={(event) => changeValue(event.target.value)}
          onKeyDown={submitOnEnter}
        />
      )}
      <select
        aria-label="Type de la propriété"
        className={`${FIELD} w-full min-w-0`}
        value={type}
        onChange={(event) => {
          setType(event.target.value as PropertyType)
          setTypeTouched(true)
        }}
      >
        {PROPERTY_TYPES.map((kind) => (
          <option key={kind} value={kind}>
            {TYPE_LABELS[kind]}
          </option>
        ))}
      </select>
      <div className="flex gap-1">
        <Button
          variant="primary"
          disabled={!canSubmit || set.isPending}
          onClick={() => void submit()}
        >
          Ajouter
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Annuler
        </Button>
      </div>
      {raw.trim() !== '' && normalized === null ? (
        <p className="text-xs text-danger sm:col-span-4">
          Valeur incompatible avec le type « {TYPE_LABELS[type]} ».
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-danger sm:col-span-4">
          {error}
        </p>
      ) : null}
    </div>
  )
}
