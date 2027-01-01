/**
 * Work out every recipe's nutrition facts again from USDA's food data, in place
 * of the ones saved from the old nutrition service. Run it after changing
 * data/foodCatalog.txt too, to bring saved recipes up to date.
 *
 *   node scripts/recomputeNutrition.js            dry run (default)
 *   node scripts/recomputeNutrition.js --apply    write
 *
 * Reads MONGO_URI from server/.env, and prints which database it's on. Only
 * nutritionData changes. A recipe the table knows too little of keeps its facts
 * and is listed. A second --apply changes nothing.
 */
const path = require('path')
const { isDeepStrictEqual } = require('util')
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true })
const { MongoClient } = require('mongodb')
const { computeNutrition } = require('../util/nutrition')

// The same lines the form sends (buildNutritionIngredients in src/api/recipes.ts).
function nutritionLines(ingredients) {
  const rows = (ingredients ?? []).flatMap(item => item?.parsedIngredient ?? [])
  if (!rows.some(row => row.quantity)) return []
  return rows.map(
    row => row.originalIngredientString || [row.quantity, row.unit, row.ingredient].filter(Boolean).join(' ')
  )
}

async function recomputeAll(recipes, { apply, log = console.log }) {
  const tally = { scanned: 0, changed: 0, same: 0, kept: 0 }
  const cursor = recipes.find({}, { projection: { title: 1, servings: 1, ingredients: 1, nutritionData: 1 } })
  for await (const recipe of cursor) {
    tally.scanned++
    const name = `${recipe._id} "${recipe.title ?? '(untitled)'}"`
    const { facts, missing } = computeNutrition(nutritionLines(recipe.ingredients))
    if (!facts) {
      tally.kept++
      log(`  kept     ${name}: too few ingredients known (${missing.join(', ') || 'none measured'})`)
      continue
    }
    if (isDeepStrictEqual(facts, recipe.nutritionData)) {
      tally.same++
      continue
    }
    // Only if nobody edited the ingredients since they were read.
    if (apply) {
      const { matchedCount } = await recipes.updateOne(
        { _id: recipe._id, ingredients: recipe.ingredients },
        { $set: { nutritionData: facts } }
      )
      if (!matchedCount) {
        tally.kept++
        log(`  kept     ${name}: edited just now, run this again`)
        continue
      }
    }
    tally.changed++
    const each = total => (total == null ? 'none' : Math.round(total / (recipe.servings || 1)))
    log(
      `  ${apply ? 'changed ' : 'would   '} ${name}: ${each(recipe.nutritionData?.calories)} to ` +
        `${each(facts.calories)} calories a serving, sodium ${each(recipe.nutritionData?.totalNutrients?.NA?.quantity)} ` +
        `to ${each(facts.totalNutrients.NA.quantity)} mg${missing.length ? `, without ${missing.join(', ')}` : ''}`
    )
  }
  return tally
}

async function main() {
  const apply = process.argv.includes('--apply')
  const uri = process.env.MONGO_URI
  if (!uri) throw new Error('MONGO_URI is not set (looked in server/.env).')
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 })
  try {
    await client.connect()
    const host = new URL(uri.replace(/^mongodb(\+srv)?:\/\//, 'https://')).hostname
    console.log(`${host}, ${apply ? 'WRITING' : 'dry run'}\n`)
    const tally = await recomputeAll(client.db('prepify').collection('recipes'), { apply })
    console.log(
      `\n${tally.scanned} recipes: ${tally.changed} ${apply ? 'changed' : 'would change'}, ` +
        `${tally.same} already right, ${tally.kept} kept as they were.`
    )
  } finally {
    await client.close()
  }
}

if (require.main === module) {
  main().catch(err => {
    console.error(err.message)
    process.exit(1)
  })
}

module.exports = { recomputeAll }
