/**
 * Daily paid-API spend ceiling (Audit H1, D3, CR-6 / AC-4):
 * - Counter core (`bumpAndCheckQuota`) per-account, global, rollover, and TTL
 * - Fail-closed vs fail-open behavior when the quota store itself errors
 * - Cloud Vision daily quota wiring on POST /updatePhoto and PUT /editRecipe
 */

jest.mock('@jclind/ingredient-parser', () => ({ ingredientParser: jest.fn() }))
jest.mock('../util/textModeration', () => ({ moderateText: jest.fn() }))
jest.mock('../util/imageModeration', () => ({ moderateImage: jest.fn() }))

const request = require('supertest')
const app = require('../app')
const { getDB } = require('../db')
const { bumpAndCheckQuota, utcDayKey } = require('../util/paidQuota')
const { ingredientParser } = require('@jclind/ingredient-parser')
const { moderateText } = require('../util/textModeration')
const { moderateImage } = require('../util/imageModeration')
const { seedRecipe } = require('./helpers/seed')

const DAY1 = new Date('2026-07-11T12:00:00Z')
const DAY2 = new Date('2026-07-12T00:30:00Z')

const TEST_UID = 'test-uid'
const AUTH = { Authorization: 'Bearer fake-test-token' }
const CLEAN = { allowed: true, severity: 'clean', reason: null, category: null, source: 'openai' }
const IMG_CLEAN = { allowed: true, severity: 'clean', reason: null, category: null, source: 'vision' }

const img = (name) =>
  `https://firebasestorage.googleapis.com/v0/b/test-bucket/o/recipeImages%2F${TEST_UID}%2F${name}?alt=media&token=t`
const photo = (n = 1) =>
  `https://firebasestorage.googleapis.com/v0/b/test-bucket/o/profilePhotos%2F${TEST_UID}?alt=media&token=p${n}`

const RECIPE_BODY = {
  title: 'Tuscan Chicken Skillet',
  description: 'A great dish',
  cuisine: 'Italian',
  mealTypes: ['Dinner'],
  nutritionLabels: ['Low-Carb'],
  ingredients: [
    {
      id: 'i1',
      parsedIngredient: { ingredient: 'chicken', originalIngredientString: '1 lb chicken', comment: null },
      ingredientData: { name: 'chicken' },
    },
  ],
  instructions: [{ content: 'Cook the chicken', index: 0, id: 's1' }],
}

const bump = (opts) => bumpAndCheckQuota(getDB(), { surface: 'test', now: DAY1, ...opts })

describe('bumpAndCheckQuota — per-account daily cap', () => {
  afterEach(async () => {
    await getDB().collection('paidQuota').deleteMany({})
  })

  it('allows exactly perUserDaily calls, then rejects with scope=user', async () => {
    const opts = { uid: 'u1', perUserDaily: 3, globalDaily: 1000 }
    expect((await bump(opts)).allowed).toBe(true) // 1
    expect((await bump(opts)).allowed).toBe(true) // 2
    expect((await bump(opts)).allowed).toBe(true) // 3
    const over = await bump(opts) // 4
    expect(over.allowed).toBe(false)
    expect(over.scope).toBe('user')
    expect(over.cap).toBe(3)
  })

  it('keeps each account on its own budget (isolation)', async () => {
    const a = { uid: 'a', perUserDaily: 1, globalDaily: 1000 }
    const b = { uid: 'b', perUserDaily: 1, globalDaily: 1000 }
    expect((await bump(a)).allowed).toBe(true)
    expect((await bump(a)).allowed).toBe(false) // a is capped
    expect((await bump(b)).allowed).toBe(true) // b still has its own allowance
  })
})

describe('bumpAndCheckQuota — global daily ceiling (Sybil defeater)', () => {
  afterEach(async () => {
    await getDB().collection('paidQuota').deleteMany({})
  })

  it('rejects a FRESH account once the aggregate ceiling is spent, even under its own cap', async () => {
    const mk = (uid) => ({ uid, perUserDaily: 100, globalDaily: 5 })
    for (let i = 0; i < 3; i++) expect((await bump(mk('userA'))).allowed).toBe(true)
    expect((await bump(mk('sybil'))).allowed).toBe(true) // global 4
    expect((await bump(mk('sybil'))).allowed).toBe(true) // global 5
    const blocked = await bump(mk('sybil')) // global 6 > 5
    expect(blocked.allowed).toBe(false)
    expect(blocked.scope).toBe('global')
    expect(blocked.cap).toBe(5)
  })

  it('does NOT bump the global counter when the per-account cap already rejected', async () => {
    const opts = { uid: 'u', perUserDaily: 1, globalDaily: 100 }
    await bump(opts) // allowed → global 1
    await bump(opts) // rejected at per-account, global must stay 1
    const globalDoc = await getDB()
      .collection('paidQuota')
      .findOne({ _id: `${utcDayKey(DAY1)}:test:g` })
    expect(globalDoc.count).toBe(1)
  })
})

