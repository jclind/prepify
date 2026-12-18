/**
 * Reports endpoints (server/routes/reports.js).
 */

const request = require('supertest')
const admin = require('firebase-admin') // auto-mocked
const { ObjectId } = require('mongodb')
const app = require('../app')
const { getDB } = require('../db')
const { seedRecipe, seedRating, seedUser } = require('./helpers/seed')

const AUTH_HEADER = { Authorization: 'Bearer fake-test-token' }
const TEST_UID = 'test-uid'

afterEach(async () => {
  admin.__resetClaims()
  const db = getDB()
  await Promise.all([
    db.collection('reports').deleteMany({}),
    db.collection('recipes').deleteMany({}),
    db.collection('ratings').deleteMany({}),
    db.collection('usernames').deleteMany({}),
    db.collection('auditLog').deleteMany({}),
  ])
})

const validRecipeReport = {
  targetType: 'recipe',
  recipeId: 'recipe-001',
  reason: 'spam',
  details: 'looks like spam',
}

describe('POST /api/reports', () => {
  beforeEach(async () => {
    await seedRecipe({ _id: 'recipe-001', userId: 'author-uid', title: 'Soup' })
  })

  it('requires auth (401)', async () => {
    const res = await request(app).post('/api/reports').send(validRecipeReport)
    expect(res.status).toBe(401)
  })

  it('creates a recipe report stamped with the reporter uid', async () => {
    const res = await request(app).post('/api/reports').set(AUTH_HEADER).send(validRecipeReport)
    expect(res.status).toBe(201)
    expect(res.body.targetType).toBe('recipe')
    expect(res.body.recipeId).toBe('recipe-001')
    expect(res.body.reporterUid).toBe(TEST_UID)
    expect(res.body.status).toBe('open')
    expect(res.body.reportedUsername).toBeUndefined()
  })

  it('creates a review report and stamps reportedUid on the stored doc without echoing it', async () => {
    await seedUser('bad-uid', 'BadUser')
    const res = await request(app)
      .post('/api/reports')
      .set(AUTH_HEADER)
      .send({ targetType: 'review', recipeId: 'recipe-001', reportedUsername: 'baduser', reason: 'offensive' })
    expect(res.status).toBe(201)
    expect(res.body.reportedUsername).toBe('BadUser')
    expect(res.body.reportedUid).toBeUndefined()
    const stored = await getDB().collection('reports').findOne({ reporterUid: TEST_UID })
    expect(stored.reportedUid).toBe('bad-uid')
  })

  it('creates a user report with canonical username casing and reportedUid (no recipeId)', async () => {
    await seedUser('bad-uid', 'BadUser')
    const res = await request(app)
      .post('/api/reports')
      .set(AUTH_HEADER)
      .send({ targetType: 'user', reportedUsername: 'bADuSeR', reason: 'offensive' })
    expect(res.status).toBe(201)
    expect(res.body.targetType).toBe('user')
    expect(res.body.recipeId).toBeUndefined()
    expect(res.body.reportedUid).toBeUndefined()
    const stored = await getDB().collection('reports').findOne({ reporterUid: TEST_UID })
    expect(stored.reportedUsername).toBe('BadUser')
    expect(stored.reportedUid).toBe('bad-uid')
  })

  it('blocks self-reports for both user and review targets (400)', async () => {
    await seedUser(TEST_UID, 'me')
    const selfUser = await request(app)
      .post('/api/reports')
      .set(AUTH_HEADER)
      .send({ targetType: 'user', reportedUsername: 'me', reason: 'spam' })
    expect(selfUser.status).toBe(400)
    expect(selfUser.body.error).toMatch(/yourself/i)

    const selfReview = await request(app)
      .post('/api/reports')
      .set(AUTH_HEADER)
      .send({ targetType: 'review', recipeId: 'recipe-001', reportedUsername: 'me', reason: 'spam' })
    expect(selfReview.status).toBe(400)
    expect(selfReview.body.error).toMatch(/your own review/i)
  })

  it('rate-limits duplicate open reports (409) and allows a new report after dismissal', async () => {
    const first = await request(app).post('/api/reports').set(AUTH_HEADER).send(validRecipeReport)
    expect(first.status).toBe(201)

    const dup = await request(app).post('/api/reports').set(AUTH_HEADER).send(validRecipeReport)
    expect(dup.status).toBe(409)
    expect(dup.body.code).toBe('ALREADY_REPORTED')

    await getDB()
      .collection('reports')
      .updateOne({ _id: new ObjectId(first.body._id) }, { $set: { status: 'dismissed' } })
    const afterDismiss = await request(app).post('/api/reports').set(AUTH_HEADER).send(validRecipeReport)
    expect(afterDismiss.status).toBe(201)
  })

  // Reports filed straight into the collection, so a test can set up a full day's
  // history or a crowded target without 20 round trips.
  const seedReports = (count, fields) =>
    getDB()
      .collection('reports')
      .insertMany(
        Array.from({ length: count }, (_, i) => ({
          _id: new ObjectId(),
          targetType: 'recipe',
          recipeId: `other-${i}`,
          reporterUid: TEST_UID,
          reason: 'spam',
          details: '',
          status: 'open',
          createdAt: new Date(),
          ...fields(i),
        }))
      )

  it('caps an account at 20 reports in 24 hours (429 REPORT_DAILY_LIMIT)', async () => {
    await seedReports(20, (i) => ({ status: i % 2 ? 'dismissed' : 'open' }))
    const res = await request(app).post('/api/reports').set(AUTH_HEADER).send(validRecipeReport)
    expect(res.status).toBe(429)
    expect(res.body.code).toBe('REPORT_DAILY_LIMIT')
    expect(await getDB().collection('reports').countDocuments({ recipeId: 'recipe-001' })).toBe(0)
  })

  it('does not count reports older than 24 hours toward the daily cap', async () => {
    const yesterday = new Date(Date.now() - 25 * 60 * 60 * 1000)
    await seedReports(20, () => ({ createdAt: yesterday }))
    await seedReports(19, () => ({}))
    const res = await request(app).post('/api/reports').set(AUTH_HEADER).send(validRecipeReport)
    expect(res.status).toBe(201)
  })

  it('stops taking reports on a target with 10 open user reports (409 ALREADY_UNDER_REVIEW)', async () => {
    await seedReports(10, (i) => ({ recipeId: 'recipe-001', reporterUid: `reporter-${i}` }))
    const res = await request(app).post('/api/reports').set(AUTH_HEADER).send(validRecipeReport)
    expect(res.status).toBe(409)
    expect(res.body.code).toBe('ALREADY_UNDER_REVIEW')
    expect(res.body.error).toBe('This is already being reviewed.')
    expect(await getDB().collection('reports').countDocuments({ reporterUid: TEST_UID })).toBe(0)
  })

  it('leaves closed and automod reports out of the per-target ceiling', async () => {
    await seedReports(9, (i) => ({ recipeId: 'recipe-001', reporterUid: `reporter-${i}` }))
    await seedReports(5, (i) => ({ recipeId: 'recipe-001', reporterUid: `closed-${i}`, status: 'resolved' }))
    await seedReports(1, () => ({ recipeId: 'recipe-001', reporterUid: 'automod', source: 'automod' }))
    const res = await request(app).post('/api/reports').set(AUTH_HEADER).send(validRecipeReport)
    expect(res.status).toBe(201)
  })

  it('applies the per-target ceiling to a user target whatever the casing', async () => {
    await seedUser('bad-uid', 'BadUser')
    await seedReports(10, (i) => ({
      targetType: 'user',
      recipeId: undefined,
      reportedUsername: 'BadUser',
      reportedUid: 'bad-uid',
      reporterUid: `reporter-${i}`,
    }))
    const res = await request(app)
      .post('/api/reports')
      .set(AUTH_HEADER)
      .send({ targetType: 'user', reportedUsername: 'baduser', reason: 'spam' })
    expect(res.status).toBe(409)
    expect(res.body.code).toBe('ALREADY_UNDER_REVIEW')
  })

  it('404s nonexistent targets and enforces incorrect_info as recipe-only', async () => {
    const missingRecipe = await request(app)
      .post('/api/reports')
      .set(AUTH_HEADER)
      .send({ ...validRecipeReport, recipeId: 'no-such-recipe' })
    expect(missingRecipe.status).toBe(404)

    const missingUser = await request(app)
      .post('/api/reports')
      .set(AUTH_HEADER)
      .send({ targetType: 'user', reportedUsername: 'ghost', reason: 'spam' })
    expect(missingUser.status).toBe(404)

    const badReason = await request(app)
      .post('/api/reports')
      .set(AUTH_HEADER)
      .send({ targetType: 'review', recipeId: 'recipe-001', reportedUsername: 'baduser', reason: 'incorrect_info' })
    expect(badReason.status).toBe(400)
    expect(badReason.body.error).toMatch(/only applies to recipe/i)

    const okReason = await request(app)
      .post('/api/reports')
      .set(AUTH_HEADER)
      .send({ ...validRecipeReport, reason: 'incorrect_info' })
    expect(okReason.status).toBe(201)
    expect(okReason.body.reason).toBe('incorrect_info')
  })
})

