/**
 * Reformatage d'une note par l'IA, avec le contexte du projet (nom, alias, description, titres de
 * documentation, tâches ouvertes). La réponse est une proposition : elle n'est jamais enregistrée
 * sans relecture de l'utilisateur.
 */
import { z } from 'zod'

export const MAX_NOTE_CHARS_FOR_AI = 20_000
/** Une réponse plus courte que cette part de la note est tronquée : on la refuse. */
const MIN_RATIO_OF_ORIGINAL = 0.3
const MIN_ORIGINAL_CHARS_FOR_RATIO = 300

export interface NoteReformatContext {
  projectName: string | null
  projectCode: string | null
  projectAliases: string[]
  projectDescription: string
  docTitles: string[]
  openTaskTitles: string[]
}

export const REFORMAT_NOTE_SYSTEM_PROMPT = `Tu reformates une note de travail en Markdown structuré et lisible.
Règles :
- Conserve tous les faits, chiffres, noms, dates et décisions. N'invente rien, ne supprime rien d'important.
- Utilise le vocabulaire du projet fourni (nom, alias, titres de documentation) pour nommer les éléments.
- Organise avec des titres (##), des listes à puces, et des cases à cocher « - [ ] » pour chaque action (avec le responsable s'il est cité).
- Présente en tableau Markdown les données qui se comparent (systèmes, rôles, dates, statuts).
- Pas de texte autour de la note, pas de bloc de code englobant.
Réponds uniquement avec un objet JSON, sans texte autour : {"markdown":"..."}`

export const REFORMAT_FACT_SYSTEM_PROMPT = `Tu reformates un fait consigné (décision, incident, jalon ou échange) dans l'historique d'un projet en Markdown concis et factuel.
Règles :
- Conserve tous les faits, chiffres, noms, dates, systèmes et décisions. N'invente rien, ne supprime rien d'important.
- Utilise le vocabulaire du projet fourni (nom, alias, titres de documentation) pour nommer les éléments.
- Privilégie un résumé direct et chronologique : contexte bref si utile, puces factuelles, acteurs impliqués et conséquences/décisions actées.
- N'ajoute des titres (##) ou un tableau Markdown que si le contenu est long ou compare plusieurs éléments ; n'invente pas de cases à cocher « - [ ] » s'il n'y a pas d'action explicite.
- Pas de texte autour du fait, pas de bloc de code englobant.
Réponds uniquement avec un objet JSON, sans texte autour : {"markdown":"..."}`

export type ReformatKind = 'note' | 'fact'

export function buildReformatPrompt(input: {
  title: string
  bodyMarkdown: string
  context: NoteReformatContext
  kind?: ReformatKind
}): { system: string; user: string } {
  const payload = {
    projet: input.context.projectName
      ? {
          nom: input.context.projectName,
          code: input.context.projectCode,
          alias: input.context.projectAliases,
          description: input.context.projectDescription.slice(0, 500),
          documentation_titres: input.context.docTitles.slice(0, 30),
          taches_ouvertes: input.context.openTaskTitles.slice(0, 30),
        }
      : null,
    [input.kind === 'fact' ? 'titre_fait' : 'titre_note']: input.title,
    [input.kind === 'fact' ? 'fait' : 'note']: input.bodyMarkdown.slice(0, MAX_NOTE_CHARS_FOR_AI),
  }
  const system = input.kind === 'fact' ? REFORMAT_FACT_SYSTEM_PROMPT : REFORMAT_NOTE_SYSTEM_PROMPT
  return { system, user: JSON.stringify(payload) }
}

const reformatSchema = z.object({ markdown: z.string().trim().min(1).max(200_000) })

/** Valide la réponse : Markdown non vide, et pas une version manifestement tronquée. */
export function resolveReformattedNote(raw: unknown, originalBody: string): string | null {
  const parsed = reformatSchema.safeParse(raw)
  if (!parsed.success) return null
  const original = originalBody.trim().length
  if (
    original >= MIN_ORIGINAL_CHARS_FOR_RATIO &&
    parsed.data.markdown.length < original * MIN_RATIO_OF_ORIGINAL
  ) {
    return null
  }
  return parsed.data.markdown
}