describe('bumpAndCheckQuota — daily window', () => {
  afterEach(async () => {
    await getDB().collection('paidQuota').deleteMany({})
  })

  it('resets counters when the UTC day rolls over', async () => {
    const opts = { uid: 'u', perUserDaily: 1, globalDaily: 1000 }
    expect((await bump(opts)).allowed).toBe(true) // day1: 1
    expect((await bump(opts)).allowed).toBe(false) // day1: capped
    const nextDay = await bumpAndCheckQuota(getDB(), { surface: 'test', now: DAY2, ...opts })
    expect(nextDay.allowed).toBe(true)
  })

  it('stamps expireAt for TTL cleanup', async () => {
    await bump({ uid: 'u', perUserDaily: 5, globalDaily: 5 })
    const doc = await getDB()
      .collection('paidQuota')
      .findOne({ _id: `${utcDayKey(DAY1)}:test:u:u` })
    expect(doc.expireAt instanceof Date).toBe(true)
    expect(doc.expireAt.getTime()).toBeGreaterThan(DAY1.getTime())
  })
})

describe('quota store errors — fail-closed vs fail-open', () => {
  const realFetch = global.fetch

  // Make the caller's counter for `surface` unusable, so the next $inc throws.
  const breakCounter = (surface) =>
    getDB()
      .collection('paidQuota')
      .insertOne({ _id: `${utcDayKey(new Date())}:${surface}:u:${TEST_UID}`, count: 'broken' })

  const expectUnavailable = (res) => {
    expect(res.status).toBe(503)
    expect(res.body.code).toBe('QUOTA_CHECK_UNAVAILABLE')
  }

  beforeEach(() => {
    process.env.PAID_QUOTA_ENFORCE_IN_TEST = '1'
    process.env.EDAMAM_APP_ID = 'id'
    process.env.EDAMAM_APP_KEY = 'key'
    ingredientParser.mockReset()
    moderateText.mockReset()
    moderateText.mockResolvedValue(CLEAN)
    moderateImage.mockReset()
    moderateImage.mockResolvedValue(IMG_CLEAN)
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

  it('fails closed: POST /addRecipe answers 503 and creates nothing', async () => {
    await getDB().collection('usernames').insertOne({ _id: TEST_UID, username: 'chef', username_lower: 'chef' })
    await breakCounter('recipe')
    const res = await request(app).post('/api/addRecipe').set(AUTH).send(RECIPE_BODY)
    expectUnavailable(res)
    expect(await getDB().collection('recipes').countDocuments({})).toBe(0)
    expect(moderateText).not.toHaveBeenCalled()
  })

  it('fails closed: POST /updatePhoto answers 503 without scanning', async () => {
    await breakCounter('vision')
    const res = await request(app).post('/api/updatePhoto').set(AUTH).send({ photoURL: photo(1) })
    expectUnavailable(res)
    expect(moderateImage).not.toHaveBeenCalled()
  })

  it('fails closed: PUT /editRecipe with a new image answers 503 and leaves the recipe as it was', async () => {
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

  it('fails open: POST /ingredients/parse still calls the parser', async () => {
    ingredientParser.mockResolvedValue({ ingredient: { name: 'flour' } })
    await breakCounter('ingredients')
    await request(app).post('/api/ingredients/parse').set(AUTH).send({ ingredientString: '1 cup flour' })
    expect(ingredientParser).toHaveBeenCalledTimes(1)
  })

  it('fails open: POST /nutrition/details still calls Edamam', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ calories: 1 }) })
    await breakCounter('nutrition')
    const res = await request(app).post('/api/nutrition/details').set(AUTH).send({ ingr: ['1 cup flour'] })
    expect(res.status).toBe(200)
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })
})

