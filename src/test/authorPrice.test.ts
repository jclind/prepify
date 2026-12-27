import { parseIngredientString } from '@jclind/ingredient-parser'
import { IngredientData, IngredientsType } from 'types'
import {
  amountRatio,
  carryAuthorPrice,
  parseAuthorPrice,
  withAuthorPrice,
  withoutAuthorPrice,
} from 'src/util/authorPrice'

// The real parser, so these break if it changes where it puts a size or a unit.
const ratio = (before: string, after: string) =>
  amountRatio(parseIngredientString(before), parseIngredientString(after))

const row = (line: string, ingredientData: IngredientData | null) => ({
  id: 'x',
  parsedIngredient: parseIngredientString(line),
  ingredientData,
})
const dataOf = (r: IngredientsType) => ('ingredientData' in r ? r.ingredientData : undefined)

describe('amountRatio', () => {
  it.each([
    ['1 cup flour', '2 cups flour', 2],
    ['2 cups flour', '1/2 cup Flour, sifted', 0.25],
    ['1 egg', '3 eggs', 3],
    ['3 tomatoes', '1 tomato', 1 / 3],
    ['1 bay leaf', '2 bay leaves', 2],
    ['1 tbsp oil', '1 tablespoon oil', 1],
    ['salt to taste', 'salt', 1],
    ['1 (14 oz) can beans', '2 14-oz cans beans', 2],
    ['1 (14 oz) can beans', '1 14-oz can beans, drained', 1],
    ['1 cup (120 g) flour', '2 cups (240 g) flour', 2],
    ['1 onion', '2 onions, cut into 1-inch pieces', 2],
    ['1 cup fresh basil', '2 cups fresh basil, chopped', 2],
    ['1 fillet of salmon', '2 fillets of salmon', 2],
    ['1 carrot, peeled, 1-inch pieces', '2 carrots, peeled, 1/2-inch pieces', 2],
    ['1 bottle fish sauce, 8 fl. oz', '2 bottles fish sauce, 8 fl oz', 2],
    ['1 onion, cut into 1-inch pieces, rinsed', '2 onions, cut into 2-inch pieces, rinsed', 2],
  ])('%s to %s', (before, after, expected) => {
    expect(ratio(before, after)).toBeCloseTo(expected)
  })

  it.each([
    ['1 cup flour', '1 cup sugar'],
    ['1 cup flour', '1 cup almond flour'],
    ['1 cup butter', '1 tbsp butter'],
    ['1 cup butter', '1 butter'],
    ['1 cup flour', 'flour'],
    ['flour', '1 flour'],
    ['2 (14 oz) cans beans', '2 (28 oz) cans beans'],
    ['1 (14 oz) can beans, drained', '1 (28 oz) can beans, drained'],
    ['1 5-pound chicken', '1 10-pound chicken'],
    ['1 steak, 8 oz', '1 steak, 12 oz'],
    ['1 steak, boneless, 8 oz, trimmed', '1 steak, boneless, 16 oz, trimmed'],
    ['1 bottle olive oil, 1 liter', '1 bottle olive oil, 2 liter'],
    ['1 pork shoulder, trimmed, 1-inch cubes, 3 lb', '1 pork shoulder, trimmed, 1-inch cubes, 6 lb'],
    ['1 steak, 1-inch thick, 8 oz', '1 steak, 1-inch thick, 16 oz'],
    ['1 steak, 1.5 lb', '1 steak, 15 lb'],
    ['1 tortilla, 8-inch', '1 tortilla, 12-inch'],
    ['1 bottle olive oil, 1 l', '1 bottle olive oil, 2 l'],
    ['1 bottle fish sauce, 8 fl oz', '1 bottle fish sauce, 16 fl oz'],
    ['1 cup fresh basil', '1 cup dried basil'],
    ['1 small egg', '1 large egg'],
  ])('%s to %s is not the same thing', (before, after) => {
    expect(ratio(before, after)).toBeNull()
  })
})

describe('carryAuthorPrice', () => {
  const estimate = { totalPriceUSACents: 30, priceBasis: 'gram', priceConfidence: 'low' } as const
  const image = 'https://img.test/flour.png'
  const typed = withAuthorPrice(row('1 cup flour', { name: 'flour', imagePath: image, ...estimate }), 80)

  it('leaves a row the author never priced to the lookup', () => {
    const after = row('2 cups flour', { name: 'flour', totalPriceUSACents: 60 })
    expect(carryAuthorPrice(row('1 cup flour', { name: 'flour', ...estimate }), after)).toBe(after)
  })

  it("scales the kept data and estimate when the lookup didn't answer", () => {
    const carried = carryAuthorPrice(typed, {
      ...row('2 cups flour', null),
      error: { message: 'down' },
    })
    expect(carried).toEqual({
      ...row('2 cups flour', null),
      ingredientData: {
        name: 'flour',
        imagePath: image,
        totalPriceUSACents: 160,
        priceBasis: 'author',
        priceConfidence: 'high',
        estimate: { ...estimate, totalPriceUSACents: 60 },
      },
    })
  })

  it.each([
    [234, '1000 g flour', '1 g flour'],
    [50_000, '3 cups flour', '1 cup flour'],
  ])('gives back %i cents after scaling down and up', (cents, line, less) => {
    const down = carryAuthorPrice(withAuthorPrice(row(line, null), cents), row(less, null))
    const back = carryAuthorPrice(down, row(line, null))
    expect(dataOf(back)?.totalPriceUSACents).toBeCloseTo(cents, 1)
    expect(dataOf(back)?.totalPriceUSACents).toBeLessThanOrEqual(50_000)
  })

  it('takes the lookup price when scaling passes the $500 the server allows', () => {
    const costly = withAuthorPrice(row('1 cup saffron', null), 40_000)
    const after = row('2 cups saffron', { name: 'saffron', totalPriceUSACents: 900 })
    expect(carryAuthorPrice(costly, after)).toBe(after)
  })
})

describe('withoutAuthorPrice', () => {
  it('goes back to an unpriced row when the lookup had no price', () => {
    const data = { name: 'salsa', possibleUnits: ['cup'] }
    const typed = withAuthorPrice(row('1 cup salsa', data), 200)
    expect(dataOf(withoutAuthorPrice(typed))).toEqual(data)
  })

  it('puts back an estimate of $0', () => {
    const free = { name: 'water', totalPriceUSACents: 0, priceBasis: 'free' } as const
    const typed = withAuthorPrice(row('1 cup water', free), 100)
    expect(dataOf(withoutAuthorPrice(typed))).toEqual(free)
  })
})

describe('parseAuthorPrice', () => {
  it('reads dollars into whole cents', () => {
    expect(parseAuthorPrice('1.25')).toBe(125)
    expect(parseAuthorPrice('$1.25')).toBe(125)
    expect(parseAuthorPrice(' .4 ')).toBe(40)
    expect(parseAuthorPrice('3')).toBe(300)
    expect(parseAuthorPrice('3.')).toBe(300)
    expect(parseAuthorPrice('0')).toBe(0)
    expect(parseAuthorPrice('1.256')).toBe(126)
    expect(parseAuthorPrice('500')).toBe(50_000)
  })

  it('rejects anything the server would', () => {
    expect(parseAuthorPrice('500.01')).toBeNull()
    expect(parseAuthorPrice('-1')).toBeNull()
    expect(parseAuthorPrice('abc')).toBeNull()
    expect(parseAuthorPrice('1,25')).toBeNull()
    expect(parseAuthorPrice('')).toBeNull()
  })
})
