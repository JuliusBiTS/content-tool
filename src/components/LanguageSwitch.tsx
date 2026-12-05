import { useState } from 'react'
import { getLang, type Lang } from '../lib/i18n'
import { chooseLanguage } from '../lib/language'

/** each language names itself, so it can be found from either side */
const OPTIONS: { key: Lang; label: string }[] = [
  { key: 'en', label: 'English' },
  { key: 'de', label: 'Deutsch' },
]

export function LanguageSwitch({ signedIn }: { signedIn: boolean }) {
  const [busy, setBusy] = useState(false)
  const active = getLang()

  return (
    <div
      role="radiogroup"
      aria-label="Language / Sprache"
      className="inline-flex gap-1 rounded-lg border border-border bg-surface-2 p-1"
    >
      {OPTIONS.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={active === o.key}
          lang={o.key}
          disabled={busy}
          onClick={() => {
            if (o.key === active) return
            setBusy(true)
            void chooseLanguage(o.key, signedIn).finally(() => setBusy(false))
          }}
          className={
            'rounded-md px-3 py-1.5 text-sm ' +
            (active === o.key ? 'bg-accent-soft font-medium text-text' : 'text-muted')
          }
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