describe('GET /api/reports', () => {
  it('requires admin (403 for a logged-in non-admin)', async () => {
    const res = await request(app).get('/api/reports').set(AUTH_HEADER)
    expect(res.status).toBe(403)
  })

  it('returns the queue with openCount, target enrichment, and rename-safe reportedUid preview', async () => {
    admin.__setClaims({ admin: true })
    await seedRecipe({ _id: 'recipe-001', title: 'Reported Dish', recipeImage: 'img', userId: 'owner' })
    // Author renamed after the report was filed; reportedUid still resolves the preview.
    await seedRating({ userId: 'bad-uid', username: 'newhandle', recipeId: 'recipe-001', reviewText: 'nasty', rating: 1 })
    await getDB().collection('reports').insertMany([
      { _id: new ObjectId(), targetType: 'recipe', recipeId: 'recipe-001', reporterUid: 'u1', reason: 'spam', status: 'open', createdAt: new Date() },
      { _id: new ObjectId(), targetType: 'review', recipeId: 'recipe-001', reportedUsername: 'oldhandle', reportedUid: 'bad-uid', reporterUid: 'u2', reason: 'offensive', status: 'resolved', createdAt: new Date() },
    ])

    const res = await request(app).get('/api/reports').set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body.totalCount).toBe(2)
    expect(res.body.openCount).toBe(1)
    const recipeReport = res.body.reports.find((r) => r.targetType === 'recipe')
    expect(recipeReport.target.recipe.title).toBe('Reported Dish')
    const reviewReport = res.body.reports.find((r) => r.targetType === 'review')
    expect(reviewReport.target.review.reviewText).toBe('nasty')
  })

  it('filters by status', async () => {
    admin.__setClaims({ admin: true })
    await getDB().collection('reports').insertMany([
      { _id: new ObjectId(), targetType: 'recipe', recipeId: 'r1', reporterUid: 'u1', reason: 'spam', status: 'open', createdAt: new Date() },
      { _id: new ObjectId(), targetType: 'recipe', recipeId: 'r2', reporterUid: 'u2', reason: 'spam', status: 'resolved', createdAt: new Date() },
    ])
    const res = await request(app).get('/api/reports?status=open').set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body.totalCount).toBe(1)
    expect(res.body.reports[0].status).toBe('open')
  })

  it('paginates results and caps perPage at 50', async () => {
    admin.__setClaims({ admin: true })
    const now = new Date()
    const docs = Array.from({ length: 60 }, (_, i) => ({
      _id: new ObjectId(),
      targetType: 'recipe',
      recipeId: `r-${i}`,
      reporterUid: 'u1',
      reason: 'spam',
      status: 'open',
      createdAt: new Date(now.getTime() + i * 1000),
    }))
    await getDB().collection('reports').insertMany(docs)

    const capped = await request(app).get('/api/reports?perPage=1000').set(AUTH_HEADER)
    expect(capped.status).toBe(200)
    expect(capped.body.reports).toHaveLength(50)
    expect(capped.body.totalCount).toBe(60)

    const page1 = await request(app).get('/api/reports?page=1&perPage=10').set(AUTH_HEADER)
    expect(page1.status).toBe(200)
    expect(page1.body.reports).toHaveLength(10)
    expect(page1.body.reports[0]._id).not.toBe(capped.body.reports[0]._id)
  })
})

