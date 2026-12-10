import {
  Bold,
  CheckSquare,
  Code,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Plus,
  Quote,
} from 'lucide-react'
import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import {
  indentListItem,
  isListBlock,
  layoutListItems,
  parseInlineRuns,
  parseMarkdownToBlocks,
  plainTextFromInline,
  serializeBlocksToMarkdown,
  type MarkdownBlock,
} from '@shared/markdown-blocks'
import { cx } from '../lib/cx'
import { ContentLink } from './ContentLink'
import { MarkdownTableView } from './MarkdownView'
import { Button } from './ui/Button'
import { SegmentedControl } from './ui/SegmentedControl'

type EditorMode = 'rich' | 'markdown'

interface RichMarkdownEditorProps {
  value: string
  onChange: (markdown: string) => void
  onConvertToTask?: (taskTitle: string) => void
  placeholder?: string
}

let dynamicBlockSeq = 0
function nextBlockId(): string {
  dynamicBlockSeq += 1
  return `blk-${dynamicBlockSeq}`
}

function makeBlock(
  type: MarkdownBlock['type'],
  text = '',
  extra?: { level?: 1 | 2 | 3; depth?: number },
): MarkdownBlock {
  const id = nextBlockId()
  const nesting = extra?.depth ? { depth: extra.depth } : {}
  switch (type) {
    case 'heading':
      return { id, type: 'heading', level: extra?.level ?? 2, text }
    case 'bullet':
      return { id, type: 'bullet', text, ...nesting }
    case 'numbered':
      return { id, type: 'numbered', text, ...nesting }
    case 'todo':
      return { id, type: 'todo', checked: false, text, ...nesting }
    case 'quote':
      return { id, type: 'quote', text }
    case 'code':
      return { id, type: 'code', language: '', text }
    case 'table':
      return { id, type: 'table', text }
    case 'divider':
      return { id, type: 'divider' }
    default:
      return { id, type: 'paragraph', text }
  }
}

function InlineFormatted({ text, className }: { text: string; className?: string }) {
  const runs = parseInlineRuns(text)
  if (runs.length === 0) {
    return <span className={cx('text-muted', className)}>Écrire…</span>
  }
  return (
    <span className={className}>
      {runs.map((run, idx) => {
        switch (run.kind) {
          case 'bold':
            return (
              <strong key={idx} className="font-semibold text-fg">
                {run.value}
              </strong>
            )
          case 'italic':
            return (
              <em key={idx} className="italic">
                {run.value}
              </em>
            )
          case 'code':
            return (
              <code
                key={idx}
                className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[0.9em] text-pink"
              >
                {run.value}
              </code>
            )
          case 'link':
            return <ContentLink key={idx} href={run.href} label={run.value} />
          default:
            return <span key={idx}>{run.value}</span>
        }
      })}
    </span>
  )
}

