import { useEffect, useRef, useState } from 'react'

// A form field that starts from a saved value which may arrive late or change
// under it (a refetch). A new saved value replaces the field only if the user
// hasn't changed it since the last one. `undefined` means not loaded yet.
export const useSeededField = (saved: string | undefined) => {
  const [value, setValue] = useState(saved ?? '')
  const lastSaved = useRef(saved ?? '')

  useEffect(() => {
    if (saved === undefined) return
    const previous = lastSaved.current
    lastSaved.current = saved
    setValue(current => (current === previous ? saved : current))
  }, [saved])

  return [value, setValue] as const
}
