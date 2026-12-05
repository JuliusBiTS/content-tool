import { useRef, useState, type ReactNode } from 'react'
import { tr } from '../lib/i18n'
import { Icon } from './Icon'

/**
 * Drag to reorder with mouse or finger (by the handle, so the page still
 * scrolls), plus arrow keys on the focused handle.
 */
export function SortableList<T extends { id: string }>({
  rows,
  onMove,
  render,
}: {
  rows: T[]
  onMove: (id: string, toIndex: number) => void
  render: (row: T) => ReactNode
}) {
  const nodes = useRef(new Map<string, HTMLLIElement>())
  const [drag, setDrag] = useState<{ id: string; from: number; to: number; dy: number; height: number } | null>(null)
  const start = useRef<{ y: number; mids: number[] }>({ y: 0, mids: [] })

  function down(e: React.PointerEvent, id: string, index: number) {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const rects = rows.map((r) => nodes.current.get(r.id)!.getBoundingClientRect())
    start.current = { y: e.clientY, mids: rects.map((r) => r.top + r.height / 2) }
    setDrag({ id, from: index, to: index, dy: 0, height: rects[index].height + 8 })
  }

  function move(e: React.PointerEvent) {
    if (!drag) return
    const dy = e.clientY - start.current.y
    const mids = start.current.mids
    const here = mids[drag.from] + dy
    let to = drag.from
    while (to < mids.length - 1 && here > mids[to + 1]) to++
    while (to > 0 && here < mids[to - 1]) to--
    setDrag({ ...drag, dy, to })
  }

  function up() {
    if (drag && drag.to !== drag.from) onMove(drag.id, drag.to)
    setDrag(null)
  }

  /** how far a resting row steps aside for the dragged one */
  const shift = (index: number) => {
    if (!drag) return 0
    if (index > drag.from && index <= drag.to) return -drag.height
    if (index < drag.from && index >= drag.to) return drag.height
    return 0
  }

  return (
    <ul className="space-y-2">
      {rows.map((row, index) => {
        const dragged = drag?.id === row.id
        return (
          <li
            key={row.id}
            ref={(el) => {
              if (el) nodes.current.set(row.id, el)
              else nodes.current.delete(row.id)
            }}
            style={{ transform: `translateY(${dragged ? drag.dy : shift(index)}px)` }}
            className={
              'flex items-stretch rounded-card border bg-surface ' +
              (dragged ? 'relative z-10 border-accent shadow-2xl' : 'border-border ' + (drag ? 'transition-transform' : ''))
            }
          >
            <button
              type="button"
              aria-label={tr('Verschieben (ziehen oder Pfeiltasten)', 'Reorder (drag or arrow keys)')}
              onPointerDown={(e) => down(e, row.id, index)}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={() => setDrag(null)}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
                e.preventDefault()
                onMove(row.id, index + (e.key === 'ArrowUp' ? -1 : 1))
              }}
              className="flex w-9 shrink-0 cursor-grab touch-none select-none flex-col items-center justify-center text-muted active:cursor-grabbing"
            >
              <span className="text-xs tabular-nums">{index + 1}</span>
              <Icon name="grip" size={18} />
            </button>
            <div className="min-w-0 flex-1">{render(row)}</div>
          </li>
        )
      })}
    </ul>
  )
}
