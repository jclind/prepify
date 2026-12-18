const request = require('supertest')
const app = require('../app')
const { getDB } = require('../db')
const {
  seedRecipes,
  seedUserRecipeData,
  seedUser,
  seedRating,
} = require('./helpers/seed')

const TEST_UID = 'test-uid'
const AUTH_HEADER = { Authorization: 'Bearer fake-test-token' }

afterEach(async () => {
  const db = getDB()
  await Promise.all([
    db.collection('userRecipeData').deleteMany({}),
    db.collection('recipes').deleteMany({}),
    db.collection('recipeDrafts').deleteMany({}),
    db.collection('ratings').deleteMany({}),
    db.collection('usernames').deleteMany({}),
  ])
})

// ─── GET /getSavedRecipes ─────────────────────────────────────────────────────

describe('GET /getSavedRecipes', () => {
  it('rejects request with no auth token (401)', async () => {
    const res = await request(app).get('/api/getSavedRecipes')
    expect(res.status).toBe(401)
  })

  it('returns saved recipes and excludes soft-hidden recipes from list and totalCount', async () => {
    await seedRecipes([
      { _id: 'r1', title: 'Visible One' },
      { _id: 'r2', title: 'Hidden', status: 'hidden' },
      { _id: 'r3', title: 'Visible Two' },
    ])
    await seedUserRecipeData(TEST_UID, {
      savedRecipes: [
        { recipeId: 'r1', dateSaved: '1000' },
        { recipeId: 'r2', dateSaved: '2000' },
        { recipeId: 'r3', dateSaved: '3000' },
      ],
    })

    const res = await request(app).get('/api/getSavedRecipes').set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body.totalCount).toBe(2)
    expect(res.body.recipes.map((r) => r._id).sort()).toEqual(['r1', 'r3'])
  })

  it('paginates and respects order=new and order=old', async () => {
    await seedRecipes([
      { _id: 'r1', title: 'Old Recipe' },
      { _id: 'r2', title: 'Mid Recipe' },
      { _id: 'r3', title: 'New Recipe' },
    ])
    await seedUserRecipeData(TEST_UID, {
      savedRecipes: [
        { recipeId: 'r1', dateSaved: '1000' },
        { recipeId: 'r2', dateSaved: '5000' },
        { recipeId: 'r3', dateSaved: '9000' },
      ],
    })

    const newest = await request(app)
      .get('/api/getSavedRecipes?order=new&page=0&recipesPerPage=2')
      .set(AUTH_HEADER)
    expect(newest.status).toBe(200)
    expect(newest.body.totalCount).toBe(3)
    expect(newest.body.recipes.map((r) => r._id)).toEqual(['r3', 'r2'])

    const oldest = await request(app)
      .get('/api/getSavedRecipes?order=old&page=0&recipesPerPage=1')
      .set(AUTH_HEADER)
    expect(oldest.status).toBe(200)
    expect(oldest.body.recipes.map((r) => r._id)).toEqual(['r1'])
  })

  it('filters by q (preserving save-time order) and combines with collectionId', async () => {
    await seedRecipes([
      { _id: 'r1', title: 'Old Soup' },
      { _id: 'r2', title: 'Chicken Tacos' },
      { _id: 'r3', title: 'New Soup' },
    ])
    await seedUserRecipeData(TEST_UID, {
      collections: [{ id: 'col1', name: 'Dinners', createdAt: '1' }],
      savedRecipes: [
        { recipeId: 'r1', dateSaved: '1000', collectionIds: ['col1'] },
        { recipeId: 'r2', dateSaved: '2000', collectionIds: ['col1'] },
        { recipeId: 'r3', dateSaved: '9000', collectionIds: [] },
      ],
    })

    const search = await request(app).get('/api/getSavedRecipes?q=SOUP').set(AUTH_HEADER)
    expect(search.status).toBe(200)
    expect(search.body.totalCount).toBe(2)
    expect(search.body.recipes.map((r) => r._id)).toEqual(['r3', 'r1'])

    const combined = await request(app)
      .get('/api/getSavedRecipes?q=soup&collectionId=col1')
      .set(AUTH_HEADER)
    expect(combined.status).toBe(200)
    expect(combined.body.totalCount).toBe(1)
    expect(combined.body.recipes.map((r) => r._id)).toEqual(['r1'])
  })
})

