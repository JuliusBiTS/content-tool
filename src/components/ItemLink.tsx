import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { morphToItem } from '../lib/morph'

/** A link to a title; a poster inside it flies to the detail page. */
export function ItemLink({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  const navigate = useNavigate()
  const to = `/item/${id}`
  return (
    <Link
      to={to}
      data-item={id}
      className={className}
      onClick={(e) => {
        // new tab / window: leave it to the browser
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        morphToItem(e.currentTarget, id, () => void navigate(to))
      }}
    >
      {children}
    </Link>
  )
}
