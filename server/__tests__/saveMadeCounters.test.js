// 4g (CR-12, AC-12): account delete takes the user's saves and made marks back
// off other people's recipes, and a reconcile script recomputes both counters
// from the userRecipeData lists.
const request = require('supertest')
const { ObjectId, Collection } = require('mongodb')
const app = require('../app')
const { getDB } = require('../db')
const { seedUser } = require('./helpers/seed')
const { reconcileSaveMadeCounts } = require('../scripts/reconcileSaveMadeCounts')

const GONER = 'test-uid' // the mocked verifyIdToken always returns this uid
const OTHER = 'other-uid'
const AUTH = { Authorization: 'Bearer fake-test-token' }

const recipe = (_id, userId, counts) => ({
  _id,
  userId,
  title: 'Soup',
  mealTypes: ['Dinner'],
  ingredients: [{ id: 'i1', parsedIngredient: { ingredientName: 'water' } }],
  ...counts,
})

const sharedOid = new ObjectId()
const sharedHex = String(sharedOid)

let server
beforeAll(() => {
  server = app.listen(0)
})
afterAll((done) => {
  server.close(done)
})

afterEach(async () => {
  jest.restoreAllMocks()
  const db = getDB()
  await Promise.all(
    ['recipes', 'ratings', 'userRecipeData', 'usernames', 'userProfiles', 'users', 'auditLog'].map(
      (name) => db.collection(name).deleteMany({})
    )
  )
})

const counters = async (_id) =>
  getDB()
    .collection('recipes')
    .findOne({ _id }, { projection: { _id: 0, numTimesSaved: 1, numTimesMade: 1 } })

describe('POST /deleteAccount save and made counters', () => {
  async function seed() {
    const db = getDB()
    await seedUser(GONER, 'goner')
    await db.collection('recipes').insertMany([
      recipe(sharedOid, OTHER, { numTimesSaved: 3, numTimesMade: 2 }),
      recipe('legacy-zero', OTHER, { numTimesSaved: 0, numTimesMade: 0 }),
      recipe('untouched', OTHER, { numTimesSaved: 4, numTimesMade: 4 }),
      recipe('own-recipe', GONER, { numTimesSaved: 5, numTimesMade: 5 }),
    ])
    await db.collection('userRecipeData').insertOne({
      _id: GONER,
      // Saved as the string id, made as an ObjectId (older shape).
      savedRecipes: [
        { recipeId: sharedHex, dateSaved: '1' },
        { recipeId: 'legacy-zero', dateSaved: '2' },
        { recipeId: 'own-recipe', dateSaved: '3' },
      ],
      madeRecipes: [{ recipeId: sharedOid }, { recipeId: 'legacy-zero' }, { recipeId: 'own-recipe' }],
    })
  }

  it("takes one save and one made mark off another user's recipe", async () => {
    await seed()
    expect((await request(server).post('/api/deleteAccount').set(AUTH)).status).toBe(200)
    expect(await counters(sharedOid)).toEqual({ numTimesSaved: 2, numTimesMade: 1 })
    expect(await counters('untouched')).toEqual({ numTimesSaved: 4, numTimesMade: 4 })
  })

  it('never takes a counter below 0', async () => {
    await seed()
    expect((await request(server).post('/api/deleteAccount').set(AUTH)).status).toBe(200)
    expect(await counters('legacy-zero')).toEqual({ numTimesSaved: 0, numTimesMade: 0 })
  })

  it("leaves the user's own recipes out of the decrement (they are deleted)", async () => {
    await seed()
    const filters = []
    const original = Collection.prototype.updateMany
    jest.spyOn(Collection.prototype, 'updateMany').mockImplementation(function (filter, ...rest) {
      if (this.collectionName === 'recipes') filters.push(JSON.stringify(filter))
      return original.call(this, filter, ...rest)
    })
    expect((await request(server).post('/api/deleteAccount').set(AUTH)).status).toBe(200)
    expect(filters.length).toBeGreaterThan(0)
    for (const f of filters) expect(f).not.toContain('own-recipe')
    expect(await getDB().collection('recipes').findOne({ _id: 'own-recipe' })).toBeNull()
  })
})

describe('reconcileSaveMadeCounts', () => {
  async function seed() {
    const db = getDB()
    await db.collection('recipes').insertMany([
      recipe(sharedOid, OTHER, { numTimesSaved: 5, numTimesMade: 0 }),
      recipe('in-sync', OTHER, { numTimesSaved: 1, numTimesMade: 1 }),
      recipe('no-counters', OTHER, {}),
    ])
    await db.collection('userRecipeData').insertMany([
      {
        _id: 'u1',
        // Both forms of the same id from one user count once.
        savedRecipes: [{ recipeId: sharedHex }, { recipeId: sharedOid }],
        madeRecipes: [{ recipeId: sharedOid }],
      },
      {
        _id: 'u2',
        savedRecipes: [{ recipeId: sharedOid }, { recipeId: 'in-sync' }, { recipeId: 'gone' }],
        madeRecipes: [{ recipeId: 'in-sync' }],
      },
      { _id: 'u3', savedRecipes: [{ recipeId: 'no-counters' }] },
    ])
  }

  it('reports drift in a dry run and writes nothing', async () => {
    await seed()
    const summary = await reconcileSaveMadeCounts(getDB())
    expect(summary).toMatchObject({ scanned: 3, inSync: 1, written: 0 })
    expect(summary.drifted.map((d) => d.recipeId).sort()).toEqual(['no-counters', sharedHex].sort())
    expect(await counters(sharedOid)).toEqual({ numTimesSaved: 5, numTimesMade: 0 })
    expect(await counters('no-counters')).toEqual({})
  })

  it('fixes drift with apply, counting string and ObjectId references, and is safe to rerun', async () => {
    await seed()
    const summary = await reconcileSaveMadeCounts(getDB(), { apply: true })
    expect(summary).toMatchObject({ written: 2, skipped: 0 })
    expect(await counters(sharedOid)).toEqual({ numTimesSaved: 2, numTimesMade: 1 })
    expect(await counters('in-sync')).toEqual({ numTimesSaved: 1, numTimesMade: 1 })
    expect(await counters('no-counters')).toEqual({ numTimesSaved: 1, numTimesMade: 0 })

    const again = await reconcileSaveMadeCounts(getDB(), { apply: true })
    expect(again).toMatchObject({ inSync: 3, drifted: [], written: 0 })
  })
})
