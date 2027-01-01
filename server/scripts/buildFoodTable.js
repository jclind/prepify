// Build data/foods.json, the nutrition table util/nutrition.js reads, from the
// hand-kept data/foodCatalog.txt and USDA's SR Legacy foods (public domain).
//
//   node scripts/buildFoodTable.js <FoodData_Central_sr_legacy_food_json_2018-04.json>
//
// Download the JSON from https://fdc.nal.usda.gov/download-datasets (SR Legacy,
// April 2018, its last release). It's 200 MB, so it isn't in the repo. Running
// this again on the same catalog writes the same file. Foods SR Legacy lacks are in
// data/brandedFoods.json, copied from USDA's record of a product's label.

const fs = require('fs')
const path = require('path')
const { normalizeFoodName } = require('../util/foodName')

const DATA = path.join(__dirname, '../data')
// USDA's nutrient number for each key a recipe stores, in the table's order.
const NUTRIENTS = {
  ENERC_KCAL: '208',
  FAT: '204',
  FASAT: '606',
  CHOCDF: '205',
  FIBTG: '291',
  SUGAR: '269',
  PROCNT: '203',
  CHOLE: '601',
  NA: '307',
}

function readCatalog(text) {
  return text
    .split('\n')
    .map((line, i) => ({ line: line.trim(), at: i + 1 }))
    .filter(({ line }) => line && !line.startsWith('#'))
    .map(({ line, at }) => {
      const [id, names, weights = ''] = line.split('|').map(part => part.trim())
      const grams = Object.fromEntries(
        weights.split(' ').filter(Boolean).map(pair => {
          const [unit, value] = pair.split('=')
          if (!(Number(value) > 0)) throw new Error(`Line ${at}: bad weight "${pair}"`)
          return [unit, Number(value)]
        })
      )
      return { at, id: Number(id), names: names.split(',').map(normalizeFoodName), grams }
    })
}

function build(catalog, usda) {
  const byId = new Map(usda.map(food => [food.fdcId, food]))
  const taken = new Map()
  return catalog.map(({ at, id, names, grams }) => {
    const food = byId.get(id)
    if (!food) throw new Error(`Line ${at}: USDA has no food ${id}`)
    for (const name of names) {
      if (taken.has(name)) throw new Error(`Line ${at}: "${name}" is on line ${taken.get(name)} too`)
      taken.set(name, at)
    }
    const amounts = new Map(food.foodNutrients.map(n => [n.nutrient.number, n.amount ?? 0]))
    // USDA leaves a few values out, nearly all sugar or cholesterol in foods
    // that have next to none. They count as 0.
    const per100g = Object.values(NUTRIENTS).map(number => amounts.get(number) ?? 0)
    return { id, usda: food.description, names, per100g, grams }
  })
}

if (require.main === module) {
  const source = process.argv[2]
  if (!source) {
    console.error('Usage: node scripts/buildFoodTable.js <SR Legacy JSON file>')
    process.exit(1)
  }
  const catalog = readCatalog(fs.readFileSync(path.join(DATA, 'foodCatalog.txt'), 'utf8'))
  const foods = build(catalog, [
    ...JSON.parse(fs.readFileSync(source, 'utf8')).SRLegacyFoods,
    ...JSON.parse(fs.readFileSync(path.join(DATA, 'brandedFoods.json'), 'utf8')),
  ])
  const out =
    `{"nutrients":${JSON.stringify(Object.keys(NUTRIENTS))},"foods":[\n` +
    `${foods.map(food => JSON.stringify(food)).join(',\n')}\n]}\n`
  fs.writeFileSync(path.join(DATA, 'foods.json'), out)
  console.log(`${foods.length} foods, ${foods.flatMap(f => f.names).length} names`)
}

module.exports = { readCatalog }
