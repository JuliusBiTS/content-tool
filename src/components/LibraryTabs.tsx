import { NavLink } from 'react-router-dom'
import clsx from 'clsx'
import { tr } from '../lib/i18n'

/**
 * Bibliothek ⇄ Verlauf switch for small screens, where the bottom bar has no
 * room for a sixth entry. On desktop both live in the sidebar.
 */
export function LibraryTabs() {
  const tab = (to: string, label: string) => (
    <NavLink
      to={to}
      replace
      className={({ isActive }) =>
        clsx(
          'flex-1 rounded-md py-1.5 text-center text-sm',
          isActive ? 'bg-accent-soft font-medium text-text' : 'text-muted',
        )
      }
    >
      {label}
    </NavLink>
  )

  return (
    <div className="mb-4 flex gap-1 rounded-lg border border-border bg-surface p-1 lg:hidden">
      {tab('/library', tr('Bibliothek', 'Library'))}
      {tab('/lists', tr('Listen', 'Lists'))}
      {tab('/history', tr('Verlauf', 'History'))}
    </div>
  )
}
