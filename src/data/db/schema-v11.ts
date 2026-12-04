/**
 * Migration v11 : le texte extrait des pièces jointes (`.docx`, `.pdf`, `.xlsx`…) est indexé en
 * plein texte avec sa source. L'entrée `source` de `search_index` agrège désormais l'auteur, le
 * texte brut et le texte de toutes les pièces jointes ; elle est reconstruite à chaque ajout,
 * modification ou suppression d'une pièce jointe.
 */
const SOURCE_BODY = (sourceAlias: string) =>
  `trim(${sourceAlias}.sender_or_author || ' ' || ${sourceAlias}.raw_text || ' ' || COALESCE(
    (SELECT group_concat(a.extracted_text, ' ') FROM source_attachment a WHERE a.source_id = ${sourceAlias}.id),
    ''))`

const REINDEX_SOURCE = (sourceIdExpr: string) => `
  DELETE FROM search_index WHERE kind = 'source' AND entity_id = ${sourceIdExpr};
  INSERT INTO search_index (kind, entity_id, project_id, title, body)
  SELECT 'source', s.id, '', s.title, ${SOURCE_BODY('s')} FROM source_item s WHERE s.id = ${sourceIdExpr};`

export const SCHEMA_V11 = `
DROP TRIGGER trg_fts_source_ai;
DROP TRIGGER trg_fts_source_au;

CREATE TRIGGER trg_fts_source_ai AFTER INSERT ON source_item BEGIN
  ${REINDEX_SOURCE('new.id')}
END;
CREATE TRIGGER trg_fts_source_au AFTER UPDATE ON source_item BEGIN
  DELETE FROM search_index WHERE kind = 'source' AND entity_id = old.id;
  ${REINDEX_SOURCE('new.id')}
END;

CREATE TRIGGER trg_fts_attachment_ai AFTER INSERT ON source_attachment BEGIN
  ${REINDEX_SOURCE('new.source_id')}
END;
CREATE TRIGGER trg_fts_attachment_au AFTER UPDATE OF extracted_text, source_id ON source_attachment BEGIN
  ${REINDEX_SOURCE('old.source_id')}
  ${REINDEX_SOURCE('new.source_id')}
END;
CREATE TRIGGER trg_fts_attachment_ad AFTER DELETE ON source_attachment BEGIN
  ${REINDEX_SOURCE('old.source_id')}
END;

DELETE FROM search_index WHERE kind = 'source';
INSERT INTO search_index (kind, entity_id, project_id, title, body)
SELECT 'source', s.id, '', s.title, ${SOURCE_BODY('s')} FROM source_item s;
`
