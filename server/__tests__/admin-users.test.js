/**
 * Admin user management: search/list + status changes, including self- and
 * admin-target guards and session revocation on ban.
 */

jest.mock('resend', () => {
  const send = jest.fn().mockResolvedValue({ data: { id: 'email-1' }, error: null })
  return { Resend: jest.fn(() => ({ emails: { send } })), __send: send }
})

const request = require('supertest')
const { __send: sendMock } = require('resend')
const admin = require('firebase-admin') // auto-mocked
const app = require('../app')
const { getDB } = require('../db')
const { flushNotifications } = require('../util/email')
const { seedRecipe, seedUser, seedRating } = require('./helpers/seed')

const AUTH_HEADER = { Authorization: 'Bearer fake-test-token' }
const TEST_UID = 'test-uid'

afterEach(async () => {
  admin.__resetClaims()
  admin.__resetUsers()
  admin.__resetRevoked()
  admin.__revokeRefreshTokens.mockClear()
  const db = getDB()
  await Promise.all([
    db.collection('users').deleteMany({}),
    db.collection('usernames').deleteMany({}),
    db.collection('recipes').deleteMany({}),
    db.collection('ratings').deleteMany({}),
    db.collection('reports').deleteMany({}),
  ])
})

describe('GET /api/admin/users', () => {
  it('requires admin', async () => {
    const res = await request(app).get('/api/admin/users').set(AUTH_HEADER)
    expect(res.status).toBe(403)
  })

  it('searches by username prefix and enriches with counts + default status', async () => {
    admin.__setClaims({ admin: true })
    await seedUser('u1', 'alice')
    await seedUser('u2', 'alicia')
    await seedUser('u3', 'bob')
    await seedRecipe({ _id: 'r1', userId: 'u1', title: 'A' })
    await seedRecipe({ _id: 'r2', userId: 'u1', title: 'B' })
    await seedRating({ username: 'alice', recipeId: 'r9', rating: 5, reviewText: 'x' })
    await getDB().collection('reports').insertOne({
      targetType: 'review', recipeId: 'r9', reportedUsername: 'alice', status: 'open',
    })

    const res = await request(app).get('/api/admin/users?query=ali').set(AUTH_HEADER)
    expect(res.status).toBe(200)
    const names = res.body.users.map((u) => u.username).sort()
    expect(names).toEqual(['alice', 'alicia'])
    expect(res.body.totalCount).toBe(2)

    const alice = res.body.users.find((u) => u.username === 'alice')
    expect(alice.status).toBe('active') // no users record
    expect(alice.counts).toEqual({ recipes: 2, reviews: 1, openReports: 1 })
  })
})

describe('PATCH /api/admin/users/:uid/status', () => {
  it('requires admin', async () => {
    const res = await request(app)
      .patch('/api/admin/users/u1/status')
      .set(AUTH_HEADER)
      .send({ status: 'suspended' })
    expect(res.status).toBe(403)
  })

  it('suspends a user and upserts the users record', async () => {
    admin.__setClaims({ admin: true })
    admin.__setUsers([{ uid: TEST_UID, admin: true }, { uid: 'u1', email: 'u1@x.com' }])
    const res = await request(app)
      .patch('/api/admin/users/u1/status')
      .set(AUTH_HEADER)
      .send({ status: 'suspended', reason: 'spamming' })
    expect(res.status).toBe(200)
    const doc = await getDB().collection('users').findOne({ _id: 'u1' })
    expect(doc.status).toBe('suspended')
    expect(doc.statusReason).toBe('spamming')
    expect(doc.statusUpdatedBy).toBe(TEST_UID)
  })

  it('refuses to change your own status', async () => {
    admin.__setClaims({ admin: true })
    const res = await request(app)
      .patch(`/api/admin/users/${TEST_UID}/status`)
      .set(AUTH_HEADER)
      .send({ status: 'suspended' })
    expect(res.status).toBe(400)
  })

  it('refuses to suspend another admin', async () => {
    admin.__setClaims({ admin: true })
    admin.__setUsers([
      { uid: TEST_UID, admin: true },
      { uid: 'admin2', email: 'a2@x.com', admin: true },
    ])
    const res = await request(app)
      .patch('/api/admin/users/admin2/status')
      .set(AUTH_HEADER)
      .send({ status: 'banned' })
    expect(res.status).toBe(403)
  })
})

// AC-15: a ban ends the user's sessions, and an admin token is checked for
// revocation so a removed admin loses access right away.
describe('session revocation', () => {
  const banU1 = (reason = 'spam') => {
    admin.__setClaims({ admin: true })
    admin.__setUsers([{ uid: TEST_UID, admin: true }, { uid: 'u1', email: 'u1@x.com' }])
    return request(app)
      .patch('/api/admin/users/u1/status')
      .set(AUTH_HEADER)
      .send({ status: 'banned', reason })
  }

  it("revokes the banned user's refresh tokens", async () => {
    const res = await banU1()
    expect(res.status).toBe(200)
    expect(admin.__revokeRefreshTokens).toHaveBeenCalledWith('u1')
  })

  it('emails the banned user, with the reason escaped in the HTML', async () => {
    process.env.RESEND_API_KEY = 'test-key'
    try {
      await banU1('spam <a href="x">link</a>')
      await flushNotifications()
    } finally {
      delete process.env.RESEND_API_KEY
    }
    expect(sendMock).toHaveBeenCalledTimes(1)
    const { to, html } = sendMock.mock.calls[0][0]
    expect(to).toBe('u1@x.com')
    expect(html).toContain('spam &lt;a href=&quot;x&quot;&gt;link&lt;/a&gt;')
  })

  it('still records the ban when revocation fails', async () => {
    admin.__revokeRefreshTokens.mockRejectedValueOnce(new Error('auth down'))
    const res = await banU1()
    expect(res.status).toBe(200)
    const doc = await getDB().collection('users').findOne({ _id: 'u1' })
    expect(doc.status).toBe('banned')
  })

  it('rejects a revoked admin token on an admin route', async () => {
    admin.__setClaims({ admin: true })
    await admin.__revokeRefreshTokens(TEST_UID)
    const res = await request(app).get('/api/admin/users').set(AUTH_HEADER)
    expect(res.status).toBe(401)
  })
})
