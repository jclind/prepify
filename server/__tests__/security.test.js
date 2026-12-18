/**
 * Regression tests for the 2026-06-11 security audit:
 * - Query-string & JSON-body NoSQL operator injection
 * - recipeIdQuery non-string hardening
 * - Admin auth chaining & injected-id rejection
 * - Generic 500 responder & malformed JSON error backstop
 */

const request = require('supertest')
const app = require('../app')
const { getDB } = require('../db')
const { getAuth } = require('firebase-admin/auth')
const Sentry = require('@sentry/node')
const { recipeIdQuery, recipeIdInQuery } = require('../util/recipeIdQuery')
const { respondServerError } = require('../util/respondServerError')

const TEST_UID = 'test-uid'
const TEST_USERNAME = 'testuser'
const RECIPE_ID = 'recipe-sec-001'
const OTHER_RECIPE_ID = 'recipe-sec-002'
const AUTH_HEADER = { Authorization: 'Bearer fake-test-token' }

beforeEach(async () => {
  const db = getDB()
  await db.collection('usernames').insertOne({
    _id: TEST_UID,
    username: TEST_USERNAME,
    username_lower: TEST_USERNAME.toLowerCase(),
  })
  await db.collection('recipes').insertMany([
    { _id: RECIPE_ID, title: 'Security Test Recipe', rating: { rateCount: 0, rateValue: 0 }, views: 0 },
    { _id: OTHER_RECIPE_ID, title: 'Bystander Recipe', rating: { rateCount: 5, rateValue: 4.8 }, views: 0 },
  ])
  getAuth.mockReset()
  getAuth.mockImplementation(() => ({
    verifyIdToken: jest.fn().mockResolvedValue({ uid: TEST_UID }),
  }))
})

afterEach(async () => {
  const db = getDB()
  await Promise.all([
    db.collection('usernames').deleteMany({}),
    db.collection('recipes').deleteMany({}),
    db.collection('ratings').deleteMany({}),
  ])
})

function asAdmin() {
  getAuth.mockImplementation(() => ({
    verifyIdToken: jest.fn().mockResolvedValue({ uid: TEST_UID, admin: true }),
  }))
}