// ─── GET /getCreatedRecipes ───────────────────────────────────────────────────

describe('GET /getCreatedRecipes', () => {
  it('rejects request with no auth token (401)', async () => {
    const res = await request(app).get('/api/getCreatedRecipes')
    expect(res.status).toBe(401)
  })

  it('returns only own recipes with pagination and order=new / order=old', async () => {
    await seedRecipes([
      { _id: 'r1', title: 'Mine Old', userId: TEST_UID, createdAt: '1000' },
      { _id: 'r2', title: 'Theirs', userId: 'other-uid', createdAt: '2000' },
      { _id: 'r3', title: 'Mine Mid', userId: TEST_UID, createdAt: '3000' },
      { _id: 'r4', title: 'Mine New', userId: TEST_UID, createdAt: '9000' },
    ])

    const newest = await request(app)
      .get('/api/getCreatedRecipes?order=new&page=0&recipesPerPage=2')
      .set(AUTH_HEADER)
    expect(newest.status).toBe(200)
    expect(newest.body.totalCount).toBe(3)
    expect(newest.body.recipes.map((r) => r._id)).toEqual(['r4', 'r3'])

    const oldest = await request(app)
      .get('/api/getCreatedRecipes?order=old&page=0&recipesPerPage=1')
      .set(AUTH_HEADER)
    expect(oldest.status).toBe(200)
    expect(oldest.body.recipes.map((r) => r._id)).toEqual(['r1'])
  })

  it('projects to the card shape — omits internal moderation stamps and heavy body', async () => {
    await seedRecipes([
      {
        _id: 'r1',
        title: 'Mine',
        userId: TEST_UID,
        createdAt: '1000',
        recipeImage: 'img.jpg',
        servingPrice: 3,
        totalTime: 20,
        views: 5,
        numTimesSaved: 2,
        numTimesMade: 1,
        rating: { rateValue: 4, rateCount: 3 },
        ingredients: [{ name: 'flour' }],
        instructions: ['mix'],
        nutritionData: { calories: 100 },
        moderatedBy: 'admin-uid',
        moderatedAt: '2000',
        featuredBy: 'admin-uid',
        featuredAt: '3000',
        publishUpdatedBy: 'admin-uid',
        publishUpdatedAt: '4000',
      },
    ])

    const res = await request(app).get('/api/getCreatedRecipes').set(AUTH_HEADER)
    expect(res.status).toBe(200)
    const recipe = res.body.recipes[0]
    for (const key of [
      'moderatedBy',
      'moderatedAt',
      'featuredBy',
      'featuredAt',
      'publishUpdatedBy',
      'publishUpdatedAt',
      'ingredients',
      'instructions',
      'nutritionData',
    ]) {
      expect(recipe).not.toHaveProperty(key)
    }
    expect(recipe).toMatchObject({
      _id: 'r1',
      title: 'Mine',
      recipeImage: 'img.jpg',
      servingPrice: 3,
      createdAt: '1000',
      totalTime: 20,
      views: 5,
      numTimesSaved: 2,
      numTimesMade: 1,
      rating: { rateValue: 4, rateCount: 3 },
    })
  })
})

// ─── GET /getAccountCounts ────────────────────────────────────────────────────

