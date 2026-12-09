import type { z } from 'zod'

/**
 * Résumé d'erreurs de validation pour le journal : chemins et règles seulement, jamais les
 * valeurs reçues (elles peuvent contenir des données confidentielles).
 */
export function describeZodIssues(error: z.ZodError, max = 5): string {
  const issues = error.issues
  const listed = issues
    .slice(0, max)
    .map((issue) => `${issue.path.join('.') || '(racine)'} : ${issue.code}`)
    .join(' ; ')
  return issues.length > max ? `${listed} ; +${issues.length - max} autre(s)` : listed
}
