import {
  FileText,
  FolderKanban,
  Inbox,
  KanbanSquare,
  LayoutDashboard,
  Tags,
  type LucideIcon,
} from 'lucide-react'

export type NavKey = 'cockpit' | 'inbox' | 'planning' | 'projects' | 'transverse' | 'notes'

export interface NavItem {
  key: NavKey
  path: string
  icon: LucideIcon
  /** Jalon cible si la page est encore un aperçu. */
  milestone?: string
}

export const NAV_ITEMS: readonly NavItem[] = [
  { key: 'cockpit', path: '/', icon: LayoutDashboard },
  { key: 'inbox', path: '/inbox', icon: Inbox },
  { key: 'planning', path: '/planning', icon: KanbanSquare },
  { key: 'projects', path: '/projects', icon: FolderKanban },
  { key: 'transverse', path: '/transverse', icon: Tags },
  { key: 'notes', path: '/notes', icon: FileText },
]

export const SETTINGS_PATH = '/settings'

export function isActivePath(location: string, path: string): boolean {
  if (path === '/') return location === '/'
  return location === path || location.startsWith(`${path}/`)
}
