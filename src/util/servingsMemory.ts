// The serving size a reader chose on a recipe page, remembered in this browser.
//
// D8 of the 2026-11-06 review fix plan (CR-13): remember only a size the reader
// changed, and forget it when the author changes the recipe's base servings.
// Each entry records the base it was chosen against, so a recipe that went from
// 4 to 6 servings shows 6 again instead of a size picked for the old base.
// Entries saved before this (no baseServings) were written on every visit, not
// chosen, so they're ignored and dropped on the next write.

const KEY = 'recipeServings'

type Entry = { recipeId: string; numServings: number; baseServings: number }

// window.localStorage throws SecurityError when the browser blocks site data,
// and JSON.parse throws on a corrupt value. Either way there's nothing
// remembered; the recipe page must still render.
function readEntries(): Entry[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeEntries(entries: Entry[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(entries))
  } catch {
    // Storage blocked or full. Remembering is best-effort.
  }
}

// The size the reader chose for this recipe, or null to show the base.
export function readRememberedServings(recipeId: string, baseServings: number): number | null {
  const entry = readEntries().find(e => e.recipeId === recipeId)
  if (!entry || entry.baseServings !== baseServings) return null
  return Number.isInteger(entry.numServings) && entry.numServings > 0 ? entry.numServings : null
}

// Call only when the reader changes the size. Choosing the base again forgets it.
export function rememberServings(recipeId: string, baseServings: number, numServings: number) {
  const others = readEntries().filter(
    e => e.recipeId !== recipeId && typeof e.baseServings === 'number'
  )
  writeEntries(
    numServings === baseServings ? others : [...others, { recipeId, numServings, baseServings }]
  )
}
