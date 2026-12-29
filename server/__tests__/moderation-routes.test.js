/**
 * Automated text & image moderation wired into the write routes, visibility
 * split for pending_review, admin approve endpoint, and report-close strand
 * guard.
 */

jest.mock('../util/textModeration', () => ({ moderateText: jest.fn() }))
jest.mock('../util/imageModeration', () => ({ moderateImage: jest.fn() }))

const request = require('supertest')
const admin = require('firebase-admin') // auto-mocked
const app = require('../app')
const { getDB } = require('../db')
const { moderateText } = require('../util/textModeration')
const { moderateImage } = require('../util/imageModeration')
const { SYSTEM_ACTOR } = require('../util/auditLog')
const { recipeIdQuery } = require('../util/recipeIdQuery')
const { seedRecipe, seedUser } = require('./helpers/seed')

const TEST_UID = 'test-uid'
const AUTH = { Authorization: 'Bearer fake-test-token' }

const HIGH = { allowed: false, severity: 'high', reason: 'openai:hate:0.97', category: 'hate', source: 'openai' }
const MEDIUM = { allowed: false, severity: 'medium', reason: 'openai:harassment:0.60', category: 'harassment', source: 'openai' }
const CLEAN = { allowed: true, severity: 'clean', reason: null, category: null, source: 'openai' }

const IMG_HIGH = { allowed: false, severity: 'high', reason: 'vision:adult:VERY_LIKELY', category: 'adult', source: 'vision' }
const IMG_MEDIUM = { allowed: false, severity: 'medium', reason: 'vision:racy:VERY_LIKELY', category: 'racy', source: 'vision' }
const IMG_CLEAN = { allowed: true, severity: 'clean', reason: null, category: null, source: 'vision' }
const IMG_UNSCANNED = { allowed: false, severity: 'medium', reason: 'vision:unscanned', category: 'unscanned', source: 'error' }

const RECIPE_BODY = {
  title: 'Tuscan Chicken Skillet',
  description: 'A great dish',
  cuisine: 'Italian',
  mealTypes: ['Dinner'],
  nutritionLabels: ['Low-Carb'],
  rating: { rateCount: 0, rateValue: 0 },
  createdAt: '1000000',
  ingredients: [
    {
      id: 'i1',
      parsedIngredient: { ingredient: 'chicken', originalIngredientString: '1 lb chicken', comment: null },
      ingredientData: { name: 'chicken' },
    },
  ],
  instructions: [{ content: 'Cook the chicken', index: 0, id: 's1' }],
  recipeImage: 'https://firebasestorage.googleapis.com/v0/b/test-bucket/o/recipeImages%2Ftest-uid%2Ft.jpg?alt=media&token=abc',
}

beforeEach(() => {
  moderateText.mockReset()
  moderateText.mockResolvedValue(CLEAN)
  moderateImage.mockReset()
  moderateImage.mockResolvedValue(IMG_CLEAN)
  admin.__updateUser.mockClear()
})

const seedCreatorUsername = () =>
  getDB().collection('usernames').updateOne(
    { _id: TEST_UID },
    { $set: { username: 'chef_test', username_lower: 'chef_test' } },
    { upsert: true }
  )

afterEach(async () => {
  admin.__resetClaims()
  admin.__resetUsers()
  const db = getDB()
  await Promise.all([
    db.collection('recipes').deleteMany({}),
    db.collection('ratings').deleteMany({}),
    db.collection('reports').deleteMany({}),
    db.collection('auditLog').deleteMany({}),
    db.collection('usernames').deleteMany({}),
    db.collection('userRecipeData').deleteMany({}),
    db.collection('userProfiles').deleteMany({}),
  ])
})

