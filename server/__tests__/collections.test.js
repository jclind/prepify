const request = require('supertest')
const app = require('../app')
const { getDB } = require('../db')
const { seedRecipes, seedUserRecipeData } = require('./helpers/seed')

const TEST_UID = 'test-uid'
const AUTH_HEADER = { Authorization: 'Bearer fake-test-token' }

afterEach(async () => {
  const db = getDB()
  await Promise.all([
    db.collection('userRecipeData').deleteMany({}),
    db.collection('recipes').deleteMany({}),
  ])
})

const getUserData = () =>
  getDB().collection('userRecipeData').findOne({ _id: TEST_UID })

// ─── POST /collections ────────────────────────────────────────────────────────

describe('POST /collections', () => {
  it('creates a collection, trims name, and returns it with a zero count', async () => {
    const res = await request(app)
      .post('/api/collections')
      .set(AUTH_HEADER)
      .send({ name: '  Weeknight  ' })

    expect(res.status).toBe(201)
    expect(res.body.name).toBe('Weeknight')
    expect(res.body.count).toBe(0)
    expect(res.body.coverRecipeId).toBeNull()
    expect(typeof res.body.id).toBe('string')

    const data = await getUserData()
    expect(data.collections).toHaveLength(1)
    expect(data.collections[0].name).toBe('Weeknight')
  })

  it('is atomic: 8 concurrent creates of one name yield exactly one collection', async () => {
    await seedUserRecipeData(TEST_UID, { collections: [] })
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        request(app).post('/api/collections').set(AUTH_HEADER).send({ name: 'Brunch' })
      )
    )
    expect(results.filter((r) => r.status === 201)).toHaveLength(1)
    expect(results.filter((r) => r.status === 409)).toHaveLength(7)
    const data = await getUserData()
    expect(data.collections.filter((c) => c.name === 'Brunch')).toHaveLength(1)
  })

  it('guarded push also blocks a case-variant duplicate atomically', async () => {
    await seedUserRecipeData(TEST_UID, { collections: [] })
    const results = await Promise.all([
      request(app).post('/api/collections').set(AUTH_HEADER).send({ name: 'Lunch' }),
      request(app).post('/api/collections').set(AUTH_HEADER).send({ name: 'LUNCH' }),
    ])
    expect(results.filter((r) => r.status === 201)).toHaveLength(1)
    const data = await getUserData()
    expect(data.collections).toHaveLength(1)
  })

  it('holds the 50-collection cap under concurrent POSTs (TOCTOU regression): 5 concurrent creates at 49 existing land exactly 1, reject 4 with 409', async () => {
    const mine = Array.from({ length: 49 }, (_, i) => ({
      id: `c${i}`,
      name: `Collection ${i}`,
      createdAt: '1',
    }))
    await seedUserRecipeData(TEST_UID, { collections: mine })

    const responses = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        request(app)
          .post('/api/collections')
          .set(AUTH_HEADER)
          .send({ name: `Concurrent ${i}` })
      )
    )

    const succeeded = responses.filter((res) => res.status === 201)
    const rejected = responses.filter((res) => res.status === 409)
    expect(succeeded).toHaveLength(1)
    expect(rejected).toHaveLength(4)
    rejected.forEach((res) =>
      expect(res.body.error).toMatch(/at most 50 collections/)
    )

    const data = await getUserData()
    expect(data.collections).toHaveLength(50)
  })
})

// ─── GET /collections ─────────────────────────────────────────────────────────

