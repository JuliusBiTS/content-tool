/** "You just finished something": announced by the write path, shown by <Finale />. */
import { formatHours } from './stats'
import { tr } from './i18n'
import { totalEpisodes } from './progress'
import type { Item } from './types'

type Listener = (itemId: string) => void
const listeners = new Set<Listener>()

export function onFinished(l: Listener): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function announceFinished(itemId: string): void {
  for (const l of listeners) l(itemId)
}

export interface FinaleFact {
  value: string
  label: string
}

const EPISODE_MINUTES = { series: 45, anime: 24 }

/** What the whole thing added up to. */
export function finaleFacts(item: Item, now = Date.now()): FinaleFact[] {
  const facts: FinaleFact[] = []
  const m = item.metadata
  if (item.kind === 'movie') {
    const minutes = m.runtimeMinutes ?? item.total_units
    if (minutes && minutes > 1) facts.push({ value: formatHours(minutes), label: tr('Laufzeit', 'running time') })
  } else if (item.kind === 'series' || item.kind === 'anime') {
    const episodes = totalEpisodes(item) ?? item.current_position
    if (episodes > 0) {
      facts.push({ value: String(episodes), label: episodes === 1 ? tr('Folge', 'episode') : tr('Folgen', 'episodes') })
      facts.push({ value: formatHours(episodes * (m.runtimeMinutes ?? EPISODE_MINUTES[item.kind])), label: tr('vor dem Bildschirm', 'on screen') })
    }
  } else if (item.current_position > 0) {
    facts.push({
      value: String(item.current_position),
      label: item.kind === 'book' ? tr('Seiten', 'pages') : tr('Kapitel', 'chapters'),
    })
  }
  const started = Date.parse(item.started_at ?? '')
  if (item.kind !== 'movie' && Number.isFinite(started)) {
    const days = Math.max(1, Math.ceil((Date.parse(item.finished_at ?? '') || now) / 864e5 - started / 864e5))
    facts.push({ value: String(days), label: days === 1 ? tr('Tag', 'day') : tr('Tage dabei', 'days') })
  }
  if (m.rewatches) facts.push({ value: `${m.rewatches + 1}×`, label: tr('durchlaufen', 'times through') })
  return facts
}
