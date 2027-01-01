import { parse, UNITS } from '@jclind/ingredient-parser'
import { IngredientData, IngredientsType, ParsedIngredient, PriceEstimate } from 'types'
import { priceCents } from 'src/util/ingredientPrice'

// The rules for a price an author types over an ingredient row's own. The
// lookup's price stays on the row as `estimate`, so clearing the typed one can
// put it back.

type IngredientRow = Extract<IngredientsType, { parsedIngredient: ParsedIngredient }>

// server/util/recipeLimits.js rejects a typed price above this.
const MAX_AUTHOR_PRICE_CENTS = 50_000

// "1.25", "$1.25", ".4" and "3" are all fine. Returns whole cents, or null when
// the text isn't a price in range.
export const parseAuthorPrice = (raw: string): number | null => {
  const text = raw.trim().replace(/^\$\s*/, '')
  if (!/^(\d+\.?\d*|\.\d+)$/.test(text)) return null
  const cents = Math.round(Number(text) * 100)
  // A tenth of a cent isn't free.
  if (cents === 0 && Number(text) > 0) return null
  return cents <= MAX_AUTHOR_PRICE_CENTS ? cents : null
}

// The lookup's own price: the one showing, or the one the author typed over.
export const estimateOf = (data: IngredientData | null): PriceEstimate | undefined => {
  if (!data) return undefined
  if (data.priceBasis === 'author') return data.estimate
  const cents = priceCents(data)
  if (cents === null) return undefined
  return {
    totalPriceUSACents: cents,
    ...(data.priceBasis && { priceBasis: data.priceBasis }),
    ...(data.priceConfidence && { priceConfidence: data.priceConfidence }),
  }
}

const withoutPrice = (data: IngredientData): IngredientData => {
  const rest = { ...data }
  delete rest.totalPriceUSACents
  delete rest.priceBasis
  delete rest.priceConfidence
  delete rest.estimate
  return rest
}

// The row with the author's price on it. A row with no lookup data gets just a
// name and the price, and its `error` goes away: the price settles it.
export const withAuthorPrice = (row: IngredientRow, cents: number): IngredientRow => {
  const { ingredient, originalIngredientString } = row.parsedIngredient
  const estimate = estimateOf(row.ingredientData)
  return {
    id: row.id,
    parsedIngredient: row.parsedIngredient,
    ingredientData: {
      ...(row.ingredientData
        ? withoutPrice(row.ingredientData)
        : { name: ingredient || originalIngredientString }),
      totalPriceUSACents: cents,
      priceBasis: 'author',
      priceConfidence: 'high',
      ...(estimate && { estimate }),
    },
  }
}

// Undoes withAuthorPrice. The estimate comes back if there was one. A row that
// held only a name and the typed price goes back to having no data, so its retry
// comes back. A row the author never priced is returned as it is.
export const withoutAuthorPrice = (row: IngredientRow): IngredientRow => {
  const data = row.ingredientData
  if (data?.priceBasis !== 'author') return row
  const rest = withoutPrice(data)
  if (data.estimate) return { ...row, ingredientData: { ...rest, ...data.estimate } }
  const isOnlyNamed = !rest.imagePath && !rest.possibleUnits && !rest.category
  return { ...row, ingredientData: isOnlyNamed ? null : rest }
}

const singularForms = (word: string): string[] => [
  word,
  word.replace(/s$/, ''),
  word.replace(/es$/, ''),
  word.replace(/ies$/, 'y'),
  word.replace(/ves$/, 'f'),
]

// "egg" and "eggs", "tomato" and "Tomatoes", "fillet of salmon" and "fillets of
// salmon".
const isSameName = (a: string | null, b: string | null): boolean => {
  const [x, y] = [a, b].map(name => (name ?? '').trim().toLowerCase().split(/\s+/))
  return (
    x.length === y.length &&
    x.every((word, i) => singularForms(word).includes(y[i]) || singularForms(y[i]).includes(word))
  )
}