describe('GET /collections', () => {
  it('returns each collection with a live count and most-recent cover', async () => {
    await seedRecipes([
      { _id: 'r1', title: 'One', recipeImage: 'http://img/r1.jpg' },
      { _id: 'r2', title: 'Two', recipeImage: 'http://img/r2.jpg' },
    ])
    await seedUserRecipeData(TEST_UID, {
      collections: [{ id: 'c1', name: 'Weeknight', createdAt: '1' }],
      savedRecipes: [
        { recipeId: 'r1', dateSaved: '100', collectionIds: ['c1'] },
        { recipeId: 'r2', dateSaved: '300', collectionIds: ['c1'] },
        { recipeId: 'r3', dateSaved: '200', collectionIds: [] },
      ],
    })
    const res = await request(app).get('/api/collections').set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body).toHaveLength(1)
    expect(res.body[0].count).toBe(2)
    expect(res.body[0].coverRecipeId).toBe('r2')
    expect(res.body[0].coverImage).toBe('http://img/r2.jpg')
  })

  it('returns a null cover when the only member is hidden', async () => {
    await seedRecipes([
      { _id: 'r1', title: 'One', recipeImage: 'http://img/r1.jpg', status: 'hidden' },
    ])
    await seedUserRecipeData(TEST_UID, {
      collections: [{ id: 'c1', name: 'Weeknight', createdAt: '1' }],
      savedRecipes: [{ recipeId: 'r1', dateSaved: '100', collectionIds: ['c1'] }],
    })
    const res = await request(app).get('/api/collections').set(AUTH_HEADER)
    expect(res.body[0].coverRecipeId).toBeNull()
    expect(res.body[0].coverImage).toBeNull()
  })

  it('falls back to the newest visible member when the newest is hidden', async () => {
    await seedRecipes([
      { _id: 'r1', title: 'Old', recipeImage: 'http://img/r1.jpg' },
      { _id: 'r2', title: 'New Hidden', recipeImage: 'http://img/r2.jpg', status: 'hidden' },
    ])
    await seedUserRecipeData(TEST_UID, {
      collections: [{ id: 'c1', name: 'Weeknight', createdAt: '1' }],
      savedRecipes: [
        { recipeId: 'r1', dateSaved: '100', collectionIds: ['c1'] },
        { recipeId: 'r2', dateSaved: '300', collectionIds: ['c1'] },
      ],
    })
    const res = await request(app).get('/api/collections').set(AUTH_HEADER)
    expect(res.body[0].count).toBe(1)
    expect(res.body[0].coverRecipeId).toBe('r1')
    expect(res.body[0].coverImage).toBe('http://img/r1.jpg')
  })
})

// ─── PATCH /collections/:id ───────────────────────────────────────────────────

describe('PATCH /collections/:id', () => {
  it('renames a collection', async () => {
    await seedUserRecipeData(TEST_UID, {
      collections: [{ id: 'c1', name: 'Old', createdAt: '1' }],
    })
    const res = await request(app)
      .patch('/api/collections/c1')
      .set(AUTH_HEADER)
      .send({ name: 'New' })
    expect(res.status).toBe(200)
    const data = await getUserData()
    expect(data.collections[0].name).toBe('New')
  })

  it('is atomic: concurrent renames toward one name keep it unique', async () => {
    await seedUserRecipeData(TEST_UID, {
      collections: [
        { id: 'c1', name: 'A', createdAt: '1' },
        { id: 'c2', name: 'B', createdAt: '2' },
      ],
    })
    const [r1, r2] = await Promise.all([
      request(app).patch('/api/collections/c1').set(AUTH_HEADER).send({ name: 'Same' }),
      request(app).patch('/api/collections/c2').set(AUTH_HEADER).send({ name: 'Same' }),
    ])
    expect([r1.status, r2.status].sort()).toEqual([200, 409])

    const data = await getUserData()
    const named = data.collections.filter((c) => c.name.toLowerCase() === 'same')
    expect(named).toHaveLength(1)
  })
})

// ─── DELETE /collections/:id ──────────────────────────────────────────────────

describe('DELETE /collections/:id', () => {
  it('deletes the collection and strips its tag, leaving recipes saved', async () => {
    await seedUserRecipeData(TEST_UID, {
      collections: [{ id: 'c1', name: 'Weeknight', createdAt: '1' }],
      savedRecipes: [
        { recipeId: 'r1', dateSaved: '100', collectionIds: ['c1'] },
        { recipeId: 'r2', dateSaved: '200', collectionIds: ['c1'] },
      ],
    })
    const res = await request(app).delete('/api/collections/c1').set(AUTH_HEADER)
    expect(res.status).toBe(200)

    const data = await getUserData()
    expect(data.collections).toHaveLength(0)
    expect(data.savedRecipes).toHaveLength(2)
    expect(data.savedRecipes.every((e) => e.collectionIds.length === 0)).toBe(true)
  })

  it('deletes when the doc has no savedRecipes field (first-write-was-a-collection)', async () => {
    await seedUserRecipeData(TEST_UID, {
      collections: [{ id: 'c1', name: 'Weeknight', createdAt: '1' }],
    })
    const res = await request(app).delete('/api/collections/c1').set(AUTH_HEADER)
    expect(res.status).toBe(200)

    const data = await getUserData()
    expect(data.collections).toHaveLength(0)
  })
})

// ─── PATCH /recipes/:recipeId/collections (membership) ────────────────────────

