import { MAX_SERVINGS } from 'src/util/recipeLimits'

// The servings box's text as a number, or null when it isn't a whole number
// from 1 to 1,000.
export const servingsCount = (text: string): number | null => {
  if (!/^\d{1,6}$/.test(text.trim())) return null
  const count = Number(text)
  return count >= 1 && count <= MAX_SERVINGS ? count : null
}
