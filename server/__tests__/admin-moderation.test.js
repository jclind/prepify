/**
 * Admin moderation & curation: soft-hide, de-publish, feature, read-path
 * filtering, review takedowns, and uid-targeted handle-recycling safety.
 */

const request = require('supertest')
const admin = require('firebase-admin') // auto-mocked
const app = require('../app')
const { getDB } = require('../db')
const { seedRecipe, seedRecipes, seedUserRecipeData, seedRating, seedUser } = require('./helpers/seed')

const AUTH_HEADER = { Authorization: 'Bearer fake-test-token' }
const TEST_UID = 'test-uid'

const BASE_RECIPE = {
  title: 'Visible Dish',
  cuisine: 'Italian',
  mealTypes: ['dinner'],
  nutritionLabels: [],
  numTimesSaved: 0,
  numTimesMade: 0,
  views: 0,
  rating: { rateCount: 0, rateValue: 0 },
  createdAt: '1000000',
  recipeImage: 'img',
}

afterEach(async () => {
  admin.__resetClaims()
  const db = getDB()
  await Promise.all([
    db.collection('recipes').deleteMany({}),
    db.collection('ratings').deleteMany({}),
    db.collection('userRecipeData').deleteMany({}),
    db.collection('usernames').deleteMany({}),
    db.collection('stats').deleteMany({}),
    db.collection('reports').deleteMany({}),
    db.collection('auditLog').deleteMany({}),
  ])
})

describe('PATCH /api/admin/recipes/:id/moderation', () => {
  it('requires admin', async () => {
    await seedRecipe({ ...BASE_RECIPE, _id: 'r1' })
    const res = await request(app)
      .patch('/api/admin/recipes/r1/moderation')
      .set(AUTH_HEADER)
      .send({ status: 'hidden' })
    expect(res.status).toBe(403)
  })

  it('hides and unhides a recipe (bypassing the owner check)', async () => {
    admin.__setClaims({ admin: true })
    await seedRecipe({ ...BASE_RECIPE, _id: 'r1', userId: 'someone-else' })

    const hide = await request(app)
      .patch('/api/admin/recipes/r1/moderation')
      .set(AUTH_HEADER)
      .send({ status: 'hidden' })
    expect(hide.status).toBe(200)
    expect(hide.body.status).toBe('hidden')
    let doc = await getDB().collection('recipes').findOne({ _id: 'r1' })
    expect(doc.status).toBe('hidden')
    expect(doc.moderatedBy).toBe(TEST_UID)

    const unhide = await request(app)
      .patch('/api/admin/recipes/r1/moderation')
      .set(AUTH_HEADER)
      .send({ status: 'active' })
    expect(unhide.status).toBe(200)
    doc = await getDB().collection('recipes').findOne({ _id: 'r1' })
    expect(doc.status).toBe('active')
  })
})

describe('soft-hidden recipes are filtered from public read paths', () => {
  beforeEach(async () => {
    await seedRecipes([
      { ...BASE_RECIPE, _id: 'visible', title: 'Visible Dish', views: 5 },
      { ...BASE_RECIPE, _id: 'hidden', title: 'Hidden Dish', status: 'hidden', views: 99 },
      { ...BASE_RECIPE, _id: 'legacy', title: 'Legacy Dish', views: 3 }, // no status field
    ])
  })

  it('GET /recipes excludes hidden but keeps legacy (no status field)', async () => {
    const res = await request(app).get('/api/recipes?recipesPerPage=50')
    const ids = res.body.recipeList.map((r) => r._id)
    expect(ids).toContain('visible')
    expect(ids).toContain('legacy')
    expect(ids).not.toContain('hidden')
    expect(res.body.total_results).toBe(2)
  })

  it('GET /getRecipe 404s a hidden recipe and does not increment views', async () => {
    const res = await request(app).get('/api/getRecipe?id=hidden')
    expect(res.status).toBe(404)
    const doc = await getDB().collection('recipes').findOne({ _id: 'hidden' })
    expect(doc.views).toBe(99) // unchanged
  })

  it('GET /getTrendingRecipes excludes hidden', async () => {
    const res = await request(app).get('/api/getTrendingRecipes?limit=20')
    const ids = res.body.map((r) => r._id)
    expect(ids).not.toContain('hidden')
    expect(ids).toContain('visible')
  })

  it('GET /searchAutoCompleteRecipes excludes hidden', async () => {
    const res = await request(app).get('/api/searchAutoCompleteRecipes?title=Dish')
    const ids = res.body.map((r) => r._id)
    expect(ids).not.toContain('hidden')
    expect(ids).toContain('visible')
  })

  it('GET /getCreatedRecipes excludes the author’s own hidden recipe', async () => {
    await getDB().collection('recipes').updateMany({}, { $set: { userId: TEST_UID } })
    const res = await request(app).get('/api/getCreatedRecipes?recipesPerPage=50').set(AUTH_HEADER)
    const ids = res.body.recipes.map((r) => r._id)
    expect(ids).not.toContain('hidden')
    expect(ids).toContain('visible')
  })

  it('GET /getSavedRecipes excludes a saved-but-hidden recipe', async () => {
    await seedUserRecipeData(TEST_UID, {
      savedRecipes: [
        { recipeId: 'visible', dateSaved: '2' },
        { recipeId: 'hidden', dateSaved: '1' },
      ],
    })
    const res = await request(app).get('/api/getSavedRecipes?recipesPerPage=50').set(AUTH_HEADER)
    const ids = res.body.recipes.map((r) => r._id)
    expect(ids).toContain('visible')
    expect(ids).not.toContain('hidden')
  })
})