describe('PATCH /recipes/:recipeId/collections', () => {
  it('sets membership on an already-saved recipe and drops unknown collection ids', async () => {
    await seedUserRecipeData(TEST_UID, {
      collections: [
        { id: 'c1', name: 'A', createdAt: '1' },
        { id: 'c2', name: 'B', createdAt: '2' },
      ],
      savedRecipes: [{ recipeId: 'r1', dateSaved: '100', collectionIds: [] }],
    })
    const res = await request(app)
      .patch('/api/recipes/r1/collections')
      .set(AUTH_HEADER)
      .send({ collectionIds: ['c1', 'c2', 'ghost'] })
    expect(res.status).toBe(200)
    expect(res.body.collectionIds.sort()).toEqual(['c1', 'c2'])
    const data = await getUserData()
    expect(data.savedRecipes[0].collectionIds.sort()).toEqual(['c1', 'c2'])
  })

  it('auto-saves a not-yet-saved recipe and bumps numTimesSaved', async () => {
    await seedRecipes([{ _id: 'r9', title: 'New', numTimesSaved: 0 }])
    await seedUserRecipeData(TEST_UID, {
      collections: [{ id: 'c1', name: 'A', createdAt: '1' }],
      savedRecipes: [],
    })
    const res = await request(app)
      .patch('/api/recipes/r9/collections')
      .set(AUTH_HEADER)
      .send({ collectionIds: ['c1'] })
    expect(res.status).toBe(200)

    const data = await getUserData()
    expect(data.savedRecipes).toHaveLength(1)
    expect(data.savedRecipes[0].recipeId).toBe('r9')
    const recipe = await getDB().collection('recipes').findOne({ _id: 'r9' })
    expect(recipe.numTimesSaved).toBe(1)
  })

  it('is atomic: 6 concurrent auto-saves of one recipe save it once, count once', async () => {
    await seedRecipes([{ _id: 'r9', title: 'New', numTimesSaved: 0 }])
    await seedUserRecipeData(TEST_UID, {
      collections: [{ id: 'c1', name: 'A', createdAt: '1' }],
      savedRecipes: [],
    })

    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        request(app)
          .patch('/api/recipes/r9/collections')
          .set(AUTH_HEADER)
          .send({ collectionIds: ['c1'] })
      )
    )
    expect(results.every((r) => r.status === 200)).toBe(true)

    const data = await getUserData()
    expect(data.savedRecipes.filter((e) => e.recipeId === 'r9')).toHaveLength(1)
    const recipe = await getDB().collection('recipes').findOne({ _id: 'r9' })
    expect(recipe.numTimesSaved).toBe(1)
  })

  const withRaceAfterRead = async (race, fn) => {
    const db = getDB()
    const realCollection = db.collection.bind(db)
    let raced = false
    const spy = jest.spyOn(db, 'collection').mockImplementation((name) => {
      const coll = realCollection(name)
      if (name === 'userRecipeData' && !raced) {
        const realFindOne = coll.findOne.bind(coll)
        jest.spyOn(coll, 'findOne').mockImplementation(async (...args) => {
          const doc = await realFindOne(...args)
          if (!raced) {
            raced = true
            await race(realCollection('userRecipeData'))
          }
          return doc
        })
      }
      return coll
    })
    try {
      return await fn()
    } finally {
      spy.mockRestore()
    }
  }

  it('files the recipe when a concurrent save wins the race (CR-20)', async () => {
    await seedRecipes([{ _id: 'r9', title: 'New', numTimesSaved: 1 }])
    await seedUserRecipeData(TEST_UID, {
      collections: [{ id: 'c1', name: 'A', createdAt: '1' }],
      savedRecipes: [],
    })
    const res = await withRaceAfterRead(
      (coll) =>
        coll.updateOne(
          { _id: TEST_UID },
          { $push: { savedRecipes: { recipeId: 'r9', dateSaved: '200', collectionIds: [] } } }
        ),
      () =>
        request(app)
          .patch('/api/recipes/r9/collections')
          .set(AUTH_HEADER)
          .send({ collectionIds: ['c1'] })
    )
    expect(res.status).toBe(200)
    const data = await getUserData()
    expect(data.savedRecipes).toHaveLength(1)
    expect(data.savedRecipes[0].collectionIds).toEqual(['c1'])
    const recipe = await getDB().collection('recipes').findOne({ _id: 'r9' })
    expect(recipe.numTimesSaved).toBe(1)
  })

  it('saves and files the recipe when a concurrent unsave wins the race (CR-20)', async () => {
    await seedRecipes([{ _id: 'r1', title: 'Old', numTimesSaved: 0 }])
    await seedUserRecipeData(TEST_UID, {
      collections: [{ id: 'c1', name: 'A', createdAt: '1' }],
      savedRecipes: [{ recipeId: 'r1', dateSaved: '100', collectionIds: [] }],
    })
    const res = await withRaceAfterRead(
      (coll) => coll.updateOne({ _id: TEST_UID }, { $pull: { savedRecipes: { recipeId: 'r1' } } }),
      () =>
        request(app)
          .patch('/api/recipes/r1/collections')
          .set(AUTH_HEADER)
          .send({ collectionIds: ['c1'] })
    )
    expect(res.status).toBe(200)
    const data = await getUserData()
    expect(data.savedRecipes).toHaveLength(1)
    expect(data.savedRecipes[0].recipeId).toBe('r1')
    expect(data.savedRecipes[0].collectionIds).toEqual(['c1'])
    const recipe = await getDB().collection('recipes').findOne({ _id: 'r1' })
    expect(recipe.numTimesSaved).toBe(1)
  })

  it('returns 409 SAVE_CONFLICT when the recipe never settles as saved (CR-20)', async () => {
    await seedUserRecipeData(TEST_UID, {
      collections: [{ id: 'c1', name: 'A', createdAt: '1' }],
      savedRecipes: [{ recipeId: 'r1', dateSaved: '100', collectionIds: [] }],
    })
    const db = getDB()
    const realCollection = db.collection.bind(db)
    const spy = jest.spyOn(db, 'collection').mockImplementation((name) => {
      const coll = realCollection(name)
      if (name === 'userRecipeData') {
        const realUpdateOne = coll.updateOne.bind(coll)
        jest.spyOn(coll, 'updateOne').mockImplementation((filter, update, opts) =>
          update.$set ? Promise.resolve({ matchedCount: 0 }) : realUpdateOne(filter, update, opts)
        )
      }
      return coll
    })
    let res
    try {
      res = await request(app)
        .patch('/api/recipes/r1/collections')
        .set(AUTH_HEADER)
        .send({ collectionIds: ['c1'] })
    } finally {
      spy.mockRestore()
    }
    expect(res.status).toBe(409)
    expect(res.body.code).toBe('SAVE_CONFLICT')
  })
})

