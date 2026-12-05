import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { tr } from '../lib/i18n'
import { Icon } from './Icon'

/**
 * Full-screen trailer. Nothing is loaded from YouTube until the user asks for
 * it, and then from the no-cookie host.
 */
export function Trailer({ videoKey, title, onClose }: { videoKey: string; title: string; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    close.current?.focus()
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = before
    }
  }, [onClose])

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Trailer: ${title}`} className="finale fixed inset-0 z-[75] flex flex-col bg-black">
      <div className="flex items-center justify-between gap-3 px-4 py-3" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}>
        <span className="truncate text-sm text-white/70">{title}</span>
        <button ref={close} onClick={onClose} aria-label={tr('Schließen', 'Close')} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-white">
          <Icon name="close" size={20} />
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center pb-6" onClick={onClose}>
        {navigator.onLine ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${videoKey}?autoplay=1&rel=0&playsinline=1`}
            title={`Trailer: ${title}`}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="aspect-video max-h-full w-full max-w-6xl border-0"
          />
        ) : (
          <p className="text-sm text-white/70">{tr('Offline – der Trailer braucht eine Verbindung.', 'You are offline — the trailer needs a connection.')}</p>
        )}
      </div>
    </div>,
    document.body,
  )
}