describe('GET /getAccountCounts', () => {
  it('rejects request with no auth token (401)', async () => {
    const res = await request(app).get('/api/getAccountCounts')
    expect(res.status).toBe(401)
  })

  it("counts saved, created, drafts, and ratings while excluding other users' data", async () => {
    await seedUser(TEST_UID, 'testuser')
    await seedUser('other-uid', 'otheruser')
    await seedUserRecipeData(TEST_UID, {
      savedRecipes: [
        { recipeId: 'r1', dateSaved: '1' },
        { recipeId: 'r2', dateSaved: '2' },
        { recipeId: 'r3', dateSaved: '3' },
      ],
    })
    await seedRecipes([
      { _id: 'c1', userId: TEST_UID },
      { _id: 'c2', userId: TEST_UID },
      { _id: 'r1', userId: 'other-uid' },
      { _id: 'r2', userId: 'other-uid' },
      { _id: 'r3', userId: 'other-uid' },
    ])
    await getDB()
      .collection('recipeDrafts')
      .insertMany([
        { _id: 'd1', userId: TEST_UID },
        { _id: 'd2', userId: TEST_UID },
        { _id: 'd3', userId: TEST_UID },
        { _id: 'd4', userId: TEST_UID },
        { _id: 'theirdraft', userId: 'other-uid' },
      ])
    await seedRating({ userId: TEST_UID, username: 'testuser', recipeId: 'c1', rating: 5 })
    await seedRating({ userId: TEST_UID, username: 'testuser', recipeId: 'c2', rating: 4 })
    await seedRating({ userId: 'other-uid', username: 'otheruser', recipeId: 'c1', rating: 3 })

    const res = await request(app).get('/api/getAccountCounts').set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ saved: 3, ratings: 2, recipes: 2, drafts: 4 })
  })

  it('excludes soft-hidden saved recipes from the saved badge (matches the Saved tab)', async () => {
    await seedUser(TEST_UID, 'testuser')
    await seedRecipes([
      { _id: 'vis', userId: 'other' },
      { _id: 'hid', userId: 'other', status: 'hidden' },
    ])
    await seedUserRecipeData(TEST_UID, {
      savedRecipes: [
        { recipeId: 'vis', dateSaved: '1' },
        { recipeId: 'hid', dateSaved: '2' },
      ],
    })

    const res = await request(app).get('/api/getAccountCounts').set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body.saved).toBe(1)
  })

  it('excludes hidden/unpublished (but keeps pending_review) recipes from the recipes badge', async () => {
    await seedUser(TEST_UID, 'testuser')
    await seedRecipes([
      { _id: 'published', userId: TEST_UID },
      { _id: 'pending', userId: TEST_UID, status: 'pending_review' },
      { _id: 'hidden', userId: TEST_UID, status: 'hidden' },
      { _id: 'unpublished', userId: TEST_UID, status: 'unpublished' },
    ])

    const res = await request(app).get('/api/getAccountCounts').set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body.recipes).toBe(2)
  })

  it('excludes ratings on hidden/unpublished/pending_review recipes from the ratings badge', async () => {
    await seedUser(TEST_UID, 'testuser')
    await seedRecipes([
      { _id: 'vis', userId: 'other' },
      { _id: 'pending', userId: 'other', status: 'pending_review' },
      { _id: 'hid', userId: 'other', status: 'hidden' },
    ])
    await seedRating({ userId: TEST_UID, username: 'testuser', recipeId: 'vis', rating: 5 })
    await seedRating({ userId: TEST_UID, username: 'testuser', recipeId: 'pending', rating: 4 })
    await seedRating({ userId: TEST_UID, username: 'testuser', recipeId: 'hid', rating: 3 })

    const res = await request(app).get('/api/getAccountCounts').set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body.ratings).toBe(1)
  })

  it('excludes moderation-hidden ratings from the ratings badge', async () => {
    await seedUser(TEST_UID, 'testuser')
    await seedRecipes([
      { _id: 'c1', userId: 'other' },
      { _id: 'c2', userId: 'other' },
    ])
    await seedRating({ userId: TEST_UID, username: 'testuser', recipeId: 'c1', rating: 5 })
    await seedRating({
      userId: TEST_UID,
      username: 'testuser',
      recipeId: 'c2',
      rating: 1,
      moderationHidden: true,
    })

    const res = await request(app).get('/api/getAccountCounts').set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body.ratings).toBe(1)
  })
})
