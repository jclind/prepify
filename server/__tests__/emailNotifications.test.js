/**
 * Emails the moderation routes and bug reports send: who gets one, and how many.
 * admin-users.test.js covers the suspend and ban email.
 */

const mockSend = jest.fn()
jest.mock('resend', () => ({ Resend: jest.fn(() => ({ emails: { send: mockSend } })) }))

const request = require('supertest')
const admin = require('firebase-admin') // auto-mocked
const { ObjectId } = require('mongodb')
const app = require('../app')
const { getDB } = require('../db')
const { flushNotifications } = require('../util/email')
const { seedRecipe, seedUser, seedRating } = require('./helpers/seed')

const RESEND_API_KEY = process.env.RESEND_API_KEY

beforeEach(() => {
  process.env.RESEND_API_KEY = 'test-key'
  mockSend.mockReset()
  mockSend.mockResolvedValue({ data: { id: 'email-1' }, error: null })
})

afterEach(async () => {
  await flushNotifications()
  if (RESEND_API_KEY === undefined) delete process.env.RESEND_API_KEY
  else process.env.RESEND_API_KEY = RESEND_API_KEY
  admin.__resetClaims()
  admin.__resetUsers()
  const db = getDB()
  const used = ['reports', 'recipes', 'ratings', 'usernames', 'auditLog', 'alertThrottle']
  await Promise.all(used.map((name) => db.collection(name).deleteMany({})))
})

describe('moderation emails', () => {
  const REPORT_ID = new ObjectId()
  const patch = async (path, body) => {
    const res = await request(app)
      .patch(`/api${path}`)
      .set({ Authorization: 'Bearer fake-test-token' })
      .send(body)
    expect(res.status).toBe(200)
    await flushNotifications()
    return mockSend.mock.calls.map(([email]) => email.to)
  }

  beforeEach(async () => {
    admin.__setClaims({ admin: true })
    admin.__setUsers(['owner', 'author', 'reporter'].map((uid) => ({ uid, email: `${uid}@example.dev` })))
    await seedUser('author', 'author')
    await seedRecipe({ _id: 'r1', title: 'Dish', userId: 'owner', status: 'active' })
    await seedRating({ userId: 'author', username: 'author', recipeId: 'r1', rating: 4, reviewText: 'bad' })
    await getDB().collection('reports').insertOne({
      _id: REPORT_ID, targetType: 'recipe', recipeId: 'r1', reporterUid: 'reporter',
      reason: 'spam', status: 'open', createdAt: new Date(),
    })
  })

  it('hiding a recipe emails its owner', async () => {
    expect(await patch('/admin/recipes/r1/moderation', { status: 'hidden' })).toEqual(['owner@example.dev'])
  })

  it('taking down a review emails its author', async () => {
    const body = { recipeId: 'r1', userId: 'author', moderationHidden: true }
    expect(await patch('/admin/reviews/moderation', body)).toEqual(['author@example.dev'])
  })

  it('resolving a report emails the reporter, and dismissing one emails nobody', async () => {
    expect(await patch(`/reports/${REPORT_ID}`, { status: 'resolved' })).toEqual(['reporter@example.dev'])

    mockSend.mockClear()
    await getDB().collection('reports').updateOne({ _id: REPORT_ID }, { $set: { status: 'open' } })
    expect(await patch(`/reports/${REPORT_ID}`, { status: 'dismissed' })).toEqual([])
  })
})

// Reports are anonymous, so a script rotating IPs gets past the per-IP limit.
// The shared window keeps it from flooding the inbox and the Resend daily quota.
it('sends one bug-report alert per window, shared by every server process', async () => {
  const report = { category: 'bug', description: 'Save does nothing', url: '', reporterLabel: 'anonymous' }

  // Each isolated copy of util/email stands in for a separate server process.
  for (let i = 0; i < 2; i++) {
    let email
    jest.isolateModules(() => {
      email = require('../util/email')
    })
    await email.notifyBugReportFiled(getDB(), report)
    await email.notifyBugReportFiled(getDB(), report)
  }

  expect(mockSend).toHaveBeenCalledTimes(1)
})
