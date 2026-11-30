import { CheckCircle2, Settings } from 'lucide-react'
import { Link } from 'wouter'
import { SETTINGS_PATH } from '../../app/navigation'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { PageHeader } from '../../components/ui/PageHeader'
import { useT } from '../../i18n'

/** Page d'attente pour les sections des jalons M3 à M6. */
export function SectionPreviewPage({ section }: { section: 'inbox' | 'planning' }) {
  const t = useT()
  const copy = t.sections[section]

  return (
    <>
      <PageHeader
        title={copy.title}
        subtitle={copy.subtitle}
        actions={<Badge tone="accent">{t.sections.milestoneBadge(copy.milestone)}</Badge>}
      />
      <Card accent title={t.sections.plannedTitle}>
        <ul className="flex flex-col gap-2.5 text-sm text-fg-2">
          {copy.highlights.map((item) => (
            <li key={item} className="flex items-start gap-2.5">
              <CheckCircle2 size={16} aria-hidden className="mt-0.5 shrink-0 text-teal" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
        <div className="mt-5 border-t border-border pt-4">
          <Link href={SETTINGS_PATH} className="tk-btn tk-btn--secondary inline-flex">
            <Settings size={15} aria-hidden />
            {t.sections.openSettings}
          </Link>
        </div>
      </Card>
    </>
  )
}
