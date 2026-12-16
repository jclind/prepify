const request = require('supertest')
const app = require('../app')
const { getDB } = require('../db')
const {
  seedUser,
  seedRecipes,
  seedUserRecipeData,
  seedRating,
} = require('./helpers/seed')

const PUB_UID = 'pub-uid'

afterEach(async () => {
  const db = getDB()
  await Promise.all([
    db.collection('usernames').deleteMany({}),
    db.collection('userProfiles').deleteMany({}),
    db.collection('userRecipeData').deleteMany({}),
    db.collection('recipes').deleteMany({}),
    db.collection('ratings').deleteMany({}),
  ])
})

const seedProfile = async () => {
  await seedUser(PUB_UID, 'CoolUser')
  await getDB()
    .collection('userProfiles')
    .insertOne({
      _id: PUB_UID,
      bio: 'I cook',
      location: 'PDX',
      publicName: 'Cool Cook',
      publicPhotoURL: 'https://example.com/cool.png',
    })
  await seedRecipes([
    { _id: 'c1', userId: PUB_UID, createdAt: '2000' },
    { _id: 'c2', userId: PUB_UID, createdAt: '1000' },
  ])
  await seedUserRecipeData(PUB_UID, {
    savedRecipes: [{ recipeId: 'c1', dateSaved: '1' }],
  })
  await seedRating({ userId: PUB_UID, username: 'CoolUser', recipeId: 'c1', rating: 5, reviewText: 'Delicious' })
}

describe('GET /getPublicProfile', () => {
  it('returns identity, bio/location, level, achievements, and recipes', async () => {
    await seedProfile()
    const res = await request(app).get('/api/getPublicProfile?username=CoolUser')

    expect(res.status).toBe(200)
    expect(res.body.username).toBe('CoolUser')
    expect(res.body.displayName).toBe('Cool Cook')
    expect(res.body.photoURL).toBe('https://example.com/cool.png')
    expect(res.body.bio).toBe('I cook')
    expect(res.body.location).toBe('PDX')
    // 2*100 + 1*15 + 1*5 = 220 XP → level 2.
    expect(res.body.level).toBe(2)
    expect(res.body.rank).toBe('New Cook')
    const earnedIds = res.body.achievements.map(a => a.id)
    expect(earnedIds).toContain('first_recipe')
    expect(earnedIds).toContain('first_review')
    expect(earnedIds).toContain('first_save')
    expect(earnedIds).not.toContain('prolific')
    expect(res.body.recipes.map(r => r._id)).toEqual(['c1', 'c2'])
    expect(res.body.recipesTotalCount).toBe(2)
  })

  it('excludes held/hidden recipes from list, total count, and gamification', async () => {
    await seedUser(PUB_UID, 'CoolUser')
    await seedRecipes([
      { _id: 'held', userId: PUB_UID, createdAt: '2000', status: 'pending_review' },
      { _id: 'hid', userId: PUB_UID, createdAt: '1000', status: 'hidden' },
    ])

    // When only withheld recipes exist, level & achievements must not leak their existence.
    const emptyRes = await request(app).get('/api/getPublicProfile?username=CoolUser')
    expect(emptyRes.status).toBe(200)
    expect(emptyRes.body.recipes).toEqual([])
    expect(emptyRes.body.recipesTotalCount).toBe(0)
    expect(emptyRes.body.achievements.map(a => a.id)).not.toContain('first_recipe')
    expect(emptyRes.body.level).toBe(1)

    // Adding visible recipes returns only those, with matching totalCount.
    await seedRecipes([
      { _id: 'v1', userId: PUB_UID, createdAt: '4000' },
      { _id: 'v2', userId: PUB_UID, createdAt: '3000' },
    ])
    const mixedRes = await request(app).get('/api/getPublicProfile?username=CoolUser')
    expect(mixedRes.status).toBe(200)
    expect(mixedRes.body.recipes.map(r => r._id)).toEqual(['v1', 'v2'])
    expect(mixedRes.body.recipesTotalCount).toBe(2)
  })

  it('reports cross-recipe saves/made totals over all visible recipes, excluding hidden', async () => {
    await seedUser(PUB_UID, 'CoolUser')
    await seedRecipes([
      { _id: 's1', userId: PUB_UID, createdAt: '3', numTimesSaved: 10, numTimesMade: 4 },
      { _id: 's2', userId: PUB_UID, createdAt: '2', numTimesSaved: 5, numTimesMade: 1 },
      { _id: 'held', userId: PUB_UID, createdAt: '1', status: 'hidden', numTimesSaved: 99, numTimesMade: 99 },
    ])

    const res = await request(app).get('/api/getPublicProfile?username=CoolUser')
    expect(res.status).toBe(200)
    expect(res.body.recipesTotalCount).toBe(2)
    expect(res.body.recipesSavesTotal).toBe(15)
    expect(res.body.recipesMadeTotal).toBe(5)
  })

  it('resolves the username case-insensitively', async () => {
    await seedProfile()
    const res = await request(app).get('/api/getPublicProfile?username=COOLUSER')
    expect(res.status).toBe(200)
    expect(res.body.username).toBe('CoolUser')
  })

  it('returns 404 when the profile is private', async () => {
    await seedUser(PUB_UID, 'CoolUser')
    await getDB()
      .collection('userProfiles')
      .insertOne({ _id: PUB_UID, bio: 'secret', location: 'PDX', isPublic: false })

    const res = await request(app).get('/api/getPublicProfile?username=CoolUser')
    expect(res.status).toBe(404)
  })

  it('strips the location when hideLocation is set', async () => {
    await seedUser(PUB_UID, 'CoolUser')
    await getDB()
      .collection('userProfiles')
      .insertOne({ _id: PUB_UID, bio: 'hi', location: 'PDX', hideLocation: true })

    const res = await request(app).get('/api/getPublicProfile?username=CoolUser')
    expect(res.status).toBe(200)
    expect(res.body.location).toBe('')
    expect(res.body.bio).toBe('hi')
  })
})

