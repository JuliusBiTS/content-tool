import type { Item, SeasonMeta } from './types'
import { tr } from './i18n'

export const EPISODIC: Item['kind'][] = ['series', 'anime']

/** Real seasons (excludes specials / season 0), sorted. */
export function realSeasons(item: Item): SeasonMeta[] {
  return (item.metadata.seasons ?? [])
    .filter((s) => s.number > 0 && s.episodeCount > 0)
    .sort((a, b) => a.number - b.number)
}

export function totalEpisodes(item: Item): number | null {
  const seasons = realSeasons(item)
  if (seasons.length) return seasons.reduce((n, s) => n + s.episodeCount, 0)
  return item.total_units
}

/** Convert an absolute episode index (1-based) to { season, episode }. */
export function absoluteToSeasonEpisode(
  item: Item,
  absolute: number,
): { season: number; episode: number } | null {
  const seasons = realSeasons(item)
  if (!seasons.length) return null
  let remaining = absolute
  for (const s of seasons) {
    if (remaining <= s.episodeCount) return { season: s.number, episode: remaining }
    remaining -= s.episodeCount
  }
  const last = seasons[seasons.length - 1]
  return { season: last.number, episode: last.episodeCount }
}

/** Human label for where the user currently is. */
export function positionLabel(item: Item): string {
  const pos = item.current_position
  switch (item.kind) {
    case 'movie': {
      if (item.status === 'done') return tr('Gesehen', 'Watched')
      if (pos <= 0) return tr('Nicht gestartet', 'Not started')
      if (!item.total_units) return tr('Angesehen', 'Started')
      return `${Math.round((pos / item.total_units) * 100)}%`
    }
    case 'book': {
      if (!item.total_units) return tr(`Seite ${pos}`, `Page ${pos}`)
      return tr(`S. ${pos} / ${item.total_units}`, `p. ${pos} / ${item.total_units}`)
    }
    case 'manga': {
      if (pos <= 0) return tr('Noch nicht gestartet', 'Not started yet')
      return item.total_units
        ? tr(`Kap. ${pos} / ${item.total_units}`, `Ch. ${pos} / ${item.total_units}`)
        : tr(`Kapitel ${pos}`, `Chapter ${pos}`)
    }
    default: {
      if (pos <= 0) return tr('Noch nicht gestartet', 'Not started yet')
      if (item.metadata.absoluteNumbering) {
        const t = totalEpisodes(item)
        return t ? tr(`Folge ${pos} / ${t}`, `Episode ${pos} / ${t}`) : tr(`Folge ${pos}`, `Episode ${pos}`)
      }
      const se = absoluteToSeasonEpisode(item, pos)
      if (se) return `S${se.season} E${se.episode}`
      return tr(`Folge ${pos}`, `Episode ${pos}`)
    }
  }
}

/** Label for the primary "+1" button. */
export function nextActionLabel(item: Item): string {
  const next = item.current_position + 1
  switch (item.kind) {
    case 'movie':
      return item.current_position > 0
        ? tr('Erneut ansehen', 'Watch again')
        : tr('Als gesehen markieren', 'Mark as watched')
    case 'book':
      return tr('+10 Seiten', '+10 pages')
    case 'manga':
      return tr(`Kapitel ${next}`, `Chapter ${next}`)
    default: {
      if (item.metadata.absoluteNumbering) return tr(`Folge ${next}`, `Episode ${next}`)
      const se = absoluteToSeasonEpisode(item, next)
      return se ? `S${se.season} E${se.episode}` : tr(`Folge ${next}`, `Episode ${next}`)
    }
  }
}

/** How much a single "+1" tap advances the position. */
export function stepSize(item: Item): number {
  if (item.kind === 'book') return 10
  if (item.kind === 'movie') return item.total_units ?? 1
  return 1
}

function totalUnits(item: Item): number | null {
  return EPISODIC.includes(item.kind) ? totalEpisodes(item) : item.total_units
}

export function progressFraction(item: Item): number | null {
  const total = totalUnits(item)
  if (!total || total <= 0) return null
  return Math.max(0, Math.min(1, item.current_position / total))
}

export function isComplete(item: Item, nextPos: number): boolean {
  const total = totalUnits(item)
  if (!total) return false
  return nextPos >= total
}

/** Unit noun for the current kind, for labels. */
export function unitNoun(kind: Item['kind'], plural = false): string {
  switch (kind) {
    case 'movie':
      return plural ? tr('Filme', 'movies') : tr('Film', 'movie')
    case 'book':
      return plural ? tr('Seiten', 'pages') : tr('Seite', 'page')
    case 'manga':
      return plural ? tr('Kapitel', 'chapters') : tr('Kapitel', 'chapter')
    default:
      return plural ? tr('Folgen', 'episodes') : tr('Folge', 'episode')
  }
}
