/**
 * Every route mounts the gates it needs, in order. The routes are read off the
 * routers themselves, so a new route is checked without adding it here, and a
 * route that skips a gate on purpose has to be listed with the reason.
 *
 * Limiters are skipped under NODE_ENV=test, so a supertest request can't prove
 * one is mounted. The last block turns them on to check they limit.
 */

const fs = require('fs')
const path = require('path')
const express = require('express')
const request = require('supertest')
const app = require('../app')
const { getDB } = require('../db')
const { verifyToken, requireAdmin, requireActive } = require('../middleware/auth')
const { makeUserLimiter } = require('../middleware/writeLimiter')

const ROUTES_DIR = path.join(__dirname, '../routes')

const routes = fs
  .readdirSync(ROUTES_DIR)
  .filter((f) => f.endsWith('.js'))
  .flatMap((f) =>
    (require(path.join(ROUTES_DIR, f)).stack || [])
      .filter((layer) => layer.route)
      .flatMap(({ route }) =>
        Object.keys(route.methods).map((method) => ({
          name: `${f.replace('.js', '')} ${method.toUpperCase()} ${route.path}`,
          write: method !== 'get',
          handlers: route.stack.map((s) => s.handle),
        }))
      )
  )

// express-rate-limit puts these two functions on the middleware it returns.
const isLimiter = (h) => typeof h.getKey === 'function' && typeof h.resetKey === 'function'
const names = (list) => list.map((r) => r.name).sort()

const ADMIN_OUTSIDE_ADMIN_PATH = [
  'reports GET /reports',
  'reports PATCH /reports/:id',
  'reports PATCH /reports/bulk',
]
const isAdminRoute = (r) => r.name.includes(' /admin/') || ADMIN_OUTSIDE_ADMIN_PATH.includes(r.name)

// Routes anyone can call signed out.
const PUBLIC = [
  'auth GET /checkUsernameAvailability',
  'bugReports POST /bug-reports',
  'publicProfile GET /getPublicProfile',
  'publicProfile GET /getPublicProfileRecipes',
  'recipes GET /getRecipe',
  'recipes GET /getTrendingRecipes',
  'recipes GET /recipes',
  'recipes GET /recipes/facets',
  'recipes GET /recipes/random',
  'recipes GET /searchAutoCompleteRecipes',
  'reviews GET /getReviews',
  'reviews GET /getSingleUserReviews',
]

// Writes a suspended or banned user may still make.
const OPEN_TO_BLOCKED_USERS = [
  'auth POST /deleteAccount',
  'bugReports POST /bug-reports', // anonymous
  'drafts DELETE /:id',
  'recipes DELETE /deleteRecipe',
  'reviews DELETE /deleteReview',
  'reviews DELETE /removeRating',
]

// Writes with no per-minute limit. Autosave must never 429, and the rest toggle
// or delete inside a list that is already capped.
const UNLIMITED_WRITES = [
  'collections DELETE /collections/:id',
  'collections PATCH /recipes/:recipeId/collections',
  'drafts PUT /:id',
  'recipes DELETE /recipes/:id/save',
  'recipes POST /madeRecipe',
  'recipes POST /recipes/:id/save',
]

describe('route gates', () => {
  const adminRoutes = routes.filter(isAdminRoute)
  const userWrites = routes.filter((r) => r.write && !isAdminRoute(r))
  const gated = userWrites.filter((r) => r.handlers.includes(requireActive))

  it('finds the routes', () => {
    expect(adminRoutes.length).toBeGreaterThanOrEqual(17)
    expect(userWrites.length).toBeGreaterThanOrEqual(20)
  })

  it('every admin route checks the token, then the admin claim', () => {
    const open = adminRoutes.filter(
      (r) => r.handlers[0] !== verifyToken || r.handlers[1] !== requireAdmin
    )
    expect(names(open)).toEqual([])
  })

  it('every route checks the token first, except the public ones', () => {
    const open = routes.filter((r) => r.handlers[0] !== verifyToken)
    expect(names(open)).toEqual(PUBLIC)
  })

  it('every user write blocks suspended and banned accounts, except the listed ones', () => {
    const ungated = userWrites.filter(
      (r) => r.handlers[0] !== verifyToken || r.handlers[1] !== requireActive
    )
    expect(names(ungated)).toEqual(OPEN_TO_BLOCKED_USERS)
  })

  it('every gated write has a limiter after the gates, except the listed ones', () => {
    const unlimited = gated.filter((r) => !r.handlers.slice(2).some(isLimiter))
    expect(names(unlimited)).toEqual(UNLIMITED_WRITES)
  })
})

describe('limiters, switched on', () => {
  const nodeEnv = process.env.NODE_ENV
  beforeEach(() => {
    process.env.NODE_ENV = 'development'
  })
  afterEach(async () => {
    process.env.NODE_ENV = nodeEnv
    await getDB().collection('bugReports').deleteMany({})
  })

  it('makeUserLimiter caps one user without throttling another', async () => {
    const limited = express()
    limited.use((req, _res, next) => {
      req.uid = req.headers['x-uid']
      next()
    })
    limited.post('/', makeUserLimiter({ limit: 2 }), (_req, res) => res.json({}))
    const post = (uid) => request(limited).post('/').set('x-uid', uid)

    expect((await post('a')).status).toBe(200)
    expect((await post('a')).status).toBe(200)
    const blocked = await post('a')
    expect(blocked.status).toBe(429)
    expect(blocked.body.code).toBe('RATE_LIMITED')
    expect((await post('b')).status).toBe(200)
  })

  it('anonymous bug reports stop at 15 per IP', async () => {
    const post = () =>
      request(app).post('/api/bug-reports').send({ category: 'bug', description: 'Save does nothing' })
    for (let i = 0; i < 15; i++) expect((await post()).status).toBe(201)
    expect((await post()).status).toBe(429)
  })
})
