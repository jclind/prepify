/**
 * Test runner: Jest (not Vitest)
 * Server tests use Jest + supertest. The route reaches Edamam via global.fetch,
 * stubbed here so no real network call runs.
 */

const request = require('supertest')
const Sentry = require('@sentry/node')
const app = require('../app')
const { MAX_INGREDIENTS } = require('../util/recipeLimits')

const AUTH_HEADER = { Authorization: 'Bearer fake-test-token' }

const EDAMAM_RESULT = {
  uri: 'http://www.edamam.com/recipe_abc',
  calories: 1200,
  totalWeight: 500,
  dietLabels: ['LOW_FAT'],
  healthLabels: ['VEGAN'],
  totalNutrients: {},
}

describe('POST /api/nutrition/details', () => {
  afterEach(() => {
    delete global.fetch
  })

  it('rejects request with no auth token (401)', async () => {
    global.fetch = jest.fn()
    const res = await request(app)
      .post('/api/nutrition/details')
      .send({ ingr: ['2 cups flour'] })
    expect(res.status).toBe(401)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('returns 400 for invalid or over-MAX_INGREDIENTS payloads without calling Edamam', async () => {
    global.fetch = jest.fn()
    const badPayloads = [
      {},
      { ingr: [] },
      { ingr: ['2 cups flour', 42] },
      { ingr: Array.from({ length: MAX_INGREDIENTS + 1 }, () => '1 cup flour') },
    ]

    for (const body of badPayloads) {
      const res = await request(app)
        .post('/api/nutrition/details')
        .set(AUTH_HEADER)
        .send(body)
      expect(res.status).toBe(400)
      expect(res.body).toHaveProperty('error')
    }
    expect(global.fetch).not.toHaveBeenCalled()
  })

  describe('with EDAMAM keys configured', () => {
    const ORIGINAL = {
      id: process.env.EDAMAM_APP_ID,
      key: process.env.EDAMAM_APP_KEY,
    }
    beforeAll(() => {
      process.env.EDAMAM_APP_ID = 'test-app-id'
      process.env.EDAMAM_APP_KEY = 'test-app-key'
    })
    afterAll(() => {
      if (ORIGINAL.id === undefined) delete process.env.EDAMAM_APP_ID
      else process.env.EDAMAM_APP_ID = ORIGINAL.id
      if (ORIGINAL.key === undefined) delete process.env.EDAMAM_APP_KEY
      else process.env.EDAMAM_APP_KEY = ORIGINAL.key
    })

    it('returns 200 with the Edamam payload and forwards keys, ingredients, and AbortSignal', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => EDAMAM_RESULT,
      })

      const res = await request(app)
        .post('/api/nutrition/details')
        .set(AUTH_HEADER)
        .send({ ingr: ['2 cups flour', '1 tsp salt'] })

      expect(res.status).toBe(200)
      expect(res.body).toEqual(EDAMAM_RESULT)

      const [calledUrl, calledOpts] = global.fetch.mock.calls[0]
      expect(calledUrl).toContain('app_id=test-app-id')
      expect(calledUrl).toContain('app_key=test-app-key')
      const sentBody = JSON.parse(calledOpts.body)
      expect(sentBody.ingr).toEqual(['2 cups flour', '1 tsp salt'])
      expect(sentBody.title).toBe('recipe 1')
      expect(calledOpts.signal).toBeInstanceOf(AbortSignal)
    })

    // Edamam's "can't compute nutrition for these ingredients" answers.
    it.each([404, 422, 555])('soft-fails to 200/null when Edamam answers %i', async (status) => {
      global.fetch = jest.fn().mockResolvedValue({ ok: false, status, json: async () => ({}) })

      const res = await request(app)
        .post('/api/nutrition/details')
        .set(AUTH_HEADER)
        .send({ ingr: ['asdf'] })

      expect(res.status).toBe(200)
      expect(res.body).toBeNull()
    })

    // Bad or revoked keys, Edamam's own rate limit, an outage: a failure, not an
    // answer, so the client can tell the author and retry later (DV-20).
    // The route answers for itself, so app.js's Sentry backstop never sees it,
    // and the code keeps the client from filing it as "can't reach the API".
    it.each([401, 403, 429, 500, 503])('returns 502 when Edamam fails with %i, and tells Sentry', async (status) => {
      global.fetch = jest.fn().mockResolvedValue({ ok: false, status, json: async () => ({}) })
      const capture = jest.spyOn(Sentry, 'captureMessage').mockImplementation(() => '')

      const res = await request(app)
        .post('/api/nutrition/details')
        .set(AUTH_HEADER)
        .send({ ingr: ['2 cups flour'] })

      expect(res.status).toBe(502)
      expect(res.body).toEqual({ error: 'Nutrition lookup failed', code: 'UPSTREAM_FAILED' })
      expect(capture).toHaveBeenCalledWith(
        `Edamam failed with ${status}`,
        expect.objectContaining({ tags: { edamam_status: status } })
      )
      capture.mockRestore()
    })

    // Reaching Edamam and failing is Edamam's fault, not the API's: a plain 500
    // here counted toward the "visitors can't reach the API" alert.
    it.each([
      ['times out', () => Promise.reject(new DOMException('timed out', 'TimeoutError'))],
      ['has a network failure', () => Promise.reject(new TypeError('fetch failed'))],
      [
        'answers with something that is not JSON',
        () => Promise.resolve({ ok: true, status: 200, json: () => Promise.reject(new SyntaxError('bad json')) }),
      ],
    ])('returns 502 UPSTREAM_FAILED and reports it when Edamam %s', async (_name, answer) => {
      global.fetch = jest.fn(answer)
      const capture = jest.spyOn(Sentry, 'captureException').mockImplementation(() => {})

      const res = await request(app)
        .post('/api/nutrition/details')
        .set(AUTH_HEADER)
        .send({ ingr: ['2 cups flour'] })

      expect(res.status).toBe(502)
      expect(res.body).toEqual({ error: 'Nutrition lookup failed', code: 'UPSTREAM_FAILED' })
      expect(capture).toHaveBeenCalledTimes(1)
      capture.mockRestore()
    })
  })
})
