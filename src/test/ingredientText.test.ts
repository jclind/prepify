import { describe, expect, it } from 'vitest'
import { parseIngredientString } from '@jclind/ingredient-parser'
import { ingredientText } from 'src/util/ingredientText'
import { updateIngredients } from 'src/util/updateIngredients'
import type { IngredientsType, ParsedIngredient } from 'types'

const parse = (line: string) => parseIngredientString(line) as ParsedIngredient
const read = (parsed: ParsedIngredient) => {
  const { amount, name } = ingredientText(parsed)
  return `${amount} ${name}`.trim()
}

describe('ingredientText', () => {
  it.each([
    '1 1/2 pounds ground beef',
    '4 cloves garlic, minced',
    '1 cup milk',
    '1/2 cup peanut butter',
    '2 carrots, shredded',
    '1 can (15 oz) black beans, rinsed and drained',
    '2 cans (15 oz) chickpeas, rinsed and drained',
    '1 can (28 oz) crushed tomatoes',
    // Words the parser leaves out of the name it prices by.
    '1 1/2 cups dried brown lentils, rinsed',
    '1/2 cup grated Parmesan cheese',
    '10 large eggs',
    '1/4 cup chopped fresh basil',
    '1 onion (about 2 cups), diced',
    '2 8-inch flour tortillas',
    '2 cans black beans (drained)',
    '1 jar marinara sauce (homemade or store-bought)',
    '1 can (15 OZ) black beans, drained',
    '1 tub (16 oz) ricotta cheese',
    '1 cup 2% milk',
    '2 8 oz boneless chicken breasts',
    // No amount, so nothing to rewrite.
    'salt, to taste',
    'an onion, diced',
    'grated zest of 1 orange',
  ])('reads as the author wrote it: %s', line => {
    expect(read(parse(line))).toBe(line)
  })

  it.each([
    ['2 tbsp olive oil', '2 tablespoons olive oil'],
    ['200g dark chocolate, chopped', '200 grams dark chocolate, chopped'],
    ['½ cup of sugar', '1/2 cup sugar'],
    ['1-2 cups flour', '1–2 cups flour'],
    ['2 15-oz cans black beans', '2 cans black beans'],
    ['2 tbsp chopped fresh parsley', '2 tablespoons chopped fresh parsley'],
    ['3-4 lbs fresh chicken thighs', '3–4 pounds fresh chicken thighs'],
    ['1 fl. oz. fresh lime juice', '1 fluid ounce fresh lime juice'],
    ['2 T freshly grated Parmesan', '2 tablespoons freshly grated Parmesan'],
    ['a pinch of freshly ground black pepper', '1 pinch freshly ground black pepper'],
    ['1 can black beans (15 oz), drained', '1 can \\(15 oz\\) black beans, drained'],
    ['juice of 2 lemons', '2 lemons, juice only'],
    ['2 bay leaves', '2 bay leaves$'],
    ['2 bay leaves, dried', '2 bay leaves, dried$'],
  ])('writes the amount one way: %s', (line, shown) => {
    expect(read(parse(line))).toMatch(new RegExp(`^${shown}`))
  })

  it('uses the singular for what rounds to 1', () => {
    expect(ingredientText({ ...parse('1 cup flour'), quantity: 1.02 }).amount).toBe('1 cup')
  })

  it('follows a change in servings, and keeps the wording', () => {
    const row = {
      id: 'a',
      parsedIngredient: parse('1 cup dried lentils, rinsed'),
      ingredientData: null,
    }
    const at = (servings: number) => {
      const [scaled] = updateIngredients([row] as unknown as IngredientsType[], 4, servings)
      return read((scaled as typeof row).parsedIngredient)
    }
    expect(at(8)).toBe('2 cups dried lentils, rinsed')
    expect(at(2)).toBe('1/2 cup dried lentils, rinsed')
  })

  it('falls back to the parsed name when the line says something else', () => {
    const parsed = parse('2 cups flour, sifted')
    expect(read({ ...parsed, originalIngredientString: 'flour' })).toBe('2 cups flour, sifted')
    expect(read({ ...parsed, originalIngredientString: '2 cups sugar' })).toBe(
      '2 cups flour, sifted'
    )
  })

  it.each([
    ['2 cups plus 1 tablespoon flour', /^2 1\/8 cups flour/],
    ['½ cup plus ½ cup flour', /^1 cup flour/],
    ['1 cup + .5 cup flour', /^1 1\/2 cups flour/],
    ['1 pound 2 ounces ground beef', /^1 1\/8 pounds ground beef/],
    ['100 g / 3.5 oz butter', /^100 grams butter/],
    ['2 quarts 1 pint broth', /^2 1\/2 quarts broth/],
  ])("doesn't repeat the second half of a two-part amount: %s", (line, shown) => {
    expect(read(parse(line))).toMatch(shown)
  })

  // The parser adds "2 quarts 1 pint" up to 2.5 quarts. Every pair it does that with
  // has to lose the "1 pint" before the name, or the cook adds it twice.
  it('drops the second amount for every pair of units the parser adds up', () => {
    const units = [
      'teaspoon', 'teaspoons', 'tsp', 'tablespoon', 'tablespoons', 'tbsp', 'T', 't', 'cup', 'cups', 'c',
      'pint', 'pints', 'pt', 'quart', 'quarts', 'qt', 'gallon', 'gallons', 'gal', 'fluid ounce',
      'fluid ounces', 'fl oz', 'milliliter', 'milliliters', 'millilitres', 'ml', 'centiliter', 'cl',
      'deciliter', 'decilitres', 'dl', 'liter', 'liters', 'litres', 'l', 'ounce', 'ounces', 'oz', 'pound',
      'pounds', 'lb', 'lbs', 'milligram', 'milligrams', 'mg', 'gram', 'grams', 'g', 'kilogram',
      'kilograms', 'kg',
    ]
    const added = units
      .flatMap(first => units.map(second => parse(`2 ${first} 3 ${second} broth`)))
      .filter(parsed => parsed.unit && parsed.quantity !== 2)
    expect(added.length).toBeGreaterThan(500)
    const repeated = added.filter(parsed => !ingredientText(parsed).name.startsWith('broth'))
    expect(repeated.map(parsed => parsed.originalIngredientString)).toEqual([])
  })

  it('sends a second amount after the name back to the parsed name', () => {
    const parsed = { ...parse('2 cups flour'), originalIngredientString: '1 cup flour plus 1 cup' }
    expect(read(parsed)).toBe('2 cups flour')
  })

  it('survives a unit with characters that mean something in a pattern', () => {
    const parsed = { ...parse('2 cups flour'), unit: '(', unitPlural: '[a' }
    expect(read(parsed)).toBe('2 [a flour')
  })

  it('never shows an empty name', () => {
    const parsed = { ...parse('2 cups flour'), ingredient: '  ', comment: 'sifted' }
    expect(ingredientText(parsed).name).toBe('sifted')
  })

  it('shows just the name when there is no amount', () => {
    expect(read(parse('salt'))).toBe('salt')
  })

  it('reads an old row saved without the plural or the line', () => {
    const old = {
      ...parse('2 cups flour'),
      unitPlural: undefined,
      originalIngredientString: undefined,
    } as unknown as ParsedIngredient
    expect(read(old)).toBe('2 cup flour')
  })
})