export function RichMarkdownEditor({
  value,
  onChange,
  onConvertToTask,
  placeholder = 'Prendre des notes (raccourcis # , - , - [ ] , > )…',
}: RichMarkdownEditorProps) {
  const [mode, setMode] = useState<EditorMode>('rich')
  const [blocks, setBlocks] = useState<MarkdownBlock[]>(() => parseMarkdownToBlocks(value))
  const [activeId, setActiveId] = useState<string | null>(null)
  const lastEmittedRef = useRef<string>(value)
  const inputRefs = useRef<Record<string, HTMLInputElement | HTMLTextAreaElement | null>>({})
  const markdownRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    if (value === lastEmittedRef.current) return
    lastEmittedRef.current = value
    setBlocks(parseMarkdownToBlocks(value))
    setActiveId(null)
  }, [value])

  const commitBlocks = (next: MarkdownBlock[], focusId?: string | null) => {
    const safe = next.length > 0 ? next : [makeBlock('paragraph', '')]
    setBlocks(safe)
    const serialized = serializeBlocksToMarkdown(safe)
    lastEmittedRef.current = serialized
    onChange(serialized)
    if (focusId !== undefined) {
      setActiveId(focusId)
      if (focusId) {
        requestAnimationFrame(() => inputRefs.current[focusId]?.focus())
      }
    }
  }

  const updateBlockText = (id: string, text: string) => {
    const idx = blocks.findIndex((b) => b.id === id)
    if (idx === -1) return
    const current = blocks[idx]
    if (!current || current.type === 'divider') return

    // Raccourcis de saisie Markdown en début de paragraphe
    if (current.type === 'paragraph') {
      if (text.startsWith('### ')) {
        const next = blocks.map((b) =>
          b.id === id
            ? { id, type: 'heading' as const, level: 3 as const, text: text.slice(4) }
            : b,
        )
        return commitBlocks(next, id)
      }
      if (text.startsWith('## ')) {
        const next = blocks.map((b) =>
          b.id === id
            ? { id, type: 'heading' as const, level: 2 as const, text: text.slice(3) }
            : b,
        )
        return commitBlocks(next, id)
      }
      if (text.startsWith('# ')) {
        const next = blocks.map((b) =>
          b.id === id
            ? { id, type: 'heading' as const, level: 1 as const, text: text.slice(2) }
            : b,
        )
        return commitBlocks(next, id)
      }
      if (text.startsWith('- [ ] ') || text.startsWith('[ ] ')) {
        const rest = text.startsWith('- [ ] ') ? text.slice(6) : text.slice(4)
        const next = blocks.map((b) =>
          b.id === id ? { id, type: 'todo' as const, checked: false, text: rest } : b,
        )
        return commitBlocks(next, id)
      }
      if (text.startsWith('- ')) {
        const next = blocks.map((b) =>
          b.id === id ? { id, type: 'bullet' as const, text: text.slice(2) } : b,
        )
        return commitBlocks(next, id)
      }
      if (text.startsWith('1. ')) {
        const next = blocks.map((b) =>
          b.id === id ? { id, type: 'numbered' as const, text: text.slice(3) } : b,
        )
        return commitBlocks(next, id)
      }
      if (text.startsWith('> ')) {
        const next = blocks.map((b) =>
          b.id === id ? { id, type: 'quote' as const, text: text.slice(2) } : b,
        )
        return commitBlocks(next, id)
      }
    }

    const next = blocks.map((b) => {
      if (b.id !== id || b.type === 'divider') return b
      return { ...b, text }
    })
    commitBlocks(next)
  }

  const setActiveBlockType = (type: MarkdownBlock['type'], level?: 1 | 2 | 3) => {
    if (mode === 'markdown') {
      const textarea = markdownRef.current
      if (!textarea) return
      const start = textarea.selectionStart
      const prefix =
        type === 'heading'
          ? `${'#'.repeat(level ?? 2)} `
          : type === 'bullet'
            ? '- '
            : type === 'numbered'
              ? '1. '
              : type === 'todo'
                ? '- [ ] '
                : type === 'quote'
                  ? '> '
                  : type === 'divider'
                    ? '\n---\n'
                    : ''
      const updated = `${value.slice(0, start)}${prefix}${value.slice(start)}`
      onChange(updated)
      return
    }

    const targetId = activeId ?? blocks.at(-1)?.id ?? null
    if (!targetId) {
      const created = makeBlock(type, '', { level })
      commitBlocks([...blocks, created], created.type === 'divider' ? null : created.id)
      return
    }
    if (type === 'divider') {
      const idx = blocks.findIndex((b) => b.id === targetId)
      const divider = makeBlock('divider')
      const trailing = makeBlock('paragraph', '')
      const next = [...blocks]
      next.splice(idx + 1, 0, divider, trailing)
      commitBlocks(next, trailing.id)
      return
    }
    const next = blocks.map((b) => {
      if (b.id !== targetId) return b
      const currentText = b.type === 'divider' ? '' : b.text
      // Passer d'un type de liste à un autre conserve le niveau d'imbrication.
      const depth = isListBlock(b) ? b.depth : undefined
      return { ...makeBlock(type, currentText, { level, depth }), id: b.id }
    })
    commitBlocks(next, targetId)
  }

  const wrapInline = (marker: string) => {
    const el =
      mode === 'markdown' ? markdownRef.current : activeId ? inputRefs.current[activeId] : null
    if (!el) return
    const start = el.selectionStart ?? 0
    const end = el.selectionEnd ?? 0
    const current = el.value
    const selected = current.slice(start, end) || 'texte'
    const nextValue = `${current.slice(0, start)}${marker}${selected}${marker}${current.slice(end)}`
    if (mode === 'markdown') {
      onChange(nextValue)
    } else if (activeId) {
      updateBlockText(activeId, nextValue)
    }
  }

  const handleKeyDown = (
    block: MarkdownBlock,
    index: number,
    event: KeyboardEvent<HTMLElement>,
  ) => {
    if (block.type === 'code' || block.type === 'table') return

    // Tab / Maj+Tab : imbriquer ou remonter un élément de liste (avec ses sous-éléments). Sans
    // effet possible, la touche garde son rôle de navigation au clavier.
    if (event.key === 'Tab' && isListBlock(block)) {
      const shifted = indentListItem(blocks, index, event.shiftKey ? -1 : 1)
      if (shifted) {
        event.preventDefault()
        commitBlocks(shifted, block.id)
      }
      return
    }

    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      if (isListBlock(block) && block.text === '') {
        // Élément vide : remonter d'un niveau, puis sortir de la liste au niveau racine.
        const outdented = indentListItem(blocks, index, -1)
        if (outdented) return commitBlocks(outdented, block.id)
        const next = blocks.map((b) => (b.id === block.id ? makeBlock('paragraph', '') : b))
        commitBlocks(next, next[index]?.id)
        return
      }
      const created = isListBlock(block)
        ? makeBlock(block.type, '', { depth: block.depth })
        : makeBlock('paragraph', '')
      const next = [...blocks]
      next.splice(index + 1, 0, created)
      commitBlocks(next, created.id)
      return
    }

    if (event.key === 'Backspace' && block.type !== 'divider' && block.text === '') {
      const el = inputRefs.current[block.id]
      if (el && el.selectionStart === 0 && el.selectionEnd === 0) {
        event.preventDefault()
        const outdented = indentListItem(blocks, index, -1)
        if (outdented) return commitBlocks(outdented, block.id)
        if (block.type !== 'paragraph') {
          const reverted = makeBlock('paragraph', '')
          const next = blocks.map((b) => (b.id === block.id ? reverted : b))
          commitBlocks(next, reverted.id)
          return
        }
        if (blocks.length > 1) {
          const prev = blocks[index - 1]
          const next = blocks.filter((b) => b.id !== block.id)
          commitBlocks(next, prev && prev.type !== 'divider' ? prev.id : next[0]?.id)
        }
      }
    }
  }

  const handlePaste = (block: MarkdownBlock, index: number, event: ClipboardEvent<HTMLElement>) => {
    const pasted = event.clipboardData.getData('text/plain')
    if (!pasted.includes('\n')) return
    event.preventDefault()
    const parsed = parseMarkdownToBlocks(pasted).map((b) => ({ ...b, id: nextBlockId() }))
    const next = [...blocks]
    if (block.type !== 'divider' && block.text.trim() === '') {
      next.splice(index, 1, ...parsed)
    } else {
      next.splice(index + 1, 0, ...parsed)
    }
    const last = parsed.at(-1)
    commitBlocks(next, last && last.type !== 'divider' ? last.id : null)
  }

  const listLayout = layoutListItems(blocks)

  return (
    <div className="tk-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-2 px-3 py-2">
        <div className="flex flex-wrap items-center gap-0.5">
          <Button
            variant="ghost"
            iconOnly
            title="Titre 1"
            aria-label="Titre 1"
            onClick={() => setActiveBlockType('heading', 1)}
            className="h-7 w-7"
          >
            <Heading1 size={15} aria-hidden />
          </Button>
          <Button
            variant="ghost"
            iconOnly
            title="Titre 2"
            aria-label="Titre 2"
            onClick={() => setActiveBlockType('heading', 2)}
            className="h-7 w-7"
          >
            <Heading2 size={15} aria-hidden />
          </Button>
          <Button
            variant="ghost"
            iconOnly
            title="Titre 3"
            aria-label="Titre 3"
            onClick={() => setActiveBlockType('heading', 3)}
            className="h-7 w-7"
          >
            <Heading3 size={15} aria-hidden />
          </Button>
          <Button
            variant="ghost"
            iconOnly
            title="Paragraphe"
            aria-label="Paragraphe"
            onClick={() => setActiveBlockType('paragraph')}
            className="h-7 w-7"
          >
            <Pilcrow size={14} aria-hidden />
          </Button>
          <span className="mx-1 h-4 w-px bg-border-strong" aria-hidden />
          <Button
            variant="ghost"
            iconOnly
            title="Gras (**texte**)"
            aria-label="Gras"
            onClick={() => wrapInline('**')}
            className="h-7 w-7"
          >
            <Bold size={14} aria-hidden />
          </Button>
          <Button
            variant="ghost"
            iconOnly
            title="Italique (*texte*)"
            aria-label="Italique"
            onClick={() => wrapInline('*')}
            className="h-7 w-7"
          >
            <Italic size={14} aria-hidden />
          </Button>
          <Button
            variant="ghost"
            iconOnly
            title="Code inline (`code`)"
            aria-label="Code inline"
            onClick={() => wrapInline('`')}
            className="h-7 w-7"
          >
            <Code size={14} aria-hidden />
          </Button>
          <span className="mx-1 h-4 w-px bg-border-strong" aria-hidden />
          <Button
            variant="ghost"
            iconOnly
            title="Liste à puces"
            aria-label="Liste à puces"
            onClick={() => setActiveBlockType('bullet')}
            className="h-7 w-7"
          >
            <List size={15} aria-hidden />
          </Button>
          <Button
            variant="ghost"
            iconOnly
            title="Liste numérotée"
            aria-label="Liste numérotée"
            onClick={() => setActiveBlockType('numbered')}
            className="h-7 w-7"
          >
            <ListOrdered size={15} aria-hidden />
          </Button>
          <Button
            variant="ghost"
            iconOnly
            title="Case à cocher / action"
            aria-label="Case à cocher"
            onClick={() => setActiveBlockType('todo')}
            className="h-7 w-7"
          >
            <CheckSquare size={15} aria-hidden />
          </Button>
          <Button
            variant="ghost"
            iconOnly
            title="Citation"
            aria-label="Citation"
            onClick={() => setActiveBlockType('quote')}
            className="h-7 w-7"
          >
            <Quote size={14} aria-hidden />
          </Button>
          <Button
            variant="ghost"
            iconOnly
            title="Bloc de code"
            aria-label="Bloc de code"
            onClick={() => setActiveBlockType('code')}
            className="h-7 w-7"
          >
            <Code2 size={15} aria-hidden />
          </Button>
          <Button
            variant="ghost"
            iconOnly
            title="Séparateur"
            aria-label="Séparateur"
            onClick={() => setActiveBlockType('divider')}
            className="h-7 w-7"
          >
            <Minus size={14} aria-hidden />
          </Button>
        </div>

        <SegmentedControl
          ariaLabel="Mode d'édition de note"
          value={mode}
          onChange={(nextMode) => {
            if (nextMode === 'rich') setBlocks(parseMarkdownToBlocks(value))
            setMode(nextMode)
          }}
          options={[
            { value: 'rich', label: 'Riche' },
            { value: 'markdown', label: 'Markdown' },
          ]}
        />
      </div>

      {mode === 'markdown' ? (
        <textarea
          ref={markdownRef}
          aria-label="Contenu Markdown"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          rows={14}
          className="min-h-[320px] w-full resize-y bg-surface p-4 font-mono text-[13px] leading-relaxed text-fg focus:outline-none"
        />
      ) : (
        <div className="flex min-h-[320px] flex-col gap-1.5 p-4">
          {blocks.map((block, index) => {
            const listItem = listLayout[index]
            const orderedNumber = listItem?.number ?? 0
            const depth = listItem?.depth ?? 0
            const isEditing = activeId === block.id

            if (block.type === 'divider') {
              return <hr key={block.id} className="my-2 border-border-strong" />
            }

            if (block.type === 'code') {
              return (
                <div
                  key={block.id}
                  className="rounded-lg border border-border bg-surface-2 p-3 font-mono text-xs"
                >
                  <textarea
                    ref={(el) => {
                      inputRefs.current[block.id] = el
                    }}
                    aria-label="Bloc de code"
                    value={block.text}
                    rows={Math.max(2, block.text.split('\n').length)}
                    onFocus={() => setActiveId(block.id)}
                    onChange={(event) => updateBlockText(block.id, event.target.value)}
                    placeholder="Code ou extrait brut…"
                    className="w-full resize-y bg-transparent text-fg focus:outline-none"
                  />
                </div>
              )
            }

            if (block.type === 'table') {
              return isEditing ? (
                <div
                  key={block.id}
                  className="rounded-lg border border-border bg-surface-2 p-3 font-mono text-xs"
                >
                  <textarea
                    ref={(el) => {
                      inputRefs.current[block.id] = el
                    }}
                    aria-label="Tableau Markdown"
                    value={block.text}
                    autoFocus
                    rows={Math.max(3, block.text.split('\n').length)}
                    onChange={(event) => updateBlockText(block.id, event.target.value)}
                    onBlur={() => setActiveId(null)}
                    className="w-full resize-y bg-transparent text-fg focus:outline-none"
                  />
                </div>
              ) : (
                // Zone « bouton » et non <button> : le tableau peut contenir des liens cliquables.
                <div
                  key={block.id}
                  role="button"
                  tabIndex={0}
                  aria-label="Modifier le tableau"
                  onClick={(event) => {
                    if ((event.target as HTMLElement).closest('a')) return
                    setActiveId(block.id)
                  }}
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget) return
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      setActiveId(block.id)
                    }
                  }}
                  className="cursor-text rounded-md px-1.5 py-0.5 text-sm"
                >
                  <MarkdownTableView text={block.text} />
                </div>
              )
            }

            const textStyle =
              block.type === 'heading'
                ? block.level === 1
                  ? 'text-xl font-bold text-fg'
                  : block.level === 2
                    ? 'text-lg font-semibold text-fg'
                    : 'text-base font-semibold text-fg-2'
                : block.type === 'quote'
                  ? 'italic text-fg-2'
                  : 'text-sm text-fg'

            return (
              <div
                key={block.id}
                className={cx(
                  'group flex items-start gap-2 rounded-md px-1.5 py-0.5 transition-colors',
                  block.type === 'quote' && 'border-l-2 border-teal pl-3',
                  isEditing && 'bg-surface-2/60',
                )}
                style={depth > 0 ? { marginLeft: `${depth * 1.5}rem` } : undefined}
              >
                {block.type === 'bullet' ? (
                  <span
                    aria-hidden
                    className={cx(
                      'mt-2 size-1.5 shrink-0',
                      depth % 3 === 0 && 'rounded-full bg-pink',
                      depth % 3 === 1 && 'rounded-full border border-pink',
                      depth % 3 === 2 && 'bg-pink',
                    )}
                  />
                ) : null}
                {block.type === 'numbered' ? (
                  <span className="mt-0.5 w-5 shrink-0 text-right text-xs font-semibold text-muted tk-tabular">
                    {orderedNumber}.
                  </span>
                ) : null}
                {block.type === 'todo' ? (
                  <input
                    type="checkbox"
                    aria-label={block.text || 'Action à faire'}
                    checked={block.checked}
                    onChange={(event) => {
                      const checked = event.target.checked
                      commitBlocks(
                        blocks.map((b) =>
                          b.id === block.id && b.type === 'todo' ? { ...b, checked } : b,
                        ),
                      )
                    }}
                    className="mt-1 size-4 shrink-0 accent-[var(--tk-pink)]"
                  />
                ) : null}

                <div className="min-w-0 flex-1">
                  {isEditing ? (
                    <input
                      ref={(el) => {
                        inputRefs.current[block.id] = el
                      }}
                      value={block.text}
                      autoFocus
                      onChange={(event) => updateBlockText(block.id, event.target.value)}
                      onBlur={() => setActiveId(null)}
                      onKeyDown={(event) => handleKeyDown(block, index, event)}
                      onPaste={(event) => handlePaste(block, index, event)}
                      placeholder={index === 0 ? placeholder : '…'}
                      className={cx(
                        'w-full bg-transparent focus:outline-none',
                        textStyle,
                        block.type === 'todo' && block.checked && 'line-through text-muted',
                      )}
                    />
                  ) : (
                    // Zone « bouton » et non <button> : elle peut contenir des liens cliquables.
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setActiveId(block.id)}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          setActiveId(block.id)
                        }
                      }}
                      className={cx(
                        'block w-full cursor-text text-left',
                        textStyle,
                        block.type === 'todo' && block.checked && 'line-through text-muted',
                      )}
                    >
                      <InlineFormatted text={block.text} />
                    </div>
                  )}
                </div>

                {onConvertToTask &&
                (block.type === 'todo' || block.type === 'bullet') &&
                block.text.trim() !== '' ? (
                  <button
                    type="button"
                    title="Convertir cette ligne en tâche planifiée"
                    onClick={() => onConvertToTask(plainTextFromInline(block.text))}
                    className="shrink-0 rounded border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-teal opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100 hover:border-border-strong"
                  >
                    → Tâche
                  </button>
                ) : null}
              </div>
            )
          })}

          <button
            type="button"
            onClick={() => {
              const added = makeBlock('paragraph', '')
              commitBlocks([...blocks, added], added.id)
            }}
            className="mt-2 inline-flex items-center gap-1 self-start rounded px-1.5 py-1 text-xs text-muted hover:bg-surface-2 hover:text-fg"
          >
            <Plus size={13} aria-hidden />
            Ajouter une ligne
          </button>
        </div>
      )}
    </div>
  )
}