describe('query-string operator injection', () => {
  it('addRating rejects bracket-notation operator in recipeId (400)', async () => {
    const res = await request(app)
      .post('/api/addRating?recipeId[$ne]=x&rating=1')
      .set(AUTH_HEADER)
    expect(res.status).toBe(400)
    const bystander = await getDB().collection('recipes').findOne({ _id: OTHER_RECIPE_ID })
    expect(bystander.rating).toEqual({ rateCount: 5, rateValue: 4.8 })
  })

  it('addRating rejects repeated-key array recipeId (400)', async () => {
    const res = await request(app)
      .post(`/api/addRating?recipeId=${RECIPE_ID}&recipeId=${OTHER_RECIPE_ID}&rating=1`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(400)
  })

  it('getRecipe with operator in id returns 400, not another recipe', async () => {
    const res = await request(app).get('/api/getRecipe?id[$ne]=x')
    expect(res.status).toBe(400)
  })

  it('checkUsernameAvailability rejects operator-shaped username (400)', async () => {
    const res = await request(app).get('/api/checkUsernameAvailability?username[$ne]=x')
    expect(res.status).toBe(400)
  })
})

describe('JSON-body operator injection', () => {
  it('newReview rejects object recipeId (400)', async () => {
    const res = await request(app)
      .post('/api/newReview')
      .set(AUTH_HEADER)
      .send({ recipeId: { $ne: '' }, reviewText: 'injected' })
    expect(res.status).toBe(400)
    expect(await getDB().collection('ratings').countDocuments({})).toBe(0)
  })

  it('newReview rejects non-string reviewText (400)', async () => {
    const res = await request(app)
      .post('/api/newReview')
      .set(AUTH_HEADER)
      .send({ recipeId: RECIPE_ID, reviewText: { $set: 'x' } })
    expect(res.status).toBe(400)
  })
})

describe('recipeIdQuery non-string ids', () => {
  it('returns a match-nothing filter for non-strings and drops non-string entries in recipeIdInQuery', () => {
    expect(recipeIdQuery({ $ne: 'x' })).toEqual({ _id: { $in: [] } })
    expect(recipeIdQuery(['a', 'b'])).toEqual({ _id: { $in: [] } })
    expect(recipeIdQuery(undefined)).toEqual({ _id: { $in: [] } })
    expect(recipeIdInQuery(['abc', { $ne: 'x' }, 42])._id.$in).toEqual(['abc'])
  })
})

describe('admin route auth chaining', () => {
  it('GET /admin/users rejects an anonymous request (401)', async () => {
    const res = await request(app).get('/api/admin/users')
    expect(res.status).toBe(401)
  })

  it('GET /admin/users rejects a non-admin token (403)', async () => {
    const res = await request(app).get('/api/admin/users').set(AUTH_HEADER)
    expect(res.status).toBe(403)
  })
})

describe('admin endpoints reject injected / malformed ids', () => {
  it('PATCH /reports/bulk drops operator-shaped ids → 400 (no valid ids)', async () => {
    asAdmin()
    const res = await request(app)
      .patch('/api/reports/bulk')
      .set(AUTH_HEADER)
      .send({ ids: [{ $ne: null }, 42, 'not-an-objectid'], status: 'resolved' })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/No valid report ids/)
  })

  it('PATCH /admin/recipes/:id/moderation rejects a non-string status (400)', async () => {
    asAdmin()
    const res = await request(app)
      .patch(`/api/admin/recipes/${RECIPE_ID}/moderation`)
      .set(AUTH_HEADER)
      .send({ status: { $ne: 'active' } })
    expect(res.status).toBe(400)
  })

  it('PATCH /admin/reviews/moderation rejects object recipeId/username (400)', async () => {
    asAdmin()
    const res = await request(app)
      .patch('/api/admin/reviews/moderation')
      .set(AUTH_HEADER)
      .send({ recipeId: { $ne: '' }, username: { $ne: '' }, moderationHidden: true })
    expect(res.status).toBe(400)
  })
})

describe('respondServerError & error backstop', () => {
  it('respondServerError logs and reports the real error but returns a generic body, never err.message', () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
    const capture = jest.spyOn(Sentry, 'captureException').mockImplementation(() => {})
    const json = jest.fn()
    const res = { status: jest.fn(() => res), json }
    const err = new Error('connect ECONNREFUSED 10.0.0.5:27017')
    respondServerError(res, err, { method: 'GET', originalUrl: '/api/secret' })
    expect(res.status).toHaveBeenCalledWith(500)
    expect(json).toHaveBeenCalledWith({ error: 'Internal server error' })
    expect(spy).toHaveBeenCalled()
    expect(spy.mock.calls[0]).toContain(err)
    expect(capture).toHaveBeenCalledWith(err)
    spy.mockRestore()
    capture.mockRestore()
  })

  it('returns a generic 400 for a malformed JSON body (no stack leak)', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
    const res = await request(app)
      .post('/api/newReview')
      .set(AUTH_HEADER)
      .set('Content-Type', 'application/json')
      .send('{ "recipeId": ')
    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'Bad request' })
    expect(JSON.stringify(res.body)).not.toMatch(/SyntaxError|Unexpected|at /)
    spy.mockRestore()
  })
})

// The routes check first and write second, so these indexes are what stops two
// requests at once from both getting through.
describe('unique indexes built at startup', () => {
  it.each([
    ['ratings', { userId: 1, recipeId: 1 }],
    ['usernames', { username_lower: 1 }],
  ])('%s', async (collection, key) => {
    const indexes = await getDB().collection(collection).listIndexes().toArray()
    const index = indexes.find((ix) => JSON.stringify(ix.key) === JSON.stringify(key))
    expect(index).toMatchObject({ unique: true })
  })
})
