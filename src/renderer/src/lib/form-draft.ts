import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'

/**
 * Brouillons des formulaires en dialogue, en mémoire seulement (rien sur disque, perdus à la
 * fermeture de l'app). Seuls les champs modifiés sont retenus : un champ non touché reprend la
 * valeur actuelle de l'élément édité, même si elle a changé entre-temps.
 */
const drafts = new Map<string, Map<string, unknown>>()

function sameValue(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b)
}

/**
 * `useState` dont la valeur survit à la fermeture du dialogue tant que le brouillon `draftKey`
 * n'est pas effacé (validation ou « Annuler »).
 */
export function useDraftField<T>(
  draftKey: string,
  field: string,
  initial: T,
): [T, Dispatch<SetStateAction<T>>] {
  const [initialValue] = useState(initial)
  const [value, setValue] = useState<T>(() => {
    const saved = drafts.get(draftKey)
    return saved?.has(field) ? (saved.get(field) as T) : initial
  })

  useEffect(() => {
    const saved = drafts.get(draftKey) ?? new Map<string, unknown>()
    if (sameValue(value, initialValue)) saved.delete(field)
    else saved.set(field, value)
    if (saved.size > 0) drafts.set(draftKey, saved)
    else drafts.delete(draftKey)
  }, [draftKey, field, value, initialValue])

  return [value, setValue]
}

/** Abandonne le brouillon (après validation ou abandon explicite). */
export function clearDraft(draftKey: string): void {
  drafts.delete(draftKey)
}

/** Réservé aux tests : repart d'un état sans brouillon. */
export function clearAllDrafts(): void {
  drafts.clear()
}
