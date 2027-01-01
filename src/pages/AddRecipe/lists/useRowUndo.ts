import { Dispatch, SetStateAction, useCallback, useState } from 'react'

type Row = { id: string }

// The last change to a list that Undo can take back. It describes that one
// change, not the list as it was, so edits made since then survive an undo.
export type RowUndo<T extends Row> =
  | { kind: 'removed'; row: T; afterId: string | null; text: string }
  | { kind: 'added'; ids: string[]; text: string }

export const undoChange = <T extends Row>(list: T[], undo: RowUndo<T>): T[] => {
  if (undo.kind === 'added') return list.filter(row => !undo.ids.includes(row.id))
  if (list.some(row => row.id === undo.row.id)) return list
  const at = undo.afterId === null ? 0 : list.findIndex(r => r.id === undo.afterId) + 1
  // The row it followed is gone too, so it goes at the end.
  const index = undo.afterId !== null && at === 0 ? list.length : at
  return [...list.slice(0, index), undo.row, ...list.slice(index)]
}

export const useRowUndo = <T extends Row>(
  setList: Dispatch<SetStateAction<T[]>>
) => {
  const [undo, setUndo] = useState<RowUndo<T> | null>(null)

  const noteRemoved = useCallback((list: T[], id: string, name: string) => {
    const at = list.findIndex(row => row.id === id)
    if (at < 0) return
    setUndo({
      kind: 'removed',
      row: list[at],
      afterId: at ? list[at - 1].id : null,
      text: `Removed ${name}`,
    })
  }, [])

  // One row is as easy to remove as to undo, so only a pasted list offers it.
  const noteAdded = useCallback((rows: T[], noun: string) => {
    const count = rows.filter(row => !('label' in row)).length
    setUndo(
      rows.length > 1
        ? {
            kind: 'added',
            ids: rows.map(row => row.id),
            text: `Added ${count} ${noun}${count === 1 ? '' : 's'}`,
          }
        : null
    )
  }, [])

  const takeBack = useCallback(() => {
    if (!undo) return
    setList(list => undoChange(list, undo))
    setUndo(null)
  }, [undo, setList])

  return { undo, noteRemoved, noteAdded, takeBack }
}