// ─── GET /getSavedRecipes — collection filter, ordering & hidden filtering ────

describe('GET /getSavedRecipes', () => {
  beforeEach(async () => {
    await seedRecipes([
      { _id: 'r1', title: 'Banana Bread', totalTime: 60, rating: { rateValue: 3, rateCount: 2 } },
      { _id: 'r2', title: 'Apple Pie', totalTime: 30, rating: { rateValue: 5, rateCount: 1 } },
      { _id: 'r3', title: 'Cherry Tart', totalTime: 45, rating: { rateValue: 5, rateCount: 9 } },
    ])
    await seedUserRecipeData(TEST_UID, {
      collections: [{ id: 'c1', name: 'Weeknight', createdAt: '1' }],
      savedRecipes: [
        { recipeId: 'r1', dateSaved: '100', collectionIds: ['c1'] },
        { recipeId: 'r2', dateSaved: '300', collectionIds: [] },
        { recipeId: 'r3', dateSaved: '200', collectionIds: ['c1'] },
      ],
    })
  })

  it('filters to a single collection and orders by save time (newAdd = most recent first)', async () => {
    const res = await request(app)
      .get('/api/getSavedRecipes?collectionId=c1&order=newAdd')
      .set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body.totalCount).toBe(2)
    expect(res.body.recipes.map((r) => r._id)).toEqual(['r3', 'r1'])
  })

  it('sorts by rating, highest average first with count as tiebreak', async () => {
    const res = await request(app)
      .get('/api/getSavedRecipes?order=rating')
      .set(AUTH_HEADER)
    expect(res.body.recipes.map((r) => r._id)).toEqual(['r3', 'r2', 'r1'])
  })

  it('drops a soft-hidden recipe from a field-sorted page and count', async () => {
    await getDB()
      .collection('recipes')
      .updateOne({ _id: 'r2' }, { $set: { status: 'hidden' } })
    const res = await request(app)
      .get('/api/getSavedRecipes?order=alpha')
      .set(AUTH_HEADER)
    expect(res.body.totalCount).toBe(2)
    expect(res.body.recipes.map((r) => r._id)).toEqual(['r1', 'r3'])
  })
})
