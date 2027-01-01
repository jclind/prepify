const { getDB } = require('../db')
require('../app')
const { recomputeAll } = require('../scripts/recomputeNutrition')

const rows = (...lines) =>
  lines.map(line => ({ parsedIngredient: { quantity: 1, originalIngredientString: line } }))

describe('recomputeAll', () => {
  const recipes = () => getDB().collection('recipes')
  const run = apply => recomputeAll(recipes(), { apply, log: () => {} })
  const facts = async _id => (await recipes().findOne({ _id })).nutritionData

  beforeEach(async () => {
    await recipes().insertMany([
      { _id: 'old', servings: 2, ingredients: [{ label: 'Base' }, ...rows('1 cup rice', '2 eggs')], nutritionData: { calories: 1 } },
      { _id: 'unknown', servings: 2, ingredients: rows('1 box brownie mix'), nutritionData: { calories: 2 } },
    ])
  })
  afterEach(() => recipes().deleteMany({}))

  it('writes nothing on a dry run', async () => {
    expect(await run(false)).toEqual({ scanned: 2, changed: 1, same: 0, kept: 1 })
    expect(await facts('old')).toEqual({ calories: 1 })
  })

  it('replaces the facts it can work out, keeps the rest, and changes nothing twice', async () => {
    expect(await run(true)).toEqual({ scanned: 2, changed: 1, same: 0, kept: 1 })
    expect(await facts('old')).toMatchObject({ source: 'USDA', lines: 2, counted: 2 })
    expect(await facts('unknown')).toEqual({ calories: 2 })

    // A save through the site stores the same facts with the keys in another order.
    const { source, ...rest } = await facts('old')
    await recipes().updateOne({ _id: 'old' }, { $set: { nutritionData: { ...rest, source } } })
    expect(await run(true)).toEqual({ scanned: 2, changed: 0, same: 1, kept: 1 })
  })
})
