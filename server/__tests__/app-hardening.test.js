/**
 * Prod-hardening regression tests:
 *   - GET /health runs a live DB *query* (not a ping): 200 {status:'ok'}
 *     healthy, 503 {status:'degraded'} when pings succeed but queries fail.
 *   - A rejected CORS origin renders as a quiet JSON 403.
 */

const request = require('supertest')
const app = require('../app')
const { getDB } = require('../db')

describe('GET /health', () => {
  const stubRecipesFindOne = (impl) => {
    const db = getDB()
    const realCollection = db.collection.bind(db)
    return jest.spyOn(db, 'collection').mockImplementation((name, ...rest) => {
      if (name !== 'recipes') return realCollection(name, ...rest)
      return { findOne: impl }
    })
  }

  it('returns 200 { status: "ok" } when the DB query succeeds', async () => {
    const res = await request(app).get('/health')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ status: 'ok' })
  })

  // THE REGRESSION. Prod sat terminated from 2026-07-12 to 2026-08-19 while
  // /health answered 200: the Atlas proxy kept serving `ping` after real
  // queries had started failing, so Railway never restarted the dead instance.
  it('reports degraded when the DB answers pings but cannot run queries', async () => {
    const db = getDB()
    const pingSpy = jest.spyOn(db, 'command').mockResolvedValue({ ok: 1 })
    const findSpy = stubRecipesFindOne(() =>
      Promise.reject(new Error('tlsv1 alert internal error'))
    )
    try {
      const res = await request(app).get('/health')
      expect(res.status).toBe(503)
      expect(res.body).toEqual({ status: 'degraded' })
      expect(pingSpy).not.toHaveBeenCalled()
    } finally {
      findSpy.mockRestore()
      pingSpy.mockRestore()
    }
  })
})

describe('CORS origin rejection', () => {
  it('renders a disallowed origin as a JSON 403, not a 500', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {})
    const res = await request(app)
      .get('/api/recipes')
      .set('Origin', 'http://evil.example.com')
    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'Bad request' })
    spy.mockRestore()
  })
})