describe('admin recipe curation (publish / feature)', () => {
  it('PATCH /api/admin/recipes/:id/publish requires admin', async () => {
    await seedRecipe({ ...BASE_RECIPE, _id: 'r1' })
    const res = await request(app)
      .patch('/api/admin/recipes/r1/publish')
      .set(AUTH_HEADER)
      .send({ published: false })
    expect(res.status).toBe(403)
  })

  it('de-publishes and re-publishes, stamping publishUpdatedBy (not moderatedBy)', async () => {
    admin.__setClaims({ admin: true })
    await seedRecipe({ ...BASE_RECIPE, _id: 'r1', userId: 'someone' })

    const unpub = await request(app)
      .patch('/api/admin/recipes/r1/publish')
      .set(AUTH_HEADER)
      .send({ published: false })
    expect(unpub.status).toBe(200)
    let doc = await getDB().collection('recipes').findOne({ _id: 'r1' })
    expect(doc.status).toBe('unpublished')
    expect(doc.publishUpdatedBy).toBe(TEST_UID)
    expect(doc.moderatedBy).toBeUndefined()

    const pub = await request(app)
      .patch('/api/admin/recipes/r1/publish')
      .set(AUTH_HEADER)
      .send({ published: true })
    expect(pub.status).toBe(200)
    doc = await getDB().collection('recipes').findOne({ _id: 'r1' })
    expect(doc.status).toBe('active')
  })

  it('GET /recipes and /getRecipe exclude an unpublished recipe', async () => {
    await seedRecipes([
      { ...BASE_RECIPE, _id: 'vis', title: 'Visible' },
      { ...BASE_RECIPE, _id: 'unp', title: 'Unpub', status: 'unpublished' },
    ])
    const list = await request(app).get('/api/recipes?recipesPerPage=50')
    const ids = list.body.recipeList.map((r) => r._id)
    expect(ids).toContain('vis')
    expect(ids).not.toContain('unp')

    const single = await request(app).get('/api/getRecipe?id=unp')
    expect(single.status).toBe(404)
  })

  it('features a recipe and pins it to the front of trending, above higher-view ones', async () => {
    admin.__setClaims({ admin: true })
    await seedRecipes([
      { ...BASE_RECIPE, _id: 'popular', title: 'Popular', views: 100 },
      { ...BASE_RECIPE, _id: 'pick', title: 'Pick', views: 1 },
    ])
    const feat = await request(app)
      .patch('/api/admin/recipes/pick/feature')
      .set(AUTH_HEADER)
      .send({ featured: true })
    expect(feat.status).toBe(200)
    expect(feat.body.featured).toBe(true)
    const doc = await getDB().collection('recipes').findOne({ _id: 'pick' })
    expect(doc.featuredBy).toBe(TEST_UID)

    const res = await request(app).get('/api/getTrendingRecipes?limit=4')
    expect(res.body[0]._id).toBe('pick')
  })
})

