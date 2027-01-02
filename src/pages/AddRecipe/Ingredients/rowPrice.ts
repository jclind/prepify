import { IngredientsType, ParsedIngredient } from 'types'
import { estimateOf } from 'src/util/authorPrice'
import { formatIngredientQuantity } from 'src/util/formatQuantity'
import { priceCents } from 'src/util/ingredientPrice'

// A row's price, with where it came from, so a guess doesn't read like a
// measured number. Every kind is a button that opens the price box.
//
//   exact     a weight, which converts without guessing. Rows saved before the
//             lookup said where a price came from land here too.
//   estimate  a volume or a count, converted through an average. Shown with "~".
//   free      a real price of 0: water, or "salt to taste".
//   author    a price typed on the row.
//   none      no price. The cost per serving leaves the row out, so it says so.
export type PriceKind = 'exact' | 'estimate' | 'free' | 'author' | 'none'
type RowPrice = { text: string; kind: PriceKind; title: string }

export const dollars = (cents: number) => (cents / 100).toFixed(2)

const KIND_NAMES: Record<PriceKind, string> = {
  exact: '',
  estimate: ', an estimate',
  free: ', a free ingredient',
  author: ', a price you entered',
  none: '',
}

export const rowPrice = (ingredient: IngredientsType): RowPrice => {
  const data = 'ingredientData' in ingredient ? ingredient.ingredientData : null
  const cents = priceCents(data)
  if (cents === null) {
    return {
      text: 'Add price',
      kind: 'none',
      title: "We don't know this price, so the cost per serving leaves it out.",
    }
  }
  const text = `$${dollars(cents)}`
  // Before the confidence check: "free" is the more specific fact.
  if (data?.priceBasis === 'free') {
    return { text, kind: 'free', title: 'Free, so it adds nothing to the cost.' }
  }
  if (data?.priceBasis === 'author') {
    const estimate = estimateOf(data)
    return {
      text,
      kind: 'author',
      title: estimate
        ? `You entered this price. Clear it to go back to our $${dollars(estimate.totalPriceUSACents)}.`
        : 'You entered this price.',
    }
  }
  if (data?.priceConfidence === 'low') {
    return {
      text: `~${text}`,
      kind: 'estimate',
      title:
        data.priceBasis === 'unit-estimate'
          ? 'Estimated from a per-item price.'
          : 'Estimated from an average, so it can be off by about 20%.',
    }
  }
  return { text, kind: 'exact', title: '' }
}

export const priceLabel = ({ text, kind }: RowPrice, line: string) =>
  kind === 'none'
    ? `Add a price for ${line}`
    : `${text.replace('~', '')} for ${line}${KIND_NAMES[kind]}. Change it`

// What the price covers, shown beside the box: "for 2 cups", "for all 3". It's
// the cost of the row's amount, not of the bag or carton it came from.
export const priceFieldAmount = (parsed: ParsedIngredient): string => {
  const { quantity, minQty, maxQty, unit, unitPlural } = parsed
  const amount = formatIngredientQuantity(quantity, minQty, maxQty)
  if (!amount) return ''
  const isMany = Math.max(quantity ?? 0, maxQty ?? 0) > 1
  if (unit) return `for ${amount} ${(isMany && unitPlural) || unit}`
  return isMany ? `for all ${amount}` : `for ${amount}`
}