describe('POST /addRecipe — moderation tiers', () => {
  beforeEach(seedCreatorUsername)

  it('high confidence → 422 blocked, nothing persisted', async () => {
    moderateText.mockResolvedValue(HIGH)
    const res = await request(app).post('/api/addRecipe').set(AUTH).send(RECIPE_BODY)
    expect(res.status).toBe(422)
    expect(res.body.code).toBe('CONTENT_BLOCKED')
    expect(await getDB().collection('recipes').countDocuments({})).toBe(0)
  })

  it('medium confidence → 201 pending_review + open automod report + system audit', async () => {
    moderateText.mockResolvedValue(MEDIUM)
    const res = await request(app).post('/api/addRecipe').set(AUTH).send(RECIPE_BODY)
    expect(res.status).toBe(201)
    expect(res.body.pendingReview).toBe(true)

    const db = getDB()
    const recipe = await db.collection('recipes').findOne(recipeIdQuery(res.body._id))
    expect(recipe.status).toBe('pending_review')

    const report = await db.collection('reports').findOne({ recipeId: String(res.body._id) })
    expect(report).toMatchObject({
      targetType: 'recipe',
      reporterUid: SYSTEM_ACTOR.uid,
      status: 'open',
      source: 'automod',
    })

    const audit = await db.collection('auditLog').findOne({ action: 'recipe.autohold' })
    expect(audit).toMatchObject({ actorType: 'system', actorUid: SYSTEM_ACTOR.uid, targetType: 'recipe' })
  })

  it('high-confidence image → 422 blocked, nothing persisted', async () => {
    moderateImage.mockResolvedValue(IMG_HIGH)
    const res = await request(app).post('/api/addRecipe').set(AUTH).send(RECIPE_BODY)
    expect(res.status).toBe(422)
    expect(res.body.code).toBe('CONTENT_BLOCKED')
    expect(await getDB().collection('recipes').countDocuments({})).toBe(0)
  })

  it('image fails CLOSED: an unscanned (scan-error) image holds the recipe', async () => {
    moderateImage.mockResolvedValue(IMG_UNSCANNED)
    const res = await request(app).post('/api/addRecipe').set(AUTH).send(RECIPE_BODY)
    expect(res.status).toBe(201)
    expect(res.body.pendingReview).toBe(true)
    expect((await getDB().collection('recipes').findOne(recipeIdQuery(res.body._id))).status).toBe('pending_review')
  })
})

describe('POST /addRecipe: the same submitId twice', () => {
  beforeEach(seedCreatorUsername)
  afterEach(() => getDB().collection('recipeSubmits').deleteMany({}))

  const publish = (submitId, body = {}) =>
    request(app).post('/api/addRecipe').set(AUTH).send({ ...RECIPE_BODY, ...body, submitId })
  const recipes = () => getDB().collection('recipes').find({}).toArray()

  it('answers with the saved recipe, unchanged and without another scan', async () => {
    moderateText.mockResolvedValue(MEDIUM)
    const nutritionData = { calories: 200 }
    const first = await publish('draft-1', { nutritionData })
    const again = await publish('draft-1', { title: 'New title' })

    expect(first.status).toBe(201)
    expect(first.body.alreadySaved).toBeUndefined()
    expect(again.status).toBe(200)
    expect(again.body).toEqual({
      _id: first.body._id,
      pendingReview: true,
      alreadySaved: true,
      nutritionData,
    })
    expect((await recipes()).map(r => r.title)).toEqual([RECIPE_BODY.title])
    expect(moderateText).toHaveBeenCalledTimes(1)
  })

  it('keeps one recipe when both tries run at once', async () => {
    // Neither scan ends until both have started, so both tries pass the first check.
    let bothStarted
    const gate = new Promise(resolve => (bothStarted = resolve))
    moderateText.mockImplementation(async () => {
      if (moderateText.mock.calls.length === 2) bothStarted()
      await gate
      return CLEAN
    })
    const [a, b] = await Promise.all([publish('draft-1'), publish('draft-1')])

    expect([a.status, b.status].sort()).toEqual([200, 201])
    expect(a.body._id).toBe(b.body._id)
    expect(await recipes()).toHaveLength(1)
  })

  it('saves after a refused try, and keeps other submits and accounts apart', async () => {
    moderateText.mockResolvedValueOnce(HIGH)
    expect((await publish('draft-1')).status).toBe(422)
    expect((await publish('draft-1')).status).toBe(201)
    expect((await publish('draft-2')).status).toBe(201)
    expect((await publish(undefined)).status).toBe(201)
    expect((await publish(undefined)).status).toBe(201)

    await seedUser('other-uid', 'other_cook')
    admin.__verifyIdToken.mockResolvedValueOnce({ uid: 'other-uid' })
    expect((await publish('draft-1', { recipeImage: '' })).status).toBe(201)
    expect(await recipes()).toHaveLength(5)
  })

  it('makes a new recipe once the first one is deleted', async () => {
    await publish('draft-1')
    await getDB().collection('recipes').deleteMany({})
    expect((await publish('draft-1')).status).toBe(201)
  })

  it.each([null, '', 'a b', 'x'.repeat(65), { $ne: 1 }, ['a']])('refuses %p', async submitId => {
    expect((await publish(submitId)).status).toBe(400)
    expect(await recipes()).toHaveLength(0)
  })
})