describe('PATCH /api/admin/reviews/moderation', () => {
  it('requires admin', async () => {
    const res = await request(app)
      .patch('/api/admin/reviews/moderation')
      .set(AUTH_HEADER)
      .send({ recipeId: 'r1', userId: 'baduser-uid', moderationHidden: true })
    expect(res.status).toBe(403)
  })

  it('takes down and restores a review by uid, preserving text', async () => {
    admin.__setClaims({ admin: true })
    await seedUser('baduser-uid', 'baduser')
    await seedRating({ userId: 'baduser-uid', username: 'baduser', recipeId: 'r1', reviewText: 'nasty stuff', rating: 1, reviewCreatedAt: '1', reviewLastUpdated: '1' })

    const hide = await request(app)
      .patch('/api/admin/reviews/moderation')
      .set(AUTH_HEADER)
      .send({ recipeId: 'r1', userId: 'baduser-uid', moderationHidden: true })
    expect(hide.status).toBe(200)

    let doc = await getDB().collection('ratings').findOne({ username: 'baduser', recipeId: 'r1' })
    expect(doc.moderationHidden).toBe(true)
    expect(doc.reviewText).toBe('nasty stuff') // original text preserved

    const list = await request(app).get('/api/getReviews?recipeId=r1')
    expect(list.body.reviews.find((r) => r.username === 'baduser')).toBeUndefined()
    expect(list.body.totalCount).toBe(0)

    const restore = await request(app)
      .patch('/api/admin/reviews/moderation')
      .set(AUTH_HEADER)
      .send({ recipeId: 'r1', userId: 'baduser-uid', moderationHidden: false })
    expect(restore.status).toBe(200)
    const listAfter = await request(app).get('/api/getReviews?recipeId=r1')
    expect(listAfter.body.reviews.find((r) => r.username === 'baduser')).toBeDefined()
  })

  it('drops a user rating from their list when its recipe is soft-hidden (returnRecipeData)', async () => {
    await seedRecipes([
      { ...BASE_RECIPE, _id: 'vis', title: 'Visible' },
      { ...BASE_RECIPE, _id: 'hid', title: 'Hidden', status: 'hidden' },
    ])
    await seedUser('rater-uid', 'rater')
    await seedRating({ userId: 'rater-uid', username: 'rater', recipeId: 'vis', reviewText: 'good', rating: 5 })
    await seedRating({ userId: 'rater-uid', username: 'rater', recipeId: 'hid', reviewText: 'also good', rating: 4 })

    const res = await request(app).get(
      '/api/getSingleUserReviews?username=rater&returnRecipeData=true&reviewsPerPage=50'
    )
    expect(res.status).toBe(200)
    const ids = res.body.reviews.map((r) => r.recipeId)
    expect(ids).toContain('vis')
    expect(ids).not.toContain('hid')
  })

  it('excludes a taken-down rating from the recipe score, and restores it on un-hide', async () => {
    admin.__setClaims({ admin: true })
    await seedRecipe({ ...BASE_RECIPE, _id: 'r1', rating: { rateCount: 2, rateValue: 3 } })
    await seedUser('troll-uid', 'troll')
    await seedRating({ username: 'good', recipeId: 'r1', rating: 5, reviewText: 'great' })
    await seedRating({ userId: 'troll-uid', username: 'troll', recipeId: 'r1', rating: 1, reviewText: 'abusive' })

    await request(app)
      .patch('/api/admin/reviews/moderation')
      .set(AUTH_HEADER)
      .send({ recipeId: 'r1', userId: 'troll-uid', moderationHidden: true })

    let recipe = await getDB().collection('recipes').findOne({ _id: 'r1' })
    expect(recipe.rating.rateCount).toBe(1) // only the 5-star counts now
    expect(recipe.rating.rateValue).toBe(5)

    await request(app)
      .patch('/api/admin/reviews/moderation')
      .set(AUTH_HEADER)
      .send({ recipeId: 'r1', userId: 'troll-uid', moderationHidden: false })

    recipe = await getDB().collection('recipes').findOne({ _id: 'r1' })
    expect(recipe.rating.rateCount).toBe(2)
    expect(recipe.rating.rateValue).toBe(3) // (5 + 1) / 2
  })

  // D1 identity: the takedown matches on uid, so it still finds a review whose
  // DENORMALIZED username went stale after a rename.
  it('takes down a review whose stored username is stale (matches by uid)', async () => {
    admin.__setClaims({ admin: true })
    await seedUser('renamed-uid', 'newhandle')
    await seedRating({ userId: 'renamed-uid', username: 'oldhandle', recipeId: 'r1', reviewText: 'stale-handle review', rating: 2, reviewCreatedAt: '1', reviewLastUpdated: '1' })

    const res = await request(app)
      .patch('/api/admin/reviews/moderation')
      .set(AUTH_HEADER)
      .send({ recipeId: 'r1', userId: 'renamed-uid', moderationHidden: true })
    expect(res.status).toBe(200)
    expect(res.body.username).toBe('newhandle')

    const doc = await getDB().collection('ratings').findOne({ userId: 'renamed-uid', recipeId: 'r1' })
    expect(doc.moderationHidden).toBe(true)
  })
})