describe('PATCH /api/reports/:id', () => {
  async function seedReport(overrides = {}) {
    const doc = {
      _id: new ObjectId(),
      targetType: 'recipe',
      recipeId: 'recipe-001',
      reporterUid: 'u1',
      reason: 'spam',
      status: 'open',
      createdAt: new Date(),
      ...overrides,
    }
    await getDB().collection('reports').insertOne(doc)
    return doc
  }

  it('requires admin (403)', async () => {
    const report = await seedReport()
    const res = await request(app).patch(`/api/reports/${report._id}`).set(AUTH_HEADER).send({ status: 'resolved' })
    expect(res.status).toBe(403)
  })

  it('resolves a report, stamps resolvedBy/resolvedAt, and writes an audit entry', async () => {
    admin.__setClaims({ admin: true })
    const report = await seedReport({ reportedUsername: 'baduser', targetType: 'review' })
    const res = await request(app).patch(`/api/reports/${report._id}`).set(AUTH_HEADER).send({ status: 'dismissed' })
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('dismissed')
    expect(res.body.resolvedBy).toBe(TEST_UID)
    expect(res.body.resolvedAt).toBeDefined()

    const entries = await getDB().collection('auditLog').find({}).toArray()
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ action: 'report.dismiss', actorUid: TEST_UID, targetType: 'report' })
  })

  it('409s when re-closing an already-resolved report and leaves it untouched', async () => {
    admin.__setClaims({ admin: true })
    const resolvedAt = new Date('2020-01-01T00:00:00Z')
    const report = await seedReport({ status: 'resolved', resolvedBy: 'first-admin', resolvedAt })
    const res = await request(app)
      .patch(`/api/reports/${report._id}`)
      .set(AUTH_HEADER)
      .send({ status: 'dismissed' })
    expect(res.status).toBe(409)

    const stored = await getDB().collection('reports').findOne({ _id: report._id })
    expect(stored.status).toBe('resolved')
    expect(stored.resolvedBy).toBe('first-admin')
    expect(stored.resolvedAt).toEqual(resolvedAt)
    expect(await getDB().collection('auditLog').countDocuments({})).toBe(0)
  })
})

