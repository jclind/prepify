// Caps on a user's saved and made lists (D5 of the 2026-11-06 review fix plan,
// AC-7). Without them one account could grow its userRecipeData document
// without bound, toward Mongo's 16 MB document limit, and every read of the
// saved list would carry it. 2,000 is far past any real cook's list.
// Removing a saved recipe is always allowed.
const MAX_SAVED_RECIPES = 2000
const MAX_MADE_RECIPES = 2000

// A filter clause that matches only while the array at `field` holds fewer than
// `max` entries (or doesn't exist yet). Put it in the same filter as the push,
// so Mongo checks it under the document write lock and two requests at once
// can't both slip past the cap.
function belowCap(field, max) {
  return { [`${field}.${max - 1}`]: { $exists: false } }
}

// The 409 a route sends when a list is full. `code` lets a client tell it apart
// from the "already saved" 409.
function listFullBody(what, max) {
  return {
    error: `You can have at most ${max.toLocaleString('en-US')} ${what}. Remove one to add another.`,
    code: 'LIST_FULL',
  }
}

module.exports = { MAX_SAVED_RECIPES, MAX_MADE_RECIPES, belowCap, listFullBody }