// The sizes in a comment: "5-pound", "boneless, 8 oz, trimmed", "diced 400 g".
// Anywhere but the start or end, a length is how it's cut ("peeled, 1-inch
// pieces"), so only a weight or volume that opens a comma-separated part counts.
const AMOUNT = String.raw`\d[\d\s./-]*`
const WEIGHT = String.raw`fl\.? oz|oz|ounces?|lbs?|pounds?|g|grams?|kg|ml|l|lit(?:er|re)s?|pt|pints?|qt|quarts?|gal|gallons?`
const ANY_SIZE = `${AMOUNT}(?:${WEIGHT}|inch(?:es)?|cm)`
const SIZES_RE = new RegExp(`^${ANY_SIZE}\\b|, *${AMOUNT}(?:${WEIGHT})\\b|\\b${ANY_SIZE}$`, 'gi')

const notedSizes = (comment: string | null): string =>
  (comment?.match(SIZES_RE) ?? [])
    .join()
    .toLowerCase()
    .replace(/fl\./g, 'fl')
    .replace(/[\s,-]/g, '')

// What the name, unit and amount leave out but the price depends on: "fresh" or
// "dried", "large", and the size of each can or steak. Beside a measured amount,
// as in "1 cup (120 g) flour", a size only restates it.
const variant = ({ unit, comment, originalIngredientString }: ParsedIngredient): string => {
  const { ingredient, containerSize } = parse(originalIngredientString)
  const isMeasured = UNITS.some(u => u.name === unit && /mass|volume/.test(u.type))
  const size = containerSize
    ? `${containerSize.value} ${containerSize.unit.name}`
    : isMeasured
      ? ''
      : notedSizes(comment)
  return [...ingredient.descriptors.map(d => d.toLowerCase()).sort(), size].join()
}

// How much more of the same ingredient `after` is than `before`, or null when
// they aren't the same thing measured the same way. Two rows with no amount
// ("salt to taste") are 1.
export const amountRatio = (
  before: ParsedIngredient,
  after: ParsedIngredient
): number | null => {
  if (
    !isSameName(before.ingredient, after.ingredient) ||
    !isSameName(before.unit, after.unit) ||
    variant(before) !== variant(after)
  ) {
    return null
  }
  if (!before.quantity && !after.quantity) return 1
  if (!before.quantity || !after.quantity) return null
  return after.quantity / before.quantity
}

// Keeps fractions of a cent, so scaling down and back up gives the price it was.
const scale = (cents: number, ratio: number) => Number((cents * ratio).toFixed(6))

// Carries a typed price from `before`, a row that was just looked up again, to
// the result, scaled to the new amount. A different ingredient, unit or item
// size takes the lookup's price instead.
//
// When the lookup came back with nothing, `before`'s data is still for the same
// ingredient, so the row keeps it and its estimate scales too.
export const carryAuthorPrice = (
  before: IngredientsType | undefined,
  after: IngredientRow
): IngredientRow => {
  if (!before || !('parsedIngredient' in before)) return after
  const data = before.ingredientData
  const typed = priceCents(data)
  if (data?.priceBasis !== 'author' || typed === null) return after
  const ratio = amountRatio(before.parsedIngredient, after.parsedIngredient)
  if (ratio === null) return after
  const scaled = scale(typed, ratio)
  if (Math.round(scaled) > MAX_AUTHOR_PRICE_CENTS) return after
  // $500 scaled down and back can land a hair over what the server allows.
  const cents = Math.min(scaled, MAX_AUTHOR_PRICE_CENTS)
  if (after.ingredientData) return withAuthorPrice(after, cents)
  const { estimate } = data
  const kept = estimate && {
    estimate: { ...estimate, totalPriceUSACents: scale(estimate.totalPriceUSACents, ratio) },
  }
  return withAuthorPrice({ ...after, ingredientData: { ...data, ...kept } }, cents)
}
