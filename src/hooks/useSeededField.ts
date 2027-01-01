import { useState } from 'react'

// A form field that starts from a saved value which may arrive late or change
// under it (a refetch). A new saved value replaces the field only if the user
// hasn't changed it since the last one. `undefined` means not loaded yet, and
// shows `empty`. Updated while rendering, not in an effect, so there's no frame
// where the saved value is in and the field still looks edited.
export const useSeededField = <T extends string | boolean>(saved: T | undefined, empty: T) => {
  const [value, setValue] = useState<T>(saved ?? empty)
  const [lastSaved, setLastSaved] = useState<T>(saved ?? empty)

  if (saved !== undefined && saved !== lastSaved) {
    setLastSaved(saved)
    if (value === lastSaved) setValue(saved)
  }

  return [value, setValue] as const
}
