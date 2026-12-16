import { describe, expect, it } from 'vitest'
import { IngredientsType } from 'types'
import { calculateServingPrice } from 'src/util/calculateServingPrice'
import { isUnpricedIngredient } from 'src/util/unpricedIngredients'

const row = (totalPriceUSACents: unknown) =>
  ({
    id: 'r',
    parsedIngredient: {},
    ingredientData: { name: 'x', totalPriceUSACents },
  }) as unknown as IngredientsType

// The total and the "no price" warning must read a row the same way. They used
// to split on a numeric string, which counted toward the total and was listed as
// having no price.
describe('every price check agrees', () => {
  it.each([
    ['a price', 150, 150],
    ['a free ingredient', 0, 0],
    ['a fraction of a cent', 0.4, 0],
    ['no field', undefined, null],
    ['null', null, null],
    ['a numeric string', '150', null],
    ['an empty string', '', null],
    ['NaN', NaN, null],
    ['Infinity', Infinity, null],
    ['a negative number', -5, null],
  ])('%s', (_name, value, cents) => {
    expect(isUnpricedIngredient(row(value))).toBe(cents === null)
    expect(calculateServingPrice([row(value)], 1)).toBe(cents ?? 0)
  })

  it('a label row has no price and is never called unpriced', () => {
    const label: IngredientsType = { id: 'l', label: 'For the sauce' }
    expect(isUnpricedIngredient(label)).toBe(false)
    expect(calculateServingPrice([label], 1)).toBe(0)
  })
})
