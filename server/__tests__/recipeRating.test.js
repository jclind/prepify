/**
 * Unit coverage for util/recipeRating.js:
 * - Pure read (`computeRecipeRating`) filtering, star-bucketing, and non-mutation
 * - Persisting recompute (`recomputeRecipeRating`) healing and CR-10 concurrency safety
 */
const { getDB } = require('../db')
const {
  computeRecipeRating,
  recomputeRecipeRating,
} = require('../util/recipeRating')

const RECIPE_ID = 'recipe-rating-unit'

async function seed(ratingDocs, storedAggregate) {
  await getDB()
    .collection('recipes')
    .insertOne({ _id: RECIPE_ID, title: 'x', rating: storedAggregate })
  if (ratingDocs.length) await getDB().collection('ratings').insertMany(ratingDocs)
}

afterEach(async () => {
  await Promise.all([
    getDB().collection('recipes').deleteMany({}),
    getDB().collection('ratings').deleteMany({}),
  ])
})

describe('computeRecipeRating (pure read)', () => {
  it('averages only visible numeric-rating docs and buckets into nearest whole star', async () => {
    await seed([
      { recipeId: RECIPE_ID, userId: 'a', rating: 1 },
      { recipeId: RECIPE_ID, userId: 'b', rating: 4 },
      { recipeId: RECIPE_ID, userId: 'c', rating: '4' }, // legacy string → 4
      { recipeId: RECIPE_ID, userId: 'd', rating: 4.4 }, // rounds down → 4
      { recipeId: RECIPE_ID, userId: 'e', rating: 4.6 }, // rounds up → 5
      { recipeId: RECIPE_ID, userId: 'f', rating: 3, moderationHidden: true }, // hidden → excluded
      { recipeId: RECIPE_ID, userId: 'g', rating: null }, // review-only → ignored
    ], { rateCount: 0, rateValue: 0 })

    const agg = await computeRecipeRating(getDB(), RECIPE_ID)
    expect(agg).toEqual({
      rateCount: 5,
      rateValue: 3.6,
      breakdown: { 1: 1, 2: 0, 3: 0, 4: 3, 5: 1 },
    })
  })

  it('does NOT write — the stored aggregate is left untouched', async () => {
    await seed([{ recipeId: RECIPE_ID, userId: 'a', rating: 4 }], {
      rateCount: 99,
      rateValue: 1,
    })

    await computeRecipeRating(getDB(), RECIPE_ID)

    const recipe = await getDB().collection('recipes').findOne({ _id: RECIPE_ID })
    expect(recipe.rating).toEqual({ rateCount: 99, rateValue: 1 })
  })
})

describe('recomputeRecipeRating (persisting)', () => {
  it('heals a drifted stored aggregate onto the recipe doc', async () => {
    await seed([{ recipeId: RECIPE_ID, userId: 'a', rating: 4 }], {
      rateCount: 99,
      rateValue: 1,
    })

    const returned = await recomputeRecipeRating(getDB(), RECIPE_ID)
    expect(returned).toEqual({
      rateCount: 1,
      rateValue: 4,
      breakdown: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 0 },
    })

    const recipe = await getDB().collection('recipes').findOne({ _id: RECIPE_ID })
    expect(recipe.rating).toEqual({
      rateCount: 1,
      rateValue: 4,
      breakdown: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 0 },
    })
  })

  // CR-10: two recomputes race. A reads the ratings, then stalls; a new rating
  // lands and recompute B writes the fresh aggregate; then A resumes. A's older
  // snapshot must not overwrite B's newer aggregate.
  it('never lets an older snapshot overwrite a newer aggregate', async () => {
    await seed([{ recipeId: RECIPE_ID, userId: 'a', rating: 5 }], { rateCount: 0, rateValue: 0 })
    const db = getDB()

    let signalRead
    const readDone = new Promise((resolve) => { signalRead = resolve })
    let release
    const gate = new Promise((resolve) => { release = resolve })
    const stalledDb = {
      collection(name) {
        const coll = db.collection(name)
        if (name !== 'ratings') return coll
        return {
          find: (...args) => ({
            toArray: async () => {
              const docs = await coll.find(...args).toArray()
              signalRead()
              await gate
              return docs
            },
          }),
        }
      },
    }

    const stale = recomputeRecipeRating(stalledDb, RECIPE_ID)
    await readDone
    await db.collection('ratings').insertOne({ recipeId: RECIPE_ID, userId: 'b', rating: 1 })
    await recomputeRecipeRating(db, RECIPE_ID)
    release()
    await stale

    const recipe = await db.collection('recipes').findOne({ _id: RECIPE_ID })
    expect(recipe.rating).toEqual({
      rateCount: 2,
      rateValue: 3,
      breakdown: { 1: 1, 2: 0, 3: 0, 4: 0, 5: 1 },
    })
  })

  // A newer recompute can bump the revision and then fail before writing. The
  // older one must not just drop its write, or nobody persists an aggregate.
  it('retries from a fresh read when a newer recompute bumped and died', async () => {
    await seed([{ recipeId: RECIPE_ID, userId: 'a', rating: 5 }], { rateCount: 0, rateValue: 0 })
    const db = getDB()

    let signalRead
    const readDone = new Promise((resolve) => { signalRead = resolve })
    let release
    const gate = new Promise((resolve) => { release = resolve })
    let stalled = false
    const stalledDb = {
      collection(name) {
        const coll = db.collection(name)
        if (name !== 'ratings') return coll
        return {
          find: (...args) => ({
            toArray: async () => {
              const docs = await coll.find(...args).toArray()
              if (!stalled) {
                stalled = true
                signalRead()
                await gate
              }
              return docs
            },
          }),
        }
      },
    }

    const pending = recomputeRecipeRating(stalledDb, RECIPE_ID)
    await readDone
    await db.collection('ratings').insertOne({ recipeId: RECIPE_ID, userId: 'b', rating: 1 })
    await db.collection('recipes').updateOne({ _id: RECIPE_ID }, { $inc: { ratingRevision: 1 } })
    release()
    await pending

    const recipe = await db.collection('recipes').findOne({ _id: RECIPE_ID })
    expect(recipe.rating).toEqual({
      rateCount: 2,
      rateValue: 3,
      breakdown: { 1: 1, 2: 0, 3: 0, 4: 0, 5: 1 },
    })
  })
})
