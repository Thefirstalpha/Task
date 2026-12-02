import { z } from 'zod'
import { DEFAULT_SETTINGS, THEME_PREFERENCES, type Settings, type SettingsPatch } from './settings'

/**
 * Lecture du fichier de préférences : tolérante. Une valeur absente ou invalide
 * retombe sur sa valeur par défaut au lieu de bloquer le démarrage.
 */
export const settingsFileSchema = z.object({
  schemaVersion: z.literal(1).catch(1),
  theme: z.enum(THEME_PREFERENCES).catch(DEFAULT_SETTINGS.theme),
  contentProtection: z.boolean().catch(DEFAULT_SETTINGS.contentProtection),
  taskReminders: z.boolean().catch(DEFAULT_SETTINGS.taskReminders),
  aiImageAnalysis: z.boolean().catch(DEFAULT_SETTINGS.aiImageAnalysis),
}) satisfies z.ZodType<Settings>

/**
 * Mise à jour demandée par le renderer : stricte. Clé inconnue ou type invalide → rejet.
 */
export const settingsPatchSchema = z.strictObject({
  theme: z.enum(THEME_PREFERENCES).optional(),
  contentProtection: z.boolean().optional(),
  taskReminders: z.boolean().optional(),
  aiImageAnalysis: z.boolean().optional(),
}) satisfies z.ZodType<SettingsPatch>
