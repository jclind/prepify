// What the server accepts, two weeks (MAX_TIME_MINUTES in
// server/util/recipeLimits.js).
export const MAX_TIME_MINUTES = 60 * 24 * 14

// Reads a typed time as whole minutes: "90", "90 min", "1h 30m", "1 hr", "1:30".
// Null when the text isn't a time, or is longer than a recipe may take.
export const parseMinutes = (raw: string): number | null => {
  const text = raw.trim().toLowerCase()
  const clock = text.match(/^(\d{1,3}):([0-5]\d)$/)
  const parts =
    clock ??
    text.match(
      /^(?:(\d+(?:\.\d+)?)\s*h(?:(?:ou)?rs?)?)?\s*(?:(\d+)\s*(?:m(?:in(?:ute)?s?)?)?)?$/
    )
  if (!text || !parts) return null
  const minutes = Math.round(Number(parts[1] ?? 0) * 60) + Number(parts[2] ?? 0)
  return minutes <= MAX_TIME_MINUTES ? minutes : null
}