describe('PUT /editRecipe — takedown preservation & image re-scan', () => {
  // The image verdict is clean here, so only the text verdict can hold it.
  it('medium edit of an active recipe → pending_review + automod report', async () => {
    await seedRecipe({ ...RECIPE_BODY, _id: 'e-active', userId: TEST_UID })
    moderateText.mockResolvedValue(MEDIUM)
    const res = await request(app).put('/api/editRecipe?recipeId=e-active').set(AUTH).send(RECIPE_BODY)
    expect(res.status).toBe(200)
    const db = getDB()
    expect((await db.collection('recipes').findOne(recipeIdQuery('e-active'))).status).toBe('pending_review')
    expect(await db.collection('reports').countDocuments({ recipeId: 'e-active', source: 'automod' })).toBe(1)
  })

  it('medium edit of an admin-hidden recipe keeps it hidden and files no automod report', async () => {
    await seedRecipe({ ...RECIPE_BODY, _id: 'e-hidden', userId: TEST_UID, status: 'hidden' })
    moderateText.mockResolvedValue(MEDIUM)
    const res = await request(app).put('/api/editRecipe?recipeId=e-hidden').set(AUTH).send(RECIPE_BODY)
    expect(res.status).toBe(200)
    const db = getDB()
    expect((await db.collection('recipes').findOne(recipeIdQuery('e-hidden'))).status).toBe('hidden')
    expect(await db.collection('reports').countDocuments({ recipeId: 'e-hidden' })).toBe(0)
  })

  it('does not scan the image when the URL is unchanged', async () => {
    await seedRecipe({ ...RECIPE_BODY, _id: 'e-img', userId: TEST_UID })
    const res = await request(app).put('/api/editRecipe?recipeId=e-img').set(AUTH).send(RECIPE_BODY)
    expect(res.status).toBe(200)
    expect(moderateImage).toHaveBeenCalledWith(null, 'recipe.image')
  })

  it('scans (and can block on) a changed image URL', async () => {
    await seedRecipe({ ...RECIPE_BODY, _id: 'e-img2', userId: TEST_UID })
    moderateImage.mockResolvedValue(IMG_HIGH)
    const changed = { ...RECIPE_BODY, recipeImage: 'https://firebasestorage.googleapis.com/v0/b/test-bucket/o/recipeImages%2Ftest-uid%2FNEW.jpg?alt=media&token=z' }
    const res = await request(app).put('/api/editRecipe?recipeId=e-img2').set(AUTH).send(changed)
    expect(res.status).toBe(422)
    expect(moderateImage).toHaveBeenCalledWith(changed.recipeImage, 'recipe.image')
  })
})

describe('pending_review visibility split', () => {
  beforeEach(async () => {
    await seedRecipe({ ...RECIPE_BODY, _id: 'r-public', userId: TEST_UID, title: 'Public Pasta' })
    await seedRecipe({ ...RECIPE_BODY, _id: 'r-pending', userId: TEST_UID, title: 'Held Pasta', status: 'pending_review' })
  })

  it('public GET /recipes and anonymous GET /getRecipe exclude pending_review', async () => {
    const list = await request(app).get('/api/recipes')
    const ids = list.body.recipeList.map((r) => r._id)
    expect(ids).toContain('r-public')
    expect(ids).not.toContain('r-pending')

    const single = await request(app).get('/api/getRecipe?id=r-pending')
    expect(single.status).toBe(404)
  })

  it('owner GET /getCreatedRecipes and GET /getRecipe include their own pending_review', async () => {
    const list = await request(app).get('/api/getCreatedRecipes').set(AUTH)
    const ids = list.body.recipes.map((r) => r._id)
    expect(ids).toContain('r-public')
    expect(ids).toContain('r-pending')

    const single = await request(app).get('/api/getRecipe?id=r-pending').set(AUTH)
    expect(single.status).toBe(200)
    expect(single.body._id).toBe('r-pending')
  })
})

