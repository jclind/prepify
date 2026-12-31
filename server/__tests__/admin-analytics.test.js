/**
 * The admin overview's daily series. Recipes store createdAt as a string of
 * epoch milliseconds, while reports and usernames store a Date, and the "New
 * recipes" chart used to be empty because it compared the string to a Date.
 */

const request = require('supertest')
const app = require('../app')
const { getDB } = require('../db')
const { getAuth } = require('firebase-admin/auth')

const DAY_MS = 24 * 60 * 60 * 1000
const today = () => new Date().toISOString().slice(0, 10)

beforeEach(() => {
  getAuth.mockReset()
  getAuth.mockImplementation(() => ({
    verifyIdToken: jest.fn().mockResolvedValue({ uid: 'admin-uid', admin: true }),
  }))
})

afterEach(async () => {
  const db = getDB()
  await Promise.all(
    ['recipes', 'reports', 'usernames'].map(name => db.collection(name).deleteMany({}))
  )
})

const getAnalytics = () =>
  request(app)
    .get('/api/admin/analytics?days=30')
    .set({ Authorization: 'Bearer fake-test-token' })

const total = series => series.reduce((sum, day) => sum + day.count, 0)

it('counts recipes published in the window, from their string createdAt', async () => {
  const now = Date.now()
  await getDB().collection('recipes').insertMany([
    { _id: 'r-today', createdAt: String(now) },
    { _id: 'r-week', createdAt: String(now - 7 * DAY_MS) },
    { _id: 'r-old', createdAt: String(now - 60 * DAY_MS) },
  ])

  const res = await getAnalytics()

  expect(res.status).toBe(200)
  expect(res.body.recipesOverTime).toHaveLength(30)
  expect(res.body.recipesOverTime.find(d => d.date === today()).count).toBe(1)
  expect(total(res.body.recipesOverTime)).toBe(2)
})

it('skips a recipe whose createdAt is missing or not a timestamp', async () => {
  await getDB().collection('recipes').insertMany([
    { _id: 'r-none' },
    { _id: 'r-text', createdAt: 'yesterday' },
    { _id: 'r-short', createdAt: '9' },
    { _id: 'r-good', createdAt: String(Date.now()) },
  ])

  const res = await getAnalytics()

  expect(res.status).toBe(200)
  expect(total(res.body.recipesOverTime)).toBe(1)
})

it('still counts reports and signups, which store a Date', async () => {
  const db = getDB()
  await db.collection('reports').insertOne({ status: 'open', createdAt: new Date() })
  await db.collection('usernames').insertOne({ _id: 'u1', username: 'u1', username_lower: 'u1', createdAt: new Date() })

  const res = await getAnalytics()

  expect(total(res.body.reportsOverTime)).toBe(1)
  expect(total(res.body.usersOverTime)).toBe(1)
})
