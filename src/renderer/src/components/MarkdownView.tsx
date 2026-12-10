import { useMemo } from 'react'
import {
  layoutListItems,
  parseInlineRuns,
  parseMarkdownTable,
  parseMarkdownToBlocks,
  type TableAlign,
} from '@shared/markdown-blocks'
import { ContentLink } from './ContentLink'

/** Rendu sûr d'une ligne Markdown inline (gras, italique, code) sans HTML brut. */
export function InlineMarkdownText({ text }: { text: string }) {
  const runs = useMemo(() => parseInlineRuns(text), [text])
  return (
    <>
      {runs.map((run, index) => {
        if (run.kind === 'bold') {
          return (
            <strong key={index} className="font-semibold text-fg">
              {run.value}
            </strong>
          )
        }
        if (run.kind === 'italic') {
          return <em key={index}>{run.value}</em>
        }
        if (run.kind === 'link') {
          return <ContentLink key={index} href={run.href} label={run.value} />
        }
        if (run.kind === 'code') {
          return (
            <code key={index} className="rounded bg-surface-3 px-1 py-0.5 font-mono text-[11px]">
              {run.value}
            </code>
          )
        }
        return <span key={index}>{run.value}</span>
      })}
    </>
  )
}

const ALIGN_CLASS: Record<Exclude<TableAlign, null>, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
}

/** Rendu sûr d'un tableau GFM (cellules en Markdown inline, défilement horizontal si large). */
export function MarkdownTableView({ text }: { text: string }) {
  const table = useMemo(() => parseMarkdownTable(text), [text])
  const alignClass = (column: number) => {
    const align = table.align[column]
    return align ? ALIGN_CLASS[align] : 'text-left'
  }
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full border-collapse">
        <thead className="bg-surface-2">
          <tr>
            {table.header.map((cell, column) => (
              <th
                key={column}
                scope="col"
                className={`border-b border-border-strong px-2.5 py-1.5 font-semibold text-fg ${alignClass(column)}`}
              >
                <InlineMarkdownText text={cell} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="border-t border-border first:border-t-0">
              {row.map((cell, column) => (
                <td
                  key={column}
                  className={`px-2.5 py-1.5 align-top text-fg-2 ${alignClass(column)}`}
                >
                  <InlineMarkdownText text={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Puce selon le niveau d'imbrication : •, ◦, ▪ puis on recommence. */
const BULLET_GLYPHS = ['•', '◦', '▪'] as const

function bulletGlyph(depth: number): string {
  return BULLET_GLYPHS[depth % BULLET_GLYPHS.length] ?? '•'
}

const DOCUMENT_HEADING_CLASS: Record<1 | 2 | 3, string> = {
  1: 'pt-3 text-xl font-semibold text-fg first:pt-0',
  2: 'pt-3 text-lg font-semibold text-fg first:pt-0',
  3: 'pt-2 text-base font-semibold text-fg first:pt-0',
}

/**
 * Rendu sûr d'un document Markdown structuré (titres, listes, citations, code, inline).
 * `compact` pour les aperçus (cartes, historique), `document` pour la lecture d'une page.
 */
export function MarkdownView({
  content,
  headingVariant = 'default',
  variant = 'compact',
}: {
  content: string
  headingVariant?: 'default' | 'accent'
  variant?: 'compact' | 'document'
}) {
  const blocks = useMemo(() => parseMarkdownToBlocks(content), [content])
  const isDocument = variant === 'document'
  // Niveau et numéro de chaque élément de liste (numérotation continue par niveau).
  const layout = useMemo(() => layoutListItems(blocks), [blocks])
  return (
    <div
      className={
        isDocument
          ? 'space-y-2 text-sm leading-relaxed text-fg'
          : 'space-y-1.5 text-xs leading-relaxed text-fg'
      }
    >
      {blocks.map((block, index) => {
        const item = layout[index]
        const indent =
          item && item.depth > 0 ? { marginLeft: `${item.depth * 1.25}rem` } : undefined
        switch (block.type) {
          case 'heading':
            if (isDocument) {
              const Tag = block.level === 1 ? 'h2' : block.level === 2 ? 'h3' : 'h4'
              return (
                <Tag key={block.id} className={DOCUMENT_HEADING_CLASS[block.level]}>
                  <InlineMarkdownText text={block.text} />
                </Tag>
              )
            }
            return (
              <p
                key={block.id}
                className={
                  headingVariant === 'accent'
                    ? 'pt-2 font-semibold uppercase tracking-wide text-pink first:pt-0'
                    : 'pt-1 font-semibold text-fg'
                }
              >
                <InlineMarkdownText text={block.text} />
              </p>
            )
          case 'bullet':
          case 'numbered':
            return (
              <div key={block.id} className="flex gap-1.5 pl-1" style={indent}>
                <span className="shrink-0 text-pink">
                  {isDocument && block.type === 'numbered'
                    ? `${item?.number ?? 1}.`
                    : bulletGlyph(item?.depth ?? 0)}
                </span>
                <div className="min-w-0 flex-1">
                  <InlineMarkdownText text={block.text} />
                </div>
              </div>
            )
          case 'todo':
            return (
              <div key={block.id} className="flex gap-1.5 pl-1" style={indent}>
                <span className="shrink-0 text-muted">{block.checked ? '☑' : '☐'}</span>
                <div className="min-w-0 flex-1">
                  <InlineMarkdownText text={block.text} />
                </div>
              </div>
            )
          case 'quote':
            return (
              <blockquote
                key={block.id}
                className="border-l-2 border-pink/60 pl-2 text-fg-2 italic"
              >
                <InlineMarkdownText text={block.text} />
              </blockquote>
            )
          case 'code':
            return (
              <pre
                key={block.id}
                className={`overflow-x-auto rounded border border-border bg-surface-1 p-2 font-mono ${isDocument ? 'text-xs' : 'text-[11px]'}`}
              >
                {block.text}
              </pre>
            )
          case 'table':
            return <MarkdownTableView key={block.id} text={block.text} />
          case 'divider':
            return <hr key={block.id} className="border-border" />
          case 'paragraph':
            if (!block.text.trim()) return null
            return (
              <p key={block.id}>
                <InlineMarkdownText text={block.text} />
              </p>
            )
        }
      })}
    </div>
  )
}
