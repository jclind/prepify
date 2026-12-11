/**
 * D3 of the 2026-11-06 review fix plan: what a paid route does when the daily
 * quota counter itself errors (a Mongo hiccup, not a spent quota).
 *
 * - Vision (profile photo, recipe image change) and recipe create fail CLOSED:
 *   the paid call doesn't run, and the caller gets a 503 that says to retry,
 *   not the 429 "daily limit reached", which would be false.
 * - Ingredient parse and nutrition fail OPEN, as before. Parse is the core of
 *   adding a recipe and is cheap.
 *
 * The counter is broken for real, with no mock: a counter doc whose `count` is
 * a string makes Mongo's $inc throw, the same path a database error takes.
 * PAID_QUOTA_ENFORCE_IN_TEST turns the quota on for this file.
 */

jest.mock('@jclind/ingredient-parser', () => ({ ingredientParser: jest.fn() }))
jest.mock('../util/textModeration', () => ({ moderateText: jest.fn() }))
jest.mock('../util/imageModeration', () => ({ moderateImage: jest.fn() }))

const request = require('supertest')
const app = require('../app')
const { getDB } = require('../db')
const { utcDayKey } = require('../util/paidQuota')
const { ingredientParser } = require('@jclind/ingredient-parser')
const { moderateText } = require('../util/textModeration')
const { moderateImage } = require('../util/imageModeration')
const { seedRecipe } = require('./helpers/seed')

const TEST_UID = 'test-uid'
const AUTH = { Authorization: 'Bearer fake-test-token' }
const CLEAN = { allowed: true, severity: 'clean', reason: null, category: null, source: 'openai' }

const img = (name) =>
  `https://firebasestorage.googleapis.com/v0/b/test-bucket/o/recipeImages%2F${TEST_UID}%2F${name}?alt=media&token=t`
const photo = `https://firebasestorage.googleapis.com/v0/b/test-bucket/o/profilePhotos%2F${TEST_UID}?alt=media&token=p1`

const RECIPE_BODY = {
  title: 'Tuscan Chicken Skillet',
  description: 'A great dish',
  cuisine: 'Italian',
  mealTypes: ['dinner'],
  nutritionLabels: ['low-carb'],
  ingredients: [
    {
      id: 'i1',
      parsedIngredient: { ingredient: 'chicken', originalIngredientString: '1 lb chicken', comment: null },
      ingredientData: { name: 'chicken' },
    },
  ],
  instructions: [{ content: 'Cook the chicken', index: 0, id: 's1' }],
}

// Make the caller's counter for `surface` unusable, so the next charge throws.
const breakCounter = (surface) =>
  getDB()
    .collection('paidQuota')
    .insertOne({ _id: `${utcDayKey(new Date())}:${surface}:u:${TEST_UID}`, count: 'broken' })

const expectUnavailable = (res) => {
  expect(res.status).toBe(503)
  expect(res.body.code).toBe('QUOTA_CHECK_UNAVAILABLE')
}

const realFetch = global.fetch

beforeEach(() => {
  process.env.PAID_QUOTA_ENFORCE_IN_TEST = '1'
  process.env.EDAMAM_APP_ID = 'id'
  process.env.EDAMAM_APP_KEY = 'key'
  ingredientParser.mockReset()
  moderateText.mockReset()
  moderateText.mockResolvedValue(CLEAN)
  moderateImage.mockReset()
  moderateImage.mockResolvedValue({ ...CLEAN, source: 'vision' })
  jest.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(async () => {
  jest.restoreAllMocks()
  delete process.env.PAID_QUOTA_ENFORCE_IN_TEST
  delete process.env.EDAMAM_APP_ID
  delete process.env.EDAMAM_APP_KEY
  global.fetch = realFetch
  const db = getDB()
  await Promise.all(
    ['paidQuota', 'recipes', 'usernames', 'userRecipeData'].map((c) => db.collection(c).deleteMany({}))
  )
})

describe('fails closed', () => {
  it('POST /addRecipe answers 503 and creates nothing', async () => {
    await getDB().collection('usernames').insertOne({ _id: TEST_UID, username: 'chef', username_lower: 'chef' })
    await breakCounter('recipe')
    const res = await request(app).post('/api/addRecipe').set(AUTH).send(RECIPE_BODY)
    expectUnavailable(res)
    expect(await getDB().collection('recipes').countDocuments({})).toBe(0)
    expect(moderateText).not.toHaveBeenCalled()
  })

  it('POST /updatePhoto answers 503 without scanning', async () => {
    await breakCounter('vision')
    const res = await request(app).post('/api/updatePhoto').set(AUTH).send({ photoURL: photo })
    expectUnavailable(res)
    expect(moderateImage).not.toHaveBeenCalled()
  })

  it('PUT /editRecipe with a new image answers 503 and leaves the recipe as it was', async () => {
    await seedRecipe({ ...RECIPE_BODY, recipeImage: img('orig'), _id: 'fc-1', userId: TEST_UID })
    await breakCounter('vision')
    const res = await request(app)
      .put('/api/editRecipe?recipeId=fc-1')
      .set(AUTH)
      .send({ ...RECIPE_BODY, title: 'Renamed', recipeImage: img('new') })
    expectUnavailable(res)
    expect(moderateImage).not.toHaveBeenCalled()
    const saved = await getDB().collection('recipes').findOne({ _id: 'fc-1' })
    expect(saved.recipeImage).toBe(img('orig'))
    expect(saved.title).toBe(RECIPE_BODY.title)
  })
})

describe('fails open', () => {
  it('POST /ingredients/parse still calls the parser', async () => {
    ingredientParser.mockResolvedValue({ ingredient: { name: 'flour' } })
    await breakCounter('ingredients')
    await request(app).post('/api/ingredients/parse').set(AUTH).send({ ingredientString: '1 cup flour' })
    expect(ingredientParser).toHaveBeenCalledTimes(1)
  })

  it('POST /nutrition/details still calls Edamam', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ calories: 1 }) })
    await breakCounter('nutrition')
    const res = await request(app).post('/api/nutrition/details').set(AUTH).send({ ingr: ['1 cup flour'] })
    expect(res.status).toBe(200)
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })
})
