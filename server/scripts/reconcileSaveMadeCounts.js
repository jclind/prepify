/**
 * 4g (CR-12, AC-12): recompute each recipe's numTimesSaved and numTimesMade
 * from the userRecipeData lists, and report or fix drift.
 *
 * The save and made routes write the user's list entry and the recipe counter
 * as two separate writes, and account delete takes its counts back off inside
 * its transaction. A save in flight while its account is deleted can still add
 * one back, so this script is the cleanup for that race and for older data.
 *
 * A recipe's expected count is the number of users whose list holds its id, as
 * a string or an ObjectId. One user counts once per recipe. Entries for recipes
 * that no longer exist are ignored. A recipe with no counter field at all is
 * reported and, with --apply, gets its counted value.
 *
 * Dry run by default: it reads only and prints what it would write. --apply
 * writes each drifted recipe, but only if its counters still hold the values
 * read at the start, so a save or unsave during the run is left for the next
 * run instead of being undone. Safe to rerun; a clean catalog writes nothing.
 *
 * Run --apply when traffic is quiet. A save paused between its list write and
 * its counter bump passes that check: the script counts the new entry, then the
 * save adds one more, so that recipe ends one high. A second run corrects it.
 *
 * Usage:
 *   node server/scripts/reconcileSaveMadeCounts.js            # dry run
 *   node server/scripts/reconcileSaveMadeCounts.js --apply    # write
 *
 * Reads MONGO_URI from server/.env (DB_NAME overrides the database, default
 * "prepify"). Exit code 0 = success, 1 = error.
 */
const path = require('path')
const { MongoClient } = require('mongodb')

// Each counter and the userRecipeData list it counts.
const COUNTERS = { numTimesSaved: 'savedRecipes', numTimesMade: 'madeRecipes' }
const MAX_LISTED = 100

// recipe id string -> { numTimesSaved, numTimesMade }
async function countReferences(db) {
  const counts = new Map()
  const projection = { 'savedRecipes.recipeId': 1, 'madeRecipes.recipeId': 1 }
  for await (const doc of db.collection('userRecipeData').find({}, { projection })) {
    for (const [field, list] of Object.entries(COUNTERS)) {
      const entries = Array.isArray(doc[list]) ? doc[list] : []
      const ids = new Set(entries.filter((e) => e && e.recipeId != null).map((e) => String(e.recipeId)))
      for (const id of ids) {
        const entry = counts.get(id) ?? { numTimesSaved: 0, numTimesMade: 0 }
        entry[field]++
        counts.set(id, entry)
      }
    }
  }
  return counts
}

async function reconcileSaveMadeCounts(db, { apply = false } = {}) {
  // Read the recipes before the lists. A save or unsave that lands between the
  // two reads then changes the counter, and the conditional write skips it.
  const projection = { numTimesSaved: 1, numTimesMade: 1 }
  const recipes = await db.collection('recipes').find({}, { projection }).toArray()
  const counts = await countReferences(db)

  const summary = { scanned: recipes.length, inSync: 0, drifted: [], written: 0, skipped: 0 }
  for (const recipe of recipes) {
    const expected = counts.get(String(recipe._id)) ?? { numTimesSaved: 0, numTimesMade: 0 }
    const drift = {}
    for (const field of Object.keys(COUNTERS)) {
      if (recipe[field] !== expected[field]) {
        drift[field] = { stored: recipe[field] ?? null, expected: expected[field] }
      }
    }
    if (Object.keys(drift).length === 0) {
      summary.inSync++
      continue
    }
    summary.drifted.push({ recipeId: String(recipe._id), ...drift })
    if (!apply) continue

    const filter = { _id: recipe._id }
    for (const field of Object.keys(COUNTERS)) filter[field] = recipe[field] ?? null
    const result = await db.collection('recipes').updateOne(filter, { $set: expected })
    if (result.matchedCount === 1) summary.written++
    else summary.skipped++
  }
  return summary
}

async function main() {
  const apply = process.argv.includes('--apply')
  const uri = process.env.MONGO_URI
  if (!uri) {
    console.error('MONGO_URI is not set (looked in server/.env).')
    process.exit(1)
  }
  const dbName = process.env.DB_NAME || 'prepify'
  const client = new MongoClient(uri, {
    tls: true,
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
    maxPoolSize: 10,
  })
  try {
    await client.connect()
    console.log(`Connected to MongoDB (${dbName}). Mode: ${apply ? 'APPLY (writing)' : 'DRY RUN (read-only)'}\n`)
    const summary = await reconcileSaveMadeCounts(client.db(dbName), { apply })

    const fmt = (d) => (d ? `${d.stored} -> ${d.expected}` : 'ok')
    for (const d of summary.drifted.slice(0, MAX_LISTED)) {
      console.log(`  drift  ${d.recipeId}: saved ${fmt(d.numTimesSaved)}, made ${fmt(d.numTimesMade)}`)
    }
    if (summary.drifted.length > MAX_LISTED) {
      console.log(`  ... ${summary.drifted.length - MAX_LISTED} more drifted recipes not listed`)
    }

    console.log('\nSummary')
    console.log(`  recipes scanned:   ${summary.scanned}`)
    console.log(`  already in sync:   ${summary.inSync}`)
    console.log(`  drifted:           ${summary.drifted.length}`)
    if (apply) {
      console.log(`  written:           ${summary.written}`)
      console.log(`  skipped (changed during the run, rerun to pick up): ${summary.skipped}`)
    } else {
      console.log('\nDRY RUN: nothing was written. Rerun with --apply to write.')
    }
    process.exit(0)
  } catch (err) {
    console.error('\nReconciliation failed:', err.message)
    process.exit(1)
  } finally {
    await client.close().catch(() => {})
  }
}

// Exported for tests; env and main only load when run directly.
module.exports = { reconcileSaveMadeCounts }
if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') })
  main()
}