describe('PATCH /api/reports/bulk', () => {
  async function seedReports(n, overrides = {}) {
    const docs = Array.from({ length: n }, (_, i) => ({
      _id: new ObjectId(),
      targetType: 'recipe',
      recipeId: `recipe-${i}`,
      reporterUid: `u${i}`,
      reason: 'spam',
      status: 'open',
      createdAt: new Date(),
      ...overrides,
    }))
    await getDB().collection('reports').insertMany(docs)
    return docs
  }

  it('resolves open reports, skips already-closed ones, and writes audit entries', async () => {
    admin.__setClaims({ admin: true })
    const open = await seedReports(2)
    const closed = await seedReports(1, { status: 'dismissed' })
    const ids = [...open, ...closed].map((d) => String(d._id))

    const res = await request(app)
      .patch('/api/reports/bulk')
      .set(AUTH_HEADER)
      .send({ ids, status: 'resolved' })
    expect(res.status).toBe(200)
    expect(res.body.updated).toBe(2)
    expect(await getDB().collection('reports').countDocuments({ status: 'open' })).toBe(0)
    expect(await getDB().collection('auditLog').countDocuments({ action: 'report.resolve' })).toBe(2)
  })

  it('rejects a batch over the 100 cap (400)', async () => {
    admin.__setClaims({ admin: true })
    const ids = Array.from({ length: 101 }, () => String(new ObjectId()))
    const res = await request(app).patch('/api/reports/bulk').set(AUTH_HEADER).send({ ids, status: 'resolved' })
    expect(res.status).toBe(400)
  })
})