describe('review takedowns and report labels follow uid across handle recycling (CR-18)', () => {
  const takedown = (body) =>
    request(app).patch('/api/admin/reviews/moderation').set(AUTH_HEADER).send(body)

  // first-uid held "chef", reviewed r1 and was reported, then gave the handle
  // up. second-uid now holds "chef" and has its own review on r1.
  beforeEach(async () => {
    await seedRecipe({ ...BASE_RECIPE, _id: 'r1', title: 'Soup', userId: 'author-uid', rating: { rateCount: 2, rateValue: 3 } })
    await seedUser('second-uid', 'chef')
    await seedRating({ userId: 'first-uid', username: 'chef', recipeId: 'r1', rating: 1, reviewText: 'abusive' })
    await seedRating({ userId: 'second-uid', username: 'chef', recipeId: 'r1', rating: 5, reviewText: 'lovely' })
  })

  it("hides only the reported account's review when the handle has moved on", async () => {
    admin.__setClaims({ admin: true })
    const res = await takedown({ recipeId: 'r1', userId: 'first-uid', moderationHidden: true })
    expect(res.status).toBe(200)

    const ratings = getDB().collection('ratings')
    expect((await ratings.findOne({ userId: 'first-uid' })).moderationHidden).toBe(true)
    expect((await ratings.findOne({ userId: 'second-uid' })).moderationHidden).toBeUndefined()
  })

  it('restores by uid too, and works for an account with no handle any more', async () => {
    admin.__setClaims({ admin: true })
    await takedown({ recipeId: 'r1', userId: 'first-uid', moderationHidden: true })
    const res = await takedown({ recipeId: 'r1', userId: 'first-uid', moderationHidden: false })
    expect(res.status).toBe(200)
    expect((await getDB().collection('ratings').findOne({ userId: 'first-uid' })).moderationHidden).toBe(false)
  })

  it('no longer accepts a handle as the target', async () => {
    admin.__setClaims({ admin: true })
    const res = await takedown({ recipeId: 'r1', username: 'chef', moderationHidden: true })
    expect(res.status).toBe(400)
    expect(await getDB().collection('ratings').countDocuments({ moderationHidden: true })).toBe(0)
  })

  it("POST /setUsername leaves another account's report under the same old handle alone", async () => {
    // Re-seed so test-uid holds "chef" now; first-uid held it before and was reported.
    await getDB().collection('usernames').deleteMany({})
    await seedUser(TEST_UID, 'chef')
    const reports = getDB().collection('reports')
    await reports.insertMany([
      { _id: 'old', targetType: 'review', recipeId: 'r1', reportedUsername: 'chef', reportedUid: 'first-uid' },
      { _id: 'mine', targetType: 'user', reportedUsername: 'chef', reportedUid: TEST_UID },
      { _id: 'stale', targetType: 'user', reportedUsername: 'olderhandle', reportedUid: TEST_UID },
    ])

    const res = await request(app).post('/api/setUsername?username=newchef').set(AUTH_HEADER)
    expect(res.status).toBe(200)

    expect((await reports.findOne({ _id: 'old' })).reportedUsername).toBe('chef')
    expect((await reports.findOne({ _id: 'mine' })).reportedUsername).toBe('newchef')
    expect((await reports.findOne({ _id: 'stale' })).reportedUsername).toBe('newchef')
  })
})
