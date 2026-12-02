import { useMemo } from 'react'
import { parseInlineRuns, parseMarkdownToBlocks } from '@shared/markdown-blocks'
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

/** Rendu sûr d'un document Markdown structuré (titres, listes, citations, code, inline). */
export function MarkdownView({
  content,
  headingVariant = 'default',
}: {
  content: string
  headingVariant?: 'default' | 'accent'
}) {
  const blocks = useMemo(() => parseMarkdownToBlocks(content), [content])
  return (
    <div className="space-y-1.5 text-xs leading-relaxed text-fg">
      {blocks.map((block) => {
        switch (block.type) {
          case 'heading':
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
              <div key={block.id} className="flex gap-1.5 pl-1">
                <span className="shrink-0 text-pink">•</span>
                <div className="min-w-0 flex-1">
                  <InlineMarkdownText text={block.text} />
                </div>
              </div>
            )
          case 'todo':
            return (
              <div key={block.id} className="flex gap-1.5 pl-1">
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
                className="overflow-x-auto rounded border border-border bg-surface-1 p-2 font-mono text-[11px]"
              >
                {block.text}
              </pre>
            )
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
