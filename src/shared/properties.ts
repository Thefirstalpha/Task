import { z } from 'zod'
import { isValidIsoDate } from './dates'

/**
 * Propriétés typées libres (ADR-031) : n'importe quelle clé, sans configuration préalable, sur un
 * projet, une tâche, une note, un événement ou une source. Visibles (saisies ou validées par
 * l'utilisateur) ou cachées (métadonnées de l'IA ou du système), toutes lisibles par l'agent IA.
 */

export const PROPERTY_ENTITY_KINDS = ['project', 'task', 'note', 'event', 'source'] as const
export type PropertyEntityKind = (typeof PROPERTY_ENTITY_KINDS)[number]

export const PROPERTY_TYPES = [
  'text',
  'number',
  'date',
  'boolean',
  'person',
  'url',
  'status',
  'list',
] as const
export type PropertyType = (typeof PROPERTY_TYPES)[number]

export const PROPERTY_VISIBILITIES = ['visible', 'hidden'] as const
export type PropertyVisibility = (typeof PROPERTY_VISIBILITIES)[number]

export const PROPERTY_ORIGINS = ['user', 'ai', 'system'] as const
export type PropertyOrigin = (typeof PROPERTY_ORIGINS)[number]

export const PROPERTY_LIMITS = {
  keyChars: 80,
  textChars: 2_000,
  listItems: 30,
  perEntity: 60,
} as const

export type PropertyValue = string | number | boolean | string[]

export interface EntityProperty {
  id: string
  entityKind: PropertyEntityKind
  entityId: string
  key: string
  type: PropertyType
  value: PropertyValue
  visibility: PropertyVisibility
  origin: PropertyOrigin
  sourceId: string | null
  createdAt: string
  updatedAt: string
}

/** Clé déjà employée pour un type d'entité : suggérée à la saisie pour rester cohérent. */
export interface PropertyKeyUsage {
  key: string
  type: PropertyType
  count: number
}

const text = z.string().trim().min(1).max(PROPERTY_LIMITS.textChars)

/** Valeur attendue pour chaque type ; `null` si la valeur ne correspond pas au type. */
export function normalizePropertyValue(type: PropertyType, value: unknown): PropertyValue | null {
  switch (type) {
    case 'number': {
      const number = typeof value === 'string' ? Number(value.replace(',', '.').trim()) : value
      return typeof number === 'number' && Number.isFinite(number) ? number : null
    }
    case 'boolean':
      if (typeof value === 'boolean') return value
      if (typeof value === 'string' && /^(oui|vrai|true|yes)$/i.test(value.trim())) return true
      if (typeof value === 'string' && /^(non|faux|false|no)$/i.test(value.trim())) return false
      return null
    case 'date':
      return typeof value === 'string' && isValidIsoDate(value.trim()) ? value.trim() : null
    case 'url': {
      if (typeof value !== 'string') return null
      try {
        const url = new URL(value.trim())
        return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null
      } catch {
        return null
      }
    }
    case 'list': {
      const items = Array.isArray(value)
        ? value
        : typeof value === 'string'
          ? value.split(/[,;\n]/)
          : []
      const cleaned = items
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim().slice(0, 200))
        .filter((item) => item !== '')
        .slice(0, PROPERTY_LIMITS.listItems)
      return cleaned.length > 0 ? cleaned : null
    }
    default: {
      const parsed = text.safeParse(typeof value === 'number' ? String(value) : value)
      return parsed.success ? parsed.data : null
    }
  }
}

/** Type le plus probable d'une saisie libre : l'utilisateur peut toujours le changer. */
export function inferPropertyType(raw: string): PropertyType {
  const value = raw.trim()
  if (value === '') return 'text'
  if (isValidIsoDate(value)) return 'date'
  if (/^-?\d+([.,]\d+)?$/.test(value)) return 'number'
  if (/^(oui|non|vrai|faux|true|false)$/i.test(value)) return 'boolean'
  if (/^https?:\/\//i.test(value)) return 'url'
  if (/[,;]/.test(value) && value.split(/[,;]/).filter((part) => part.trim()).length > 1) {
    return 'list'
  }
  return 'text'
}

/** Clé normalisée : espaces resserrés, 80 caractères au plus (la casse est conservée). */
export function normalizePropertyKey(key: string): string {
  return key.replace(/\s+/g, ' ').trim().slice(0, PROPERTY_LIMITS.keyChars)
}

export const propertyValueSchema = z.union([
  z.string().max(PROPERTY_LIMITS.textChars),
  z.number().finite(),
  z.boolean(),
  z.array(z.string().max(200)).max(PROPERTY_LIMITS.listItems),
])

/** Valeur lisible en français (oui/non, date, liste séparée par des virgules). */
export function formatPropertyValue(type: PropertyType, value: PropertyValue): string {
  if (Array.isArray(value)) return value.join(', ')
  if (type === 'boolean') return value === true ? 'Oui' : 'Non'
  if (type === 'number' && typeof value === 'number') return value.toLocaleString('fr-FR')
  if (type === 'date' && typeof value === 'string' && isValidIsoDate(value)) {
    const [y, m, d] = value.split('-')
    return `${d}/${m}/${y}`
  }
  return String(value)
}
