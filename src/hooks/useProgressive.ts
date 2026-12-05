import { startTransition, useEffect, useState } from 'react'
import { useNavigationType } from 'react-router-dom'

/**
 * Long grids appear in two steps: what fills the screen at once, the rest right
 * after, without blocking taps. Coming *back* renders everything immediately,
 * so the scroll position (and the returning poster) land where they were.
 */
export function useProgressive<T>(rows: T[] | undefined, first = 60): T[] | undefined {
  const returning = useNavigationType() === 'POP'
  const [all, setAll] = useState(returning)
  const ready = rows !== undefined

  useEffect(() => {
    if (all || !ready) return
    // let the first screenful reach the display before building the rest
    const t = setTimeout(() => startTransition(() => setAll(true)), 60)
    return () => clearTimeout(t)
  }, [all, ready])

  return all ? rows : rows?.slice(0, first)
}
