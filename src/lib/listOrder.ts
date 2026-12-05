/**
 * Order of a shared list. Entries carry a floating position, so moving one
 * entry rewrites only that row — two people reordering rarely collide.
 */
import type { ListEntry } from './types'

/** smallest gap we still split; below that the whole list is renumbered */
const MIN_GAP = 1e-6

export const byPosition = (a: ListEntry, b: ListEntry) =>
  a.position - b.position || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)

/** What is still to watch (in the chosen order) and what was ticked off (newest first). */
export function splitEntries(entries: ListEntry[]): { open: ListEntry[]; watched: ListEntry[] } {
  const open = entries.filter((e) => !e.watched_at).sort(byPosition)
  const watched = entries
    .filter((e) => !!e.watched_at)
    .sort((a, b) => b.watched_at!.localeCompare(a.watched_at!))
  return { open, watched }
}

export const nextPosition = (entries: ListEntry[]): number =>
  entries.reduce((m, e) => Math.max(m, e.position), 0) + 1

/**
 * New positions after dragging `id` to index `to` of the (sorted) open entries.
 * Usually just the moved entry; all of them when the gap has been used up.
 */
export function planMove(open: ListEntry[], id: string, to: number): Map<string, number> {
  const from = open.findIndex((e) => e.id === id)
  const target = Math.max(0, Math.min(open.length - 1, to))
  if (from < 0 || from === target) return new Map()

  const rest = open.filter((e) => e.id !== id)
  const before = rest[target - 1]?.position
  const after = rest[target]?.position

  if (before == null) return new Map([[id, after! - 1]])
  if (after == null) return new Map([[id, before + 1]])
  if (after - before > MIN_GAP * 2) return new Map([[id, (before + after) / 2]])

  const order = [...rest.slice(0, target), open[from], ...rest.slice(target)]
  return new Map(order.map((e, i) => [e.id, i + 1]))
}
