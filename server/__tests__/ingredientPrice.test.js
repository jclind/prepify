const { calculateServingPrice } = require('../util/calculateServingPrice')
const { validateRecipeBounds } = require('../util/recipeLimits')

const row = totalPriceUSACents => ({
  parsedIngredient: {},
  ingredientData: { name: 'x', totalPriceUSACents },
})

// The same table as the client's src/test/ingredientPrice.test.ts. A value the
// price total counts is one the save accepts, and the other way around.
describe('one rule for an ingredient price', () => {
  it.each([
    ['a price', 150, 150, true],
    ['a free ingredient', 0, 0, true],
    ['a fraction of a cent', 0.4, 0, true],
    ['no field', undefined, 0, true],
    ['null', null, 0, true],
    ['a numeric string', '150', 0, false],
    ['an empty string', '', 0, false],
    ['NaN', NaN, 0, false],
    ['Infinity', Infinity, 0, false],
    ['a negative number', -5, 0, false],
  ])('%s', (_name, value, cents, saves) => {
    expect(calculateServingPrice([row(value)], 1)).toBe(cents)
    expect(validateRecipeBounds({ ingredients: [row(value)] })).toBe(
      saves ? null : 'An ingredient price must be a number of $0 or more'
    )
  })

  it('counts nothing for a label row or a failed lookup', () => {
    const rows = [{ label: 'Sauce' }, { parsedIngredient: {}, ingredientData: null }, null]
    expect(calculateServingPrice(rows, 1)).toBe(0)
  })
})
