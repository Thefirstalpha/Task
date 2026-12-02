/**
 * Préférences utilisateur. Ce module ne contient que des constantes et des types :
 * il peut être importé par le renderer sans embarquer de bibliothèque de validation.
 */

export const THEME_PREFERENCES = ['system', 'light', 'dark'] as const
export type ThemePreference = (typeof THEME_PREFERENCES)[number]
export type ResolvedTheme = 'light' | 'dark'

export interface Settings {
  schemaVersion: 1
  theme: ThemePreference
  /** Exclut la fenêtre des captures et partages d'écran (Windows). */
  contentProtection: boolean
  /** Rappels horaires de tâches (IA + règles locales), désactivés par défaut. */
  taskReminders: boolean
  /** Envoie les images jointes à l'IA pour en extraire le texte et les tableaux (hors de la machine). */
  aiImageAnalysis: boolean
}

export type SettingsPatch = Partial<Omit<Settings, 'schemaVersion'>>

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  schemaVersion: 1,
  theme: 'system',
  contentProtection: false,
  taskReminders: false,
  aiImageAnalysis: false,
})
