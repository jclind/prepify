/**
 * POST /api/ingredients/parse — length cap, v2 mapping (rounding, CDN rewrite,
 * price provenance), SSRF options guard, clean miss, and failed lookups.
 */

jest.mock('@jclind/ingredient-parser', () => ({
  ingredientParser: jest.fn(),
}))

const request = require('supertest')
const app = require('../app')
const { getDB } = require('../db')
const { ingredientParser } = require('@jclind/ingredient-parser')

const AUTH_HEADER = { Authorization: 'Bearer fake-test-token' }

const V2_RESULT = {
  parsed: {
    quantity: { value: 2, min: 2, max: 2, isRange: false, isApproximate: false },
    unit: { name: 'cup', plural: 'cups', symbol: 'c', type: 'volume', system: 'us' },
    ingredient: { name: 'flour', descriptors: [], preparation: [] },
    comment: null,
    original: '2 cups flour',
  },
  data: {
    name: 'all-purpose flour',
    category: 'Baking',
    image: 'https://spoonacular.com/cdn/ingredients_100x100/flour.png',
    possibleUnits: ['g', 'oz', 'cup'],
    nutrition: null,
    price: { cents: 32.6, basis: 'gram', grams: 250, perGramCents: 0.13, confidence: 'low' },
  },
}

// Add-recipe sends one lookup per ingredient. This limit once sat below the
// ingredient cap, so the last rows of a long recipe got a 429.
it('the per-minute lookup limit leaves room for a full recipe plus retries', () => {
  const { PARSE_LIMIT } = require('../routes/ingredients')
  const { MAX_INGREDIENTS } = require('../util/recipeLimits')
  expect(PARSE_LIMIT).toBeGreaterThanOrEqual(MAX_INGREDIENTS + 20)
})

describe('POST /api/ingredients/parse', () => {
  beforeEach(() => {
    ingredientParser.mockReset()
    ingredientParser.mockResolvedValue(V2_RESULT)
  })

  it('returns 400 for an ingredientString over 200 characters, before any upstream call or log', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    ingredientParser.mockResolvedValue({ parsed: {}, data: null })
    try {
      const res = await request(app)
        .post('/api/ingredients/parse')
        .set(AUTH_HEADER)
        .send({ ingredientString: 'x'.repeat(201) })
      expect(res.status).toBe(400)
      expect(res.body.error).toBe('ingredientString cannot exceed 200 characters')
      expect(ingredientParser).not.toHaveBeenCalled()
      expect(warn).not.toHaveBeenCalled()
      expect(error).not.toHaveBeenCalled()
      expect(await getDB().collection('ingredientMisses').countDocuments()).toBe(0)
    } finally {
      warn.mockRestore()
      error.mockRestore()
    }
  })

  it("returns 200 with the v2 result mapped onto Prepify's stable shape", async () => {
    const res = await request(app)
      .post('/api/ingredients/parse')
      .set(AUTH_HEADER)
      .send({ ingredientString: '2 cups flour' })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      ingredientData: {
        name: 'all-purpose flour',
        category: 'Baking',
        imagePath: 'https://img.spoonacular.com/ingredients_100x100/flour.png',
        possibleUnits: ['g', 'oz', 'cup'],
        totalPriceUSACents: 33,
        priceBasis: 'gram',
        priceConfidence: 'low',
      },
    })
  })

  it('ignores client-supplied options so a caller cannot redirect the proxy', async () => {
    await request(app)
      .post('/api/ingredients/parse')
      .set(AUTH_HEADER)
      .send({
        ingredientString: '2 cups flour',
        options: { serverUrl: 'https://evil.example.com' },
      })
    expect(ingredientParser).toHaveBeenCalledWith('2 cups flour', {
      imageSize: '100x100',
    })
  })

  it('returns 200 with ingredientData: null on a clean lookup miss (data: null)', async () => {
    ingredientParser.mockResolvedValue({ parsed: V2_RESULT.parsed, data: null })
    const res = await request(app)
      .post('/api/ingredients/parse')
      .set(AUTH_HEADER)
      .send({ ingredientString: 'zzqxnonexistent' })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ ingredientData: null })
  })

  // A plain 500 here counted toward the "visitors can't reach the API" alert.
  it('returns 502 UPSTREAM_FAILED (not the raw error) when the lookup fails', async () => {
    ingredientParser.mockRejectedValue(new Error('proxy exploded'))
    const res = await request(app)
      .post('/api/ingredients/parse')
      .set(AUTH_HEADER)
      .send({ ingredientString: '2 cups flour' })
    expect(res.status).toBe(502)
    expect(res.body).toEqual({ error: 'Ingredient lookup failed', code: 'UPSTREAM_FAILED' })
  })

  it('returns a generic 500 when our own handling of the answer throws', async () => {
    ingredientParser.mockResolvedValue({
      get data() {
        return { get name() { throw new Error('mapping bug') } }
      },
    })
    const res = await request(app)
      .post('/api/ingredients/parse')
      .set(AUTH_HEADER)
      .send({ ingredientString: '2 cups flour' })
    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Internal server error' })
  })
})
