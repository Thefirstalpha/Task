/**
 * Contexte de travail de l'utilisateur (ADR-034) : un document Markdown libre décrivant son rôle,
 * son périmètre, ses outils et des informations transverses, joint aux appels IA.
 */

/** Taille maximale du document : il est transmis intégralement à chaque appel IA. */
export const WORK_CONTEXT_MAX_CHARS = 8000

export interface WorkContext {
  contentMarkdown: string
  /** `null` tant que le contexte n'a jamais été enregistré. */
  updatedAt: string | null
}
