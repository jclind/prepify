import React, { useCallback, useEffect, useRef, useState } from 'react'
import { reorder } from 'src/util/reorder'

type Row = { id: string }

// Reordering for the ingredient and step lists, three ways: drag the handle,
// press the arrow keys on it, or tap Reorder on a touch screen for up and down
// buttons. Each move is announced.
export const useReorder = <T extends Row>(
  list: T[],
  setList: (update: (list: T[]) => T[]) => void,
  nameOf: (row: T) => string
) => {
  const [sorting, setSorting] = useState(false)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [moved, setMoved] = useState('')
  const listRef = useRef<HTMLUListElement & HTMLOListElement>(null)
  // The control that moved the row, focused again once the row is in its new
  // place. Moving a focused element in the page drops its focus.
  const refocus = useRef<{ id: string; control: string } | null>(null)
  // The order when a drag started, to go back to if it's canceled.
  const orderBefore = useRef<string[]>([])

  useEffect(() => {
    const target = refocus.current
    if (!target) return
    refocus.current = null
    const row = listRef.current?.querySelector(`[data-row="${target.id}"]`)
    const wanted = row?.querySelector<HTMLButtonElement>(`[data-move="${target.control}"]`)
    // "Move up" is off for the first row, so "Move down" takes over.
    const button = wanted?.disabled
      ? row?.querySelector<HTMLButtonElement>('[data-move]:not(:disabled):not([data-move="drag"])')
      : wanted
    button?.focus()
  }, [list])

  // There's nothing to sort in a list of one, and the button to leave is gone.
  useEffect(() => {
    if (list.length < 2) setSorting(false)
  }, [list.length])

  const moveTo = useCallback(
    (id: string, to: number) =>
      setList(rows => {
        const from = rows.findIndex(row => row.id === id)
        return from < 0 || to < 0 || to >= rows.length || from === to
          ? rows
          : reorder(rows, from, to)
      }),
    [setList]
  )

  const moveBy = (id: string, by: -1 | 1, control: string) => {
    const from = list.findIndex(row => row.id === id)
    const to = from + by
    if (from < 0 || to < 0 || to >= list.length) return
    refocus.current = { id, control }
    moveTo(id, to)
    setMoved(`${nameOf(list[from])} is now ${to + 1} of ${list.length}`)
  }

  const handleProps = (id: string) => ({
    draggable: true,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
      e.preventDefault()
      moveBy(id, e.key === 'ArrowUp' ? -1 : 1, 'drag')
    },
    onDragStart: (e: React.DragEvent<HTMLElement>) => {
      const row = e.currentTarget.closest('[data-row]')
      e.dataTransfer.effectAllowed = 'move'
      // Firefox won't start a drag that carries nothing.
      e.dataTransfer.setData('text/x-recipe-row', id)
      if (row) e.dataTransfer.setDragImage(row, 12, 24)
      orderBefore.current = list.map(row => row.id)
      setDraggingId(id)
    },
    onDragEnd: (e: React.DragEvent) => {
      setDraggingId(null)
      // Escape, or a drop outside the list.
      if (e.dataTransfer.dropEffect !== 'none') return
      const order = orderBefore.current
      const place = (row: T) => {
        const at = order.indexOf(row.id)
        return at < 0 ? order.length : at
      }
      setList(rows => [...rows].sort((a, b) => place(a) - place(b)))
    },
  })

  const rowProps = (id: string) => ({
    'data-row': id,
    onDragOver: (e: React.DragEvent<HTMLElement>) => {
      if (!draggingId) return
      e.preventDefault()
      if (draggingId === id) return
      const to = list.findIndex(row => row.id === id)
      const from = list.findIndex(row => row.id === draggingId)
      // Past the middle of the row, or a tall row and a short one would keep
      // trading places under the pointer.
      const box = e.currentTarget.getBoundingClientRect()
      const past = e.clientY > box.top + box.height / 2
      if (from < to ? past : !past) moveTo(draggingId, to)
    },
  })

  // The gaps and the Undo notice count as the list too.
  const dropProps = {
    onDragOver: (e: React.DragEvent) => {
      if (draggingId) e.preventDefault()
    },
    onDrop: (e: React.DragEvent) => {
      if (draggingId) e.preventDefault()
    },
  }

  return {
    listRef,
    dropProps,
    sorting,
    setSorting,
    draggingId,
    moved,
    handleProps,
    rowProps,
    moveBy,
  }
}
