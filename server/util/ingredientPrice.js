// The one answer to "does this ingredient row have a price, and what is it": a
// finite number of cents, 0 or more, or null for no price. The same rule as the
// client's src/util/ingredientPrice.ts; keep the two in sync.
//
// Never Number() the value: Number(null) is 0, which would call a row with no
// price free, and "150" would count here while the edit form says "add price".
function isPriceCents(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

// A label row, or one whose lookup failed (`ingredientData: null`), has no price.
function ingredientPriceCents(ingr) {
  if (!ingr || !('parsedIngredient' in ingr)) return null
  const cents = ingr.ingredientData?.totalPriceUSACents
  return isPriceCents(cents) ? cents : null
}

module.exports = { isPriceCents, ingredientPriceCents }
