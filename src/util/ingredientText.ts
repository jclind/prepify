import { ParsedIngredient } from 'types'
import { formatIngredientQuantity } from 'src/util/formatQuantity'

// Units sold as one thing, where a size in the author's line is each one's.
const CONTAINERS = ['can', 'jar', 'package', 'packet', 'pouch', 'bag', 'box', 'bottle', 'carton', 'container', 'tin']

// "2", "1 1/2", "1/2", "0.5", "½", "1½"
const NUMBER = '(?:\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d*\\.\\d+|\\d+\\s*[¼½¾⅓⅔⅛⅜⅝⅞]|\\d+|[¼½¾⅓⅔⅛⅜⅝⅞])'
const RANGE = `${NUMBER}(?:\\s*(?:-|–|to|or)\\s*${NUMBER})?`
// "plus 1 tablespoon", "+ ½ cup"
const SECOND_AMOUNT = new RegExp(`(?:\\b(?:plus|and)|\\+|&)\\s*${NUMBER}`, 'i')

/**
 * What the author wrote after the amount. The parser's `ingredient` is for
 * looking up prices, so it drops words a cook needs: "dried", "grated", "large".
 * Null when the line doesn't start with this row's amount, or what's left isn't
 * this row's ingredient.
 */
function nameAsWritten(parsed: ParsedIngredient, size: string | null): string | null {
  const { originalIngredientString: line, ingredient, unit, unitPlural, symbol } = parsed
  if (!line || !ingredient) return null
  // Escaped, since a row saved through the API can hold any text.
  const units = [unitPlural, unit, symbol]
    .filter(Boolean)
    .map(u => String(u).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')
  const amount = new RegExp(
    `^\\s*${RANGE}${unit ? `\\s*(?:${units})\\b\\.?` : ''}\\s+(?:of\\s+)?`,
    'i'
  )
  if (!amount.test(line)) return null
  let name = line.replace(amount, '').trim()
  // "2 cups plus 1 tablespoon flour": the amount already counts the tablespoon.
  if (SECOND_AMOUNT.test(name)) return null
  if (size) name = name.replace(`(${size})`, '').trim()
  const noun = ingredient.trim().split(/\s+/).pop()!.toLowerCase()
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
  const count = formatIngredientQuantity(quantity, minQty, maxQty)
  // By what's shown: 1.04 reads "1", so it's "1 cup".
  const isMany = count !== '1' && Math.max(quantity ?? 0, maxQty ?? 0) > 1

  // The parser moves the size in "1 can (15 oz) beans, drained" to the end of the
  // comment, "drained 15 oz". Put it back.
  const inParens = parsed.originalIngredientString?.match(/\(([^()]+)\)/)?.[1]
  let note = comment?.trim() ?? ''
  const size =
    inParens && unit && CONTAINERS.includes(unit) && note.endsWith(inParens.trim())
      ? inParens
      : null
  if (size) note = note.slice(0, -size.trim().length).trim()

  return {
    amount: [count, (isMany && unitPlural) || unit, size && `(${size.trim()})`]
      .filter(Boolean)
      .join(' '),
    name:
      nameAsWritten(parsed, size) ?? [ingredient, note].filter(Boolean).join(', '),
  }
}
