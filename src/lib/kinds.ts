import type { MediaKind } from './types'
import { tr } from './i18n'

export const KIND_EMOJI: Record<MediaKind, string> = {
  series: '📺',
  movie: '🎬',
  anime: '🌸',
  book: '📖',
  manga: '📚',
}

export const KIND_LABEL: Record<MediaKind, string> = {
  series: tr('Serie', 'Series'),
  movie: tr('Film', 'Movie'),
  anime: 'Anime',
  book: tr('Buch', 'Book'),
  manga: 'Manga',
}

export const KIND_LABEL_PLURAL: Record<MediaKind, string> = {
  series: tr('Serien', 'Series'),
  movie: tr('Filme', 'Movies'),
  anime: 'Anime',
  book: tr('Bücher', 'Books'),
  manga: 'Manga',
}

export const ALL_KINDS: MediaKind[] = ['series', 'movie', 'anime', 'manga', 'book']