describe('reviews, profile & photo blocking', () => {
  beforeEach(async () => {
    await seedUser(TEST_UID, 'chef_test')
    await seedRecipe({ ...RECIPE_BODY, _id: 'r-1', userId: 'someone-else' })
  })

  it('medium review → 422 (no owner-only state)', async () => {
    moderateText.mockResolvedValue(MEDIUM)
    const res = await request(app).post('/api/newReview').set(AUTH).send({ recipeId: 'r-1', reviewText: 'borderline' })
    expect(res.status).toBe(422)
    expect(res.body.code).toBe('CONTENT_BLOCKED')
    expect(await getDB().collection('ratings').countDocuments({})).toBe(0)
  })

  it('medium review edit → 422 and the stored review text is unchanged', async () => {
    await getDB().collection('ratings').insertOne({
      userId: TEST_UID,
      username: 'chef_test',
      recipeId: 'r-1',
      rating: 4,
      reviewText: 'original text',
      reviewCreatedAt: '1000',
      reviewLastUpdated: '1000',
    })
    moderateText.mockResolvedValue(MEDIUM)
    const res = await request(app).post('/api/editReview').set(AUTH).send({ recipeId: 'r-1', text: 'borderline edit' })
    expect(res.status).toBe(422)
    expect(res.body.code).toBe('CONTENT_BLOCKED')
    const stored = await getDB().collection('ratings').findOne({ userId: TEST_UID, recipeId: 'r-1' })
    expect(stored.reviewText).toBe('original text')
  })

  it('medium-confidence bio → 422 and writes nothing', async () => {
    moderateText.mockResolvedValue(MEDIUM)
    const res = await request(app).post('/api/updateProfile').set(AUTH).send({ bio: 'borderline bio', location: 'NY' })
    expect(res.status).toBe(422)
    expect(await getDB().collection('userProfiles').countDocuments({})).toBe(0)
  })

  it('POST /updatePhoto high|medium|fail-closed photo → 422 and NOT applied', async () => {
    const PHOTO = 'https://firebasestorage.googleapis.com/v0/b/test-bucket/o/profilePhotos%2Ftest-uid?alt=media&token=p'
    for (const verdict of [IMG_HIGH, IMG_MEDIUM, IMG_UNSCANNED]) {
      admin.__updateUser.mockClear()
      moderateImage.mockResolvedValue(verdict)
      const res = await request(app).post('/api/updatePhoto').set(AUTH).send({ photoURL: PHOTO })
      expect(res.status).toBe(422)
      expect(res.body.code).toBe('CONTENT_BLOCKED')
      expect(admin.__updateUser).not.toHaveBeenCalled()
    }
  })
})

