import { useState } from 'react'
import { tr } from '../lib/i18n'
import { localDayKey } from '../lib/showLogic'
import { dayToIso } from '../lib/dates'

/** "When did you finish it?" — null means: no idea. */
export function WhenFinished({ disabled, onPick }: { disabled: boolean; onPick: (iso: string | null) => void }) {
  const [custom, setCustom] = useState('')
  const today = localDayKey(new Date().toISOString())
  const yesterday = () => new Date(Date.now() - 864e5).toISOString()
  const chip = 'rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-50'

  return (
    <div className="w-full">
      <p className="mb-2 text-sm text-muted">{tr('Wann hast du es beendet?', 'When did you finish it?')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={disabled} onClick={() => onPick(new Date().toISOString())} className={chip}>
          {tr('Heute', 'Today')}
        </button>
        <button type="button" disabled={disabled} onClick={() => onPick(yesterday())} className={chip}>
          {tr('Gestern', 'Yesterday')}
        </button>
        <input
          type="date"
          max={today}
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          aria-label={tr('Datum wählen', 'Pick a date')}
          className="rounded-lg border border-border bg-surface px-2 py-1.5 text-sm"
        />
        {custom && (
          <button
            type="button"
            disabled={disabled || custom > today}
            onClick={() => onPick(dayToIso(custom))}
            className="rounded-lg bg-accent px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {tr('Übernehmen', 'Use date')}
          </button>
        )}
        <button type="button" disabled={disabled} onClick={() => onPick(null)} className={chip + ' text-muted'}>
          {tr('Weiß ich nicht', 'Don’t know')}
        </button>
      </div>
    </div>
  )
}