describe('GET /getPublicProfileRecipes', () => {
  const seedManyRecipes = async (n) => {
    await seedUser(PUB_UID, 'CoolUser')
    await seedRecipes(
      Array.from({ length: n }, (_, i) => ({
        _id: `r${i}`,
        userId: PUB_UID,
        createdAt: String(n - i).padStart(5, '0'),
      }))
    )
  }

  it('returns 404 when the profile is private', async () => {
    await seedUser(PUB_UID, 'CoolUser')
    await getDB()
      .collection('userProfiles')
      .insertOne({ _id: PUB_UID, isPublic: false })

    const res = await request(app).get('/api/getPublicProfileRecipes?username=CoolUser')
    expect(res.status).toBe(404)
  })

  it('pages newest-first and reports the full total', async () => {
    await seedManyRecipes(15)

    const p0 = await request(app).get(
      '/api/getPublicProfileRecipes?username=CoolUser&page=0&recipesPerPage=12'
    )
    expect(p0.status).toBe(200)
    expect(p0.body.recipes).toHaveLength(12)
    expect(p0.body.recipes.map(r => r._id)).toEqual(
      Array.from({ length: 12 }, (_, i) => `r${i}`)
    )
    expect(p0.body.totalCount).toBe(15)

    const p1 = await request(app).get(
      '/api/getPublicProfileRecipes?username=CoolUser&page=1&recipesPerPage=12'
    )
    expect(p1.status).toBe(200)
    expect(p1.body.recipes.map(r => r._id)).toEqual(['r12', 'r13', 'r14'])
    expect(p1.body.totalCount).toBe(15)
  })
})

describe('public profile recipe cards omit internal fields', () => {
  const CARD_INTERNAL = [
    'userId',
    'status',
    'moderatedBy',
    'moderatedAt',
    'featuredBy',
    'featuredAt',
    'publishUpdatedBy',
    'publishUpdatedAt',
  ]

  it('omits author uid and internal moderation stamps while keeping card display fields', async () => {
    await seedUser(PUB_UID, 'CoolUser')
    await seedRecipes([
      {
        _id: 'card1',
        userId: PUB_UID,
        title: 'Shown On A Card',
        createdAt: '2000',
        status: 'published',
        rating: { rateCount: 1, rateValue: 5 },
        totalTime: 30,
        servingPrice: 4,
        numTimesSaved: 2,
        recipeImage: 'https://example.com/card1.jpg',
        moderatedBy: 'admin-uid-AAA',
        featuredBy: 'admin-uid-BBB',
        publishUpdatedBy: 'admin-uid-CCC',
      },
    ])

    for (const url of [
      '/api/getPublicProfile?username=CoolUser',
      '/api/getPublicProfileRecipes?username=CoolUser',
    ]) {
      const res = await request(app).get(url)
      expect(res.status).toBe(200)
      const card = res.body.recipes.find(r => r._id === 'card1')
      expect(card).toBeDefined()
      for (const k of CARD_INTERNAL) expect(card).not.toHaveProperty(k)
      expect(card).toMatchObject({
        title: 'Shown On A Card',
        totalTime: 30,
        servingPrice: 4,
        numTimesSaved: 2,
      })
      expect(card.rating).toEqual({ rateCount: 1, rateValue: 5 })
    }
  })
})