describe('ingredient parse and nutrition daily quotas', () => {
  const realFetch = global.fetch
  const ENV = {
    PAID_QUOTA_ENFORCE_IN_TEST: '1',
    PAID_QUOTA_INGREDIENTS_USER_DAILY: '1',
    PAID_QUOTA_NUTRITION_USER_DAILY: '1',
    EDAMAM_APP_ID: 'id',
    EDAMAM_APP_KEY: 'key',
  }

  beforeEach(() => {
    Object.assign(process.env, ENV)
    ingredientParser.mockReset()
    ingredientParser.mockResolvedValue({ ingredient: { name: 'flour' } })
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ calories: 1 }) })
  })

  afterEach(async () => {
    for (const k of Object.keys(ENV)) delete process.env[k]
    global.fetch = realFetch
    await getDB().collection('paidQuota').deleteMany({})
  })

  it.each([
    ['/api/ingredients/parse', { ingredientString: '1 cup flour' }, () => ingredientParser],
    ['/api/nutrition/details', { ingr: ['1 cup flour'] }, () => global.fetch],
  ])('POST %s charges valid calls only, and stops paying at the cap', async (url, body, paidCall) => {
    const post = (b) => request(app).post(url).set(AUTH).send(b)
    expect((await post({})).status).toBe(400) // not charged, or the next call would 429
    expect((await post(body)).status).not.toBe(429)
    expect((await post(body)).status).toBe(429)
    expect(paidCall()).toHaveBeenCalledTimes(1)
  })
})

describe('Cloud Vision daily quota wiring', () => {
  const ENV_KEYS = ['PAID_QUOTA_ENFORCE_IN_TEST', 'PAID_QUOTA_VISION_USER_DAILY', 'PAID_QUOTA_VISION_GLOBAL_DAILY']
  const RECIPE_WITH_IMG = { ...RECIPE_BODY, recipeImage: img('orig') }

  const updatePhoto = (photoURL) => request(app).post('/api/updatePhoto').set(AUTH).send({ photoURL })
  const editRecipe = (body) => request(app).put('/api/editRecipe?recipeId=vq-1').set(AUTH).send(body)

  beforeEach(async () => {
    process.env.PAID_QUOTA_ENFORCE_IN_TEST = '1'
    process.env.PAID_QUOTA_VISION_USER_DAILY = '2'
    process.env.PAID_QUOTA_VISION_GLOBAL_DAILY = '100'
    moderateText.mockReset()
    moderateText.mockResolvedValue(CLEAN)
    moderateImage.mockReset()
    moderateImage.mockResolvedValue(IMG_CLEAN)
    await seedRecipe({ ...RECIPE_WITH_IMG, _id: 'vq-1', userId: TEST_UID })
  })

  afterEach(async () => {
    for (const k of ENV_KEYS) delete process.env[k]
    const db = getDB()
    await Promise.all([
      db.collection('paidQuota').deleteMany({}),
      db.collection('recipes').deleteMany({}),
    ])
  })

  it('POST /updatePhoto returns 429 past cap without scanning, while clearing photo is uncharged', async () => {
    // Clearing photo never charges or scans.
    for (let i = 0; i < 3; i++) {
      expect((await updatePhoto('')).status).toBe(200)
    }
    expect(await getDB().collection('paidQuota').countDocuments({})).toBe(0)

    expect((await updatePhoto(photo(1))).status).toBe(200)
    expect((await updatePhoto(photo(2))).status).toBe(200)
    const res = await updatePhoto(photo(3))
    expect(res.status).toBe(429)
    expect(res.body.code).toBe('DAILY_QUOTA_EXCEEDED')
    expect(moderateImage).toHaveBeenCalledTimes(2)
  })

  it('PUT /editRecipe text-only edits are not charged, even past the cap', async () => {
    for (let i = 0; i < 4; i++) {
      const res = await editRecipe({ ...RECIPE_WITH_IMG, title: `Edit ${i}` })
      expect(res.status).toBe(200)
    }
    expect(await getDB().collection('paidQuota').countDocuments({})).toBe(0)
  })

  it('updatePhoto and editRecipe share one Vision budget and leave the recipe unchanged on 429', async () => {
    expect((await updatePhoto(photo(1))).status).toBe(200)
    expect((await editRecipe({ ...RECIPE_WITH_IMG, recipeImage: img('a') })).status).toBe(200)

    expect((await updatePhoto(photo(2))).status).toBe(429)
    const blockedEdit = await editRecipe({ ...RECIPE_WITH_IMG, title: 'Renamed', recipeImage: img('b') })
    expect(blockedEdit.status).toBe(429)
    expect(blockedEdit.body.code).toBe('DAILY_QUOTA_EXCEEDED')

    const saved = await getDB().collection('recipes').findOne({ _id: 'vq-1' })
    expect(saved.recipeImage).toBe(img('a'))
    expect(saved.title).toBe(RECIPE_WITH_IMG.title)
  })
})
