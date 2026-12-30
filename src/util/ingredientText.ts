import { ParsedIngredient } from 'types'
import { formatIngredientQuantity } from 'src/util/formatQuantity'

// Units sold as one thing, where a size in the author's line is each one's.
const CONTAINERS = [
  'can', 'jar', 'package', 'packet', 'pack', 'pouch', 'bag', 'box', 'bottle', 'carton',
  'container', 'tin', 'tub', 'tube', 'block', 'envelope', 'sleeve',
]

// Other ways to write a unit, beyond the three each row carries. The parser has the
// full list, but the recipe page doesn't load the parser.
const SHORT_UNITS: Record<string, string> = {
  teaspoon: 'tsps?|tspn|t',
  tablespoon: 'tbsps?|tbspn|tblsp|tbls?|t',
  cup: 'c',
  'fluid ounce': 'fl\\.?\\s*oz',
  pint: 'pts?',
  quart: 'qts?',
  gallon: 'gals?',
  milliliter: 'ml|millilit(?:er|re)s?',
  liter: 'l|lit(?:er|re)s?',
  centiliter: 'cl|centilit(?:er|re)s?',
  deciliter: 'dl|decilit(?:er|re)s?',
  milligram: 'mgs?',
  gram: 'g|gr|gms?',
  kilogram: 'kgs?',
  ounce: 'oz',
  pound: 'lbs?',
  package: 'pkgs?',
  piece: 'pcs',
}

const FRACTION = '[¼½¾⅓⅔⅛⅜⅝⅞⅕⅖⅗⅘⅙⅚]'
// "2", "1 1/2", "1/2", "0.5", "½", "1½"
const NUMBER = `(?:\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d*\\.\\d+|\\d+\\s*${FRACTION}|\\d+|${FRACTION})`
const RANGE = `(?:an?|${NUMBER}(?:\\s*(?:[-–\\u2014]|to|or)\\s*${NUMBER})?)`
// "plus 1 tablespoon", "+ ½ cup"
const ADDED_AMOUNT = new RegExp(`(?:\\b(?:plus|and)|\\+|&)\\s*${NUMBER}`, 'i')
// "1 pound 2 ounces beef", "100 g / 3.5 oz butter"
const SECOND_MEASURE = new RegExp(
  `^(?:[/|]|${NUMBER}\\s*(?:${Object.entries(SHORT_UNITS)
    .map(([unit, short]) => `${unit}s?|${short}`)
    .join('|')})\\b)`,
  'i'
)
const STARTS_WITH_NUMBER = new RegExp(`^\\s*${NUMBER}`)
// "juice of 2 lemons"
const PART_OF = new RegExp(`^\\s*(juice|zest|rind)\\s+of\\s+${RANGE}\\s`, 'i')

/**
 * What the author wrote after the amount. The parser's `ingredient` is for
 * looking up prices, so it drops words a cook needs: "dried", "grated", "large".
 * Null when the line doesn't start with this row's amount, or what's left isn't
 * this row's ingredient.
 */
function nameAsWritten(parsed: ParsedIngredient, sizeInParens: string | null): string | null {
  const { originalIngredientString: line, ingredient, quantity, maxQty, unit, unitPlural, symbol } =
    parsed
  const noun = ingredient?.trim().split(/\s+/).pop()?.toLowerCase()
  if (!line || !noun) return null
  // Nothing to scale: "salt, to taste".
  if (!quantity && !maxQty && !unit) {
    return line.toLowerCase().includes(noun) ? line.trim() : null
  }
  // Escaped, since a row saved through the API can hold any text.
  const units = [unitPlural, unit, symbol]
    .filter(Boolean)
    .map(u => String(u).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .concat((unit && SHORT_UNITS[unit]) || [])
    .join('|')
  const amount = new RegExp(
    `^\\s*${RANGE}${unit ? `\\s*(?:${units})\\b\\.?` : ''}\\s+(?:of\\s+)?`,
    'i'
  )
  if (!amount.test(line)) return null
  let name = line.replace(amount, '').trim()
  // The amount already counts these: "2 cups plus 1 tablespoon flour". With no unit
  // before it, a measure is each one's size: "2 8 oz chicken breasts".
  if (ADDED_AMOUNT.test(name) || (unit && SECOND_MEASURE.test(name))) return null
  if (sizeInParens) name = name.replace(sizeInParens, '').replace(/\s+(?=,|\s)/g, '').replace(/^[,\s]+/, '')
  return name.toLowerCase().includes(noun) ? name : null
}

/**
 * An ingredient line for reading, in two parts so the amount can stand out:
 * "2 cans (15 oz)" and "chickpeas, rinsed and drained". Shared by the recipe
 * page, its print layout, and the rows of the create form.
 */
export function ingredientText(parsed: ParsedIngredient): {
  amount: string
  name: string
} {
  const { quantity, minQty, maxQty, unit, unitPlural, ingredient, comment } = parsed
  const line = parsed.originalIngredientString
  const count = formatIngredientQuantity(quantity, minQty, maxQty)
  // By what's shown: 1.04 reads "1", so it's "1 cup".
  const isMany = count !== '1' && Math.max(quantity ?? 0, maxQty ?? 0) > 1

  // The parser moves the size in "1 can (15 oz) beans, drained" to the end of the
  // comment, "drained 15 oz". Put it back. Other notes, "(drained)", stay put.
  let note = comment?.trim() ?? ''
  const [inParens, inside = ''] = line?.match(/\(([^()]+)\)/) ?? []
  const size =
    unit &&
    CONTAINERS.includes(unit) &&
    STARTS_WITH_NUMBER.test(inside) &&
    note.toLowerCase().endsWith(inside.trim().toLowerCase())
      ? inside.trim()
      : null
  if (size) note = note.slice(0, -size.length).trim()

  const part = line?.match(PART_OF)?.[1].toLowerCase()
  const shownUnit = unit && ((isMany && unitPlural) || unit)
  // "2 bay leaves": the parser gives "bay leaf" as both the unit and the ingredient.
  if (unit && unit === ingredient) {
    return { amount: count, name: [shownUnit, note].filter(Boolean).join(', ') }
  }
  return {
    amount: [count, shownUnit, size && `(${size})`].filter(Boolean).join(' '),
    name:
      nameAsWritten(parsed, (size && inParens) || null) ??
      [ingredient?.trim(), part && `${part} only`, note].filter(Boolean).join(', '),
  }
}
