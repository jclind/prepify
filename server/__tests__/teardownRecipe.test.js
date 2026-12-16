// Recipe delete and account delete teardown cascade integrity (4f / 4g):
// - Removes both string and ObjectId references without touching unrelated data
// - Decrements other users' recipe save/made counters on account delete, floored at 0
const request = require('supertest')
const { ObjectId } = require('mongodb')
const app = require('../app')
const { getDB } = require('../db')
const { seedUser } = require('./helpers/seed')

const OWNER = 'test-uid' // mocked verifyIdToken always returns this uid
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
  const db = getDB()
  await Promise.all(
    ['recipes', 'ratings', 'userRecipeData', 'usernames', 'userProfiles', 'users', 'auditLog'].map(
      (name) => db.collection(name).deleteMany({})
    )
  )
})

async function seedTeardown() {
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

const deleteRecipe = () =>
  request(server).delete(`/api/deleteRecipe?recipeId=${recipeHex}`).set(AUTH)
const deleteAccount = () => request(server).post('/api/deleteAccount').set(AUTH)

describe.each([
  ['DELETE /deleteRecipe', deleteRecipe],
  ['POST /deleteAccount', deleteAccount],
])('%s teardown', (_name, run) => {
  it('removes string and ObjectId references and leaves unrelated data alone', async () => {
    await seedTeardown()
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

describe('POST /deleteAccount save and made counters', () => {
  it("decrements other users' recipe numTimesSaved/numTimesMade and never goes below 0", async () => {
    const db = getDB()
    const sharedOid = new ObjectId()
    const sharedHex = String(sharedOid)

    await seedUser(OWNER, 'goner')
    await db.collection('recipes').insertMany([
      { _id: sharedOid, userId: BYSTANDER, title: 'Soup', numTimesSaved: 3, numTimesMade: 2 },
      { _id: 'legacy-zero', userId: BYSTANDER, title: 'Zero', numTimesSaved: 0, numTimesMade: 0 },
      { _id: 'untouched', userId: BYSTANDER, title: 'Other', numTimesSaved: 4, numTimesMade: 4 },
      { _id: 'own-recipe', userId: OWNER, title: 'Own', numTimesSaved: 5, numTimesMade: 5 },
    ])
    await db.collection('userRecipeData').insertOne({
      _id: OWNER,
      savedRecipes: [
        { recipeId: sharedHex, dateSaved: '1' },
        { recipeId: 'legacy-zero', dateSaved: '2' },
        { recipeId: 'own-recipe', dateSaved: '3' },
      ],
      madeRecipes: [{ recipeId: sharedOid }, { recipeId: 'legacy-zero' }, { recipeId: 'own-recipe' }],
    })

    expect((await deleteAccount()).status).toBe(200)

    const counters = (_id) =>
      db.collection('recipes').findOne({ _id }, { projection: { _id: 0, numTimesSaved: 1, numTimesMade: 1 } })

    expect(await counters(sharedOid)).toEqual({ numTimesSaved: 2, numTimesMade: 1 })
    expect(await counters('legacy-zero')).toEqual({ numTimesSaved: 0, numTimesMade: 0 })
    expect(await counters('untouched')).toEqual({ numTimesSaved: 4, numTimesMade: 4 })
    expect(await db.collection('recipes').findOne({ _id: 'own-recipe' })).toBeNull()
  })
})
