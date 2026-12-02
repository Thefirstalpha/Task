/**
 * Migration v8 : heure d'échéance optionnelle des tâches (`due_time`, `HH:MM` heure locale).
 * `due_date` reste inchangé : son CHECK interdit toute valeur autre qu'une date.
 * `IS` (et non `=`) : si `time()` renvoie NULL pour une heure invalide, la contrainte échoue.
 */
export const SCHEMA_V8 = `
ALTER TABLE task ADD COLUMN due_time TEXT
  CHECK (due_time IS NULL OR time(due_time || ':00') IS due_time || ':00');
`