describe('PATCH /api/admin/recipes/:id/approve — clear an automated hold', () => {
  const seedHeld = async (id = 'held') => {
    await seedRecipe({ ...RECIPE_BODY, _id: id, userId: 'owner', status: 'pending_review' })
    await getDB().collection('reports').insertOne({
      targetType: 'recipe',
      recipeId: id,
      reporterUid: SYSTEM_ACTOR.uid,
      reason: 'inappropriate',
      status: 'open',
      source: 'automod',
      classifier: { severity: 'medium', category: 'harassment', reason: 'openai:harassment:0.60', source: 'openai' },
      createdAt: new Date(),
    })
  }

  it('requires admin', async () => {
    await seedHeld()
    const res = await request(app).patch('/api/admin/recipes/held/approve').set(AUTH)
    expect(res.status).toBe(403)
  })

  it('publishes the held recipe, dismisses its open automod report, and audits the approval', async () => {
    admin.__setClaims({ admin: true })
    await seedHeld()

    const res = await request(app).patch('/api/admin/recipes/held/approve').set(AUTH)
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('active')

    const db = getDB()
    const recipe = await db.collection('recipes').findOne(recipeIdQuery('held'))
    expect(recipe.status).toBe('active')
    expect(recipe.moderatedBy).toBe(TEST_UID)

    const report = await db.collection('reports').findOne({ recipeId: 'held', source: 'automod' })
    expect(report.status).toBe('dismissed')
    expect(report.resolvedBy).toBe(TEST_UID)

    const audit = await db.collection('auditLog').findOne({ action: 'recipe.approve' })
    expect(audit).toMatchObject({ actorUid: TEST_UID, targetType: 'recipe', targetId: 'held' })
  })

  it('is 409 and a no-op when the recipe is not pending_review (never clobbers active/hidden)', async () => {
    admin.__setClaims({ admin: true })
    await seedRecipe({ ...RECIPE_BODY, _id: 'live', userId: 'owner' })

    const res = await request(app).patch('/api/admin/recipes/live/approve').set(AUTH)
    expect(res.status).toBe(409)
    const recipe = await getDB().collection('recipes').findOne(recipeIdQuery('live'))
    expect(recipe.status).toBeUndefined()
    expect(await getDB().collection('auditLog').countDocuments({ action: 'recipe.approve' })).toBe(0)
  })
})

describe('report-close strand guard — closing an automod hold restores the recipe', () => {
  const seedHeld = async (id, status = 'pending_review') => {
    await seedRecipe({ ...RECIPE_BODY, _id: id, userId: 'owner', status })
    const { insertedId } = await getDB().collection('reports').insertOne({
      targetType: 'recipe',
      recipeId: id,
      reporterUid: SYSTEM_ACTOR.uid,
      reason: 'inappropriate',
      status: 'open',
      source: 'automod',
      classifier: { severity: 'medium', category: 'harassment', reason: 'openai:harassment:0.60', source: 'openai' },
      createdAt: new Date(),
    })
    return insertedId
  }

  beforeEach(() => admin.__setClaims({ admin: true }))

  it('PATCH /reports/:id dismiss of an automod hold restores the recipe to active', async () => {
    const reportId = await seedHeld('held-1')
    const res = await request(app)
      .patch(`/api/reports/${reportId}`)
      .set(AUTH)
      .send({ status: 'dismissed' })
    expect(res.status).toBe(200)
    const db = getDB()
    expect((await db.collection('recipes').findOne(recipeIdQuery('held-1'))).status).toBe('active')
    expect(await db.collection('auditLog').countDocuments({ action: 'recipe.approve', targetId: 'held-1' })).toBe(1)
  })

  it('does NOT restore a recipe an admin separately took down (hidden) — only genuine pending_review strays', async () => {
    const reportId = await seedHeld('hidden-1', 'hidden')
    const res = await request(app)
      .patch(`/api/reports/${reportId}`)
      .set(AUTH)
      .send({ status: 'dismissed' })
    expect(res.status).toBe(200)
    const db = getDB()
    expect((await db.collection('recipes').findOne(recipeIdQuery('hidden-1'))).status).toBe('hidden')
    expect(await db.collection('auditLog').countDocuments({ action: 'recipe.approve' })).toBe(0)
  })

  it('PATCH /reports/bulk restores every held recipe whose automod report it closes', async () => {
    const id1 = await seedHeld('bulk-1')
    const id2 = await seedHeld('bulk-2')
    const res = await request(app)
      .patch('/api/reports/bulk')
      .set(AUTH)
      .send({ ids: [String(id1), String(id2)], status: 'dismissed' })
    expect(res.status).toBe(200)
    const db = getDB()
    expect((await db.collection('recipes').findOne(recipeIdQuery('bulk-1'))).status).toBe('active')
    expect((await db.collection('recipes').findOne(recipeIdQuery('bulk-2'))).status).toBe('active')
  })
})
