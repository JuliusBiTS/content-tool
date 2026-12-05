import { NavLink } from 'react-router-dom'
import clsx from 'clsx'
import { Icon, type IconName } from './Icon'
import { SyncPill } from './SyncPill'
import { useUnseenAired } from '../hooks/useAiring'
import { tr } from '../lib/i18n'

const links: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: tr('Weiterschauen', 'Continue'), icon: 'play' },
  { to: '/upcoming', label: tr('Diese Woche', 'This week'), icon: 'calendar' },
  { to: '/discover', label: tr('Entdecken', 'Discover'), icon: 'compass' },
  { to: '/library', label: tr('Bibliothek', 'Library'), icon: 'library' },
  { to: '/lists', label: tr('Listen', 'Lists'), icon: 'list' },
  { to: '/history', label: tr('Verlauf', 'History'), icon: 'history' },
  { to: '/stats', label: tr('Statistik', 'Stats'), icon: 'chart' },
  { to: '/profile', label: tr('Profil', 'Profile'), icon: 'user' },
]

export function Logo({ className }: { className?: string }) {
  return (
    <span className={'grid place-items-center rounded-xl bg-gradient-to-br from-accent to-[#4b2fd6] text-white shadow-lg shadow-accent/30 ' + (className ?? '')}>
      <Icon name="play" size="55%" />
    </span>
  )
}

export function SideNav({ onAdd }: { onAdd: () => void }) {
  const unseen = useUnseenAired()
  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-white/5 bg-bg px-4 py-6 lg:flex">
      <div className="mb-7 flex items-center gap-2.5 px-2">
        <Logo className="h-8 w-8" />
        <span className="font-display text-lg font-bold tracking-tight">MediaLog</span>
      </div>

      <button
        onClick={onAdd}
        className="mb-5 flex items-center justify-center gap-2 rounded-xl bg-accent py-2.5 font-semibold text-white shadow-lg shadow-accent/25 transition-[filter,transform] hover:brightness-110 active:scale-[0.98]"
      >
        <Icon name="plus" size={18} /> {tr('Hinzufügen', 'Add')}
      </button>

      <nav className="flex flex-col gap-1">
        {links.map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            end={l.to === '/'}
            className={({ isActive }) =>
              clsx(
                'group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors',
                isActive ? 'bg-white/[0.07] font-medium text-text' : 'text-muted hover:bg-white/[0.04] hover:text-text',
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive && <span className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-accent shadow-[0_0_10px_var(--color-accent)]" />}
                <Icon name={l.icon} size={19} className={isActive ? 'text-accent' : ''} />
                <span className="flex-1">{l.label}</span>
                {l.to === '/upcoming' && unseen > 0 && (
                  <span className="min-w-5 rounded-full bg-danger px-1 text-center text-[11px] font-semibold leading-5 text-white">
                    {unseen > 9 ? '9+' : unseen}
                  </span>
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto px-3">
        <SyncPill />
      </div>
    </aside>
  )
}
