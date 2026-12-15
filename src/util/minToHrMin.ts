// Inverse of hrMinToMin: splits a stored minute total back into the
// { hours, minutes } shape TimeInput expects. Returns null for 0/null so the
// field renders empty (matching an unset prep/cook time).
export const minToHrMin = (
  totalMin: number | null
): { hours: number; minutes: number } | null => {
  if (!totalMin) return null
  return { hours: Math.floor(totalMin / 60), minutes: totalMin % 60 }
}

// Prep time is required, and 0 minutes is a valid answer (D9 of the 2026-11-06
// review fix plan), so a stored 0 comes back as a time instead of "unset". Cook
// time keeps minToHrMin: it's optional, and recipes store 0 when none was given.
export const prepMinToHrMin = (
  totalMin: number | null
): { hours: number; minutes: number } | null =>
  totalMin === 0 ? { hours: 0, minutes: 0 } : minToHrMin(totalMin)
