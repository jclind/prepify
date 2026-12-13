// 4f (AC-7, CR-23, DV-22): recipe delete and account delete share one teardown
// helper. Its writes must only target documents that reference the recipe, and
// it must pull references stored as either a string or an ObjectId.
const request = require('supertest')
const { ObjectId, Collection } = require('mongodb')
const app = require('../app')
const { getDB } = require('../db')
const { seedUser } = require('./helpers/seed')

const OWNER = 'test-uid' // the mocked verifyIdToken always returns this uid
const FAN = 'fan-uid'
const BYSTANDER = 'bystander-uid'
const AUTH = { Authorization: 'Bearer fake-test-token' }

const recipeOid = new ObjectId()
const recipeHex = String(recipeOid)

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

// The owner's created list holds the ObjectId form (what addRecipe used to
// push). The fan saved the recipe as a string and, for coverage of the other
// shape, made it as an ObjectId. The bystander never touched it.
async function seed() {
  const db = getDB()
  await seedUser(OWNER, 'owner')
  await db.collection('recipes').insertMany([
    { _id: recipeOid, userId: OWNER, title: 'Doomed' },
    { _id: 'other-recipe', userId: BYSTANDER, title: 'Safe' },
  ])
  await db.collection('userRecipeData').insertMany([
    { _id: OWNER, userRecipes: [{ recipeId: recipeOid }], savedRecipes: [], madeRecipes: [] },
    {
      _id: FAN,
      savedRecipes: [
        { recipeId: recipeHex, dateSaved: '1', collectionIds: ['c1'] },
        { recipeId: 'other-recipe', dateSaved: '2' },
      ],
      madeRecipes: [{ recipeId: recipeOid }, { recipeId: 'other-recipe' }],
    },
    { _id: BYSTANDER, userRecipes: [{ recipeId: 'other-recipe' }], savedRecipes: [{ recipeId: 'other-recipe' }] },
  ])
  await db.collection('ratings').insertMany([
    { userId: FAN, recipeId: recipeHex, rating: 5 },
    { userId: BYSTANDER, recipeId: 'other-recipe', rating: 4 },
  ])
}

// Records every updateMany/deleteMany the routes issue, by collection name.
function spyOnBulkWrites() {
  const calls = []
  for (const method of ['updateMany', 'deleteMany']) {
    const original = Collection.prototype[method]
    jest.spyOn(Collection.prototype, method).mockImplementation(function (filter, ...rest) {
      calls.push({ collection: this.collectionName, method, filter })
      return original.call(this, filter, ...rest)
    })
  }
  return calls
}

const deleteRecipe = () =>
  request(server).delete(`/api/deleteRecipe?recipeId=${recipeHex}`).set(AUTH)
const deleteAccount = () => request(server).post('/api/deleteAccount').set(AUTH)

describe.each([
  ['DELETE /deleteRecipe', deleteRecipe],
  ['POST /deleteAccount', deleteAccount],
])('%s teardown', (_name, run) => {
  it('only issues bulk writes whose filter matches documents referencing the recipe', async () => {
    await seed()
    const calls = spyOnBulkWrites()
    expect((await run()).status).toBe(200)

    const db = getDB()
    const teardownCalls = calls.filter((c) => ['userRecipeData', 'ratings'].includes(c.collection))
    expect(teardownCalls.length).toBeGreaterThan(0)
    for (const { collection, filter } of calls) {
      // No user-wide or collection-wide write.
      expect(Object.keys(filter)).not.toHaveLength(0)
      // Re-run each filter: the bystander's documents never match it.
      if (collection === 'userRecipeData') {
        const matched = await db.collection(collection).find(filter).map((d) => d._id).toArray()
        expect(matched).not.toContain(BYSTANDER)
      }
    }
    // The userRecipeData pull is keyed on the recipe id in both forms.
    const pull = calls.find((c) => c.collection === 'userRecipeData' && c.method === 'updateMany')
    const text = JSON.stringify(pull.filter)
    expect(text).toContain(recipeHex)
    expect(text).toContain('savedRecipes.recipeId')
  })

  it('removes string and ObjectId references and leaves unrelated data alone', async () => {
    await seed()
    expect((await run()).status).toBe(200)

    const db = getDB()
    expect(await db.collection('recipes').findOne({ _id: recipeOid })).toBeNull()
    expect(await db.collection('ratings').countDocuments({ recipeId: recipeHex })).toBe(0)

    const fan = await db.collection('userRecipeData').findOne({ _id: FAN })
    expect(fan.savedRecipes).toEqual([{ recipeId: 'other-recipe', dateSaved: '2' }])
    expect(fan.madeRecipes).toEqual([{ recipeId: 'other-recipe' }])

    const owner = await db.collection('userRecipeData').findOne({ _id: OWNER })
    if (owner) expect(owner.userRecipes).toEqual([])

    const bystander = await db.collection('userRecipeData').findOne({ _id: BYSTANDER })
    expect(bystander).toEqual({
      _id: BYSTANDER,
      userRecipes: [{ recipeId: 'other-recipe' }],
      savedRecipes: [{ recipeId: 'other-recipe' }],
    })
    expect(await db.collection('recipes').findOne({ _id: 'other-recipe' })).not.toBeNull()
    expect(await db.collection('ratings').countDocuments({ recipeId: 'other-recipe' })).toBe(1)
  })
})

describe('POST /addRecipe created-list reference', () => {
  it('stores the new recipe id in userRecipes as a string', async () => {
    await seedUser(OWNER, 'owner')
    const res = await request(server)
      .post('/api/addRecipe')
      .set(AUTH)
      .send({
        title: 'Fresh',
        ingredients: [{ id: 'i1', parsedIngredient: { originalIngredientString: '1 tsp salt' } }],
        instructions: [{ content: 'Add salt', index: 1, id: 's1' }],
        mealTypes: ['Dinner'],
      })
    expect(res.status).toBe(201)

    const data = await getDB().collection('userRecipeData').findOne({ _id: OWNER })
    expect(data.userRecipes).toEqual([{ recipeId: res.body._id }])
    expect(typeof data.userRecipes[0].recipeId).toBe('string')
  })
})
