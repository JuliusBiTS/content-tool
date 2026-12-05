import { NavLink, useLocation } from 'react-router-dom'
import clsx from 'clsx'
import { Icon, type IconName } from './Icon'
import { useUnseenAired } from '../hooks/useAiring'
import { tr } from '../lib/i18n'

interface TabDef {
  to: string
  label: string
  icon: IconName
  /** other routes that belong to this tab (e.g. Verlauf lives under Bibliothek) */
  alsoActive?: string[]
}

const left: TabDef[] = [
  { to: '/', label: tr('Weiter', 'Continue'), icon: 'play' },
  { to: '/upcoming', label: tr('Diese Woche', 'This week'), icon: 'calendar' },
]
const right: TabDef[] = [
  { to: '/library', label: tr('Bibliothek', 'Library'), icon: 'library', alsoActive: ['/history', '/lists', '/join'] },
  { to: '/profile', label: tr('Profil', 'Profile'), icon: 'user' },
]

export function BottomNav({ onAdd }: { onAdd: () => void }) {
  const unseen = useUnseenAired()

  return (
    <nav
      // solid on purpose: blurring what scrolls underneath costs frames on phones
      className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-lg border-t border-white/10 bg-bg lg:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="grid grid-cols-5 items-center px-2">
        {left.map((it) => (
          <Tab key={it.to} {...it} badge={it.to === '/upcoming' ? unseen : 0} />
        ))}

        <div className="flex justify-center">
          <button
            onClick={onAdd}
            aria-label={tr('Hinzufügen', 'Add')}
            className="-mt-6 grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-accent to-[#5a3be6] text-white shadow-lg shadow-accent/40 ring-4 ring-bg transition-transform active:scale-90"
          >
            <Icon name="plus" size={26} />
          </button>
        </div>

        {right.map((it) => (
          <Tab key={it.to} {...it} />
        ))}
      </div>
    </nav>
  )
}

function Tab({ to, label, icon, badge = 0, alsoActive = [] }: TabDef & { badge?: number }) {
  const { pathname } = useLocation()
  const inGroup = alsoActive.some((p) => pathname.startsWith(p))
  return (
    <NavLink
      to={to}
      end={to === '/'}
      className={({ isActive }) =>
        clsx(
          'relative flex flex-col items-center gap-1 py-2.5 text-[11px] transition-colors',
          isActive || inGroup ? 'text-text [&>svg]:text-accent [&>svg]:drop-shadow-[0_0_8px_var(--color-accent)]' : 'text-muted',
        )
      }
    >
      <Icon name={icon} size={22} />
      {label}
      {badge > 0 && (
        <span className="absolute right-2 top-1 min-w-4 rounded-full bg-danger px-1 text-[10px] font-semibold leading-4 text-white">
          {badge > 9 ? '9+' : badge}
        </span>
      )}
    </NavLink>
  )
}
