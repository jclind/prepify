/**
 * Test runner: Jest (not Vitest)
 * ──────────────────────────────
 * The server test suite uses Jest + supertest. The root Vitest config
 * explicitly excludes server tests via include: ['src/**\/*.test.{ts,tsx}'].
 * Run this file with: npm test --prefix server
 *
 * Mock strategy
 * ─────────────
 * @jclind/ingredient-parser v2 is mocked inline so tests never make real HTTP
 * calls to the enrichment proxy. The jest.mock() call is hoisted by Jest above
 * all require() statements, so the route module picks up the mock when it is
 * first loaded through require('../app').
 *
 * firebase-admin is automatically mocked via server/__mocks__/firebase-admin.js.
 *
 * v2 contract
 * ───────────
 * ingredientParser(input, options) resolves to { parsed, data }. `data` is the
 * vendor-neutral IngredientData (or null on a clean miss); it carries `image`
 * (full CDN URL) and `price: { cents, ... } | null`. The route projects that
 * onto Prepify's stable shape ({ imagePath, totalPriceUSACents, ... }) and
 * rewrites the CDN host. No Spoonacular API key is passed — the proxy holds it.
 */

jest.mock('@jclind/ingredient-parser', () => ({
  ingredientParser: jest.fn(),
}))

const request = require('supertest')
const app = require('../app')
const { ingredientParser } = require('@jclind/ingredient-parser')

const AUTH_HEADER = { Authorization: 'Bearer fake-test-token' }

// A representative v2 ingredientParser result (mirrors the real runtime shape).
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
    // v2 prices are gram-estimated floats; the route rounds to whole cents.
    price: { cents: 32.6, basis: 'gram', grams: 250, perGramCents: 0.13, confidence: 'low' },
  },
}

// ─── POST /api/ingredients/parse ─────────────────────────────────────────────

describe('POST /api/ingredients/parse', () => {
  beforeEach(() => {
    ingredientParser.mockReset()
    ingredientParser.mockResolvedValue(V2_RESULT)
  })

  // ── Auth ─────────────────────────────────────────────────────────────────────

  it('rejects request with no auth token (401)', async () => {
    const res = await request(app)
      .post('/api/ingredients/parse')
      .send({ ingredientString: '2 cups flour' })
    expect(res.status).toBe(401)
    expect(ingredientParser).not.toHaveBeenCalled()
  })

  // ── Validation ──────────────────────────────────────────────────────────────

  it('returns 400 when ingredientString is absent from the body', async () => {
    const res = await request(app)
      .post('/api/ingredients/parse')
      .set(AUTH_HEADER)
      .send({})
    expect(res.status).toBe(400)
    expect(res.body).toHaveProperty('error')
    expect(ingredientParser).not.toHaveBeenCalled()
  })

  it('returns 400 when ingredientString is an empty string', async () => {
    const res = await request(app)
      .post('/api/ingredients/parse')
      .set(AUTH_HEADER)
      .send({ ingredientString: '' })
    expect(res.status).toBe(400)
    expect(res.body).toHaveProperty('error')
    expect(ingredientParser).not.toHaveBeenCalled()
  })

  it('returns 400 when ingredientString is not a string (number)', async () => {
    const res = await request(app)
      .post('/api/ingredients/parse')
      .set(AUTH_HEADER)
      .send({ ingredientString: 42 })
    expect(res.status).toBe(400)
    expect(res.body).toHaveProperty('error')
    expect(ingredientParser).not.toHaveBeenCalled()
  })

  // AC-P3: an over-long line must never reach the paid proxy, the
  // ingredientMisses telemetry, or the logs. The client caps lines at the same
  // 200 characters, so only a hand-made request gets here.
  it('returns 400 for an ingredientString over 200 characters, before any upstream call or log', async () => {
    const { getDB } = require('../db')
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

  it('accepts an ingredientString of exactly 200 characters', async () => {
    const res = await request(app)
      .post('/api/ingredients/parse')
      .set(AUTH_HEADER)
      .send({ ingredientString: 'x'.repeat(200) })
    expect(res.status).toBe(200)
    expect(ingredientParser).toHaveBeenCalledTimes(1)
  })

  // ── Happy path / mapping ──────────────────────────────────────────────────────

  it('returns 200 with the v2 result mapped onto Prepify\'s stable shape', async () => {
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

  it('rounds the v2 float price to whole cents (32.6 → 33)', async () => {
    const res = await request(app)
      .post('/api/ingredients/parse')
      .set(AUTH_HEADER)
      .send({ ingredientString: '2 cups flour' })
    expect(res.body.ingredientData.totalPriceUSACents).toBe(33)
  })

  it('calls ingredientParser with no API key (v2 is key-free; proxy holds it)', async () => {
    await request(app)
      .post('/api/ingredients/parse')
      .set(AUTH_HEADER)
      .send({ ingredientString: '2 cups flour' })
    expect(ingredientParser).toHaveBeenCalledWith('2 cups flour', {
      imageSize: '100x100',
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
    // The route forwards only its own server-controlled options — never the
    // client's. serverUrl from the body must not reach the parser.
    expect(ingredientParser).toHaveBeenCalledWith('2 cups flour', {
      imageSize: '100x100',
    })
  })

  // ── CDN host rewrite ──────────────────────────────────────────────────────────

  it('rewrites spoonacular.com/cdn → img.spoonacular.com on the image URL', async () => {
    const res = await request(app)
      .post('/api/ingredients/parse')
      .set(AUTH_HEADER)
      .send({ ingredientString: '2 cups flour' })
    expect(res.body.ingredientData.imagePath).toBe(
      'https://img.spoonacular.com/ingredients_100x100/flour.png'
    )
  })

  it('preserves the configurable image-size segment (e.g., 250x250)', async () => {
    ingredientParser.mockResolvedValue({
      ...V2_RESULT,
      data: {
        ...V2_RESULT.data,
        image: 'https://spoonacular.com/cdn/ingredients_250x250/garlic.png',
      },
    })
    const res = await request(app)
      .post('/api/ingredients/parse')
      .set(AUTH_HEADER)
      .send({ ingredientString: '2 cloves garlic' })
    expect(res.body.ingredientData.imagePath).toBe(
      'https://img.spoonacular.com/ingredients_250x250/garlic.png'
    )
  })

  // ── Partial enrichment (found, but no price/image) ──────────────────────────────

  it('omits totalPriceUSACents when the ingredient has no price', async () => {
    ingredientParser.mockResolvedValue({
      ...V2_RESULT,
      data: { ...V2_RESULT.data, price: null },
    })
    const res = await request(app)
      .post('/api/ingredients/parse')
      .set(AUTH_HEADER)
      .send({ ingredientString: 'pinch of salt' })
    expect(res.status).toBe(200)
    expect(res.body.ingredientData).not.toHaveProperty('totalPriceUSACents')
    expect(res.body.ingredientData.name).toBe('all-purpose flour')
  })

  // ── Price provenance passthrough ────────────────────────────────────────────────
  //
  // The parser reports how it arrived at a price. Keeping only `cents` made a
  // density guess render with the same authority as a measured number, so the
  // UI can now tell them apart.

  it('carries priceBasis/priceConfidence through for a density-estimated price', async () => {
    const res = await request(app)
      .post('/api/ingredients/parse')
      .set(AUTH_HEADER)
      .send({ ingredientString: '2 cups flour' })
    expect(res.body.ingredientData).toMatchObject({
      priceBasis: 'gram',
      priceConfidence: 'low',
    })
  })

  it('marks an exact mass conversion high-confidence', async () => {
    ingredientParser.mockResolvedValue({
      ...V2_RESULT,
      data: {
        ...V2_RESULT.data,
        price: { cents: 40, basis: 'gram', grams: 200, perGramCents: 0.2, confidence: 'high' },
      },
    })
    const res = await request(app)
      .post('/api/ingredients/parse')
      .set(AUTH_HEADER)
      .send({ ingredientString: '200 g flour' })
    expect(res.body.ingredientData).toMatchObject({
      totalPriceUSACents: 40,
      priceBasis: 'gram',
      priceConfidence: 'high',
    })
  })

  it('omits the provenance fields along with the price when there is none', async () => {
    ingredientParser.mockResolvedValue({
      ...V2_RESULT,
      data: { ...V2_RESULT.data, price: null },
    })
    const res = await request(app)
      .post('/api/ingredients/parse')
      .set(AUTH_HEADER)
      .send({ ingredientString: '2 cups parsley' })
    expect(res.body.ingredientData).not.toHaveProperty('priceBasis')
    expect(res.body.ingredientData).not.toHaveProperty('priceConfidence')
  })

  it('omits imagePath when the ingredient has no image', async () => {
    ingredientParser.mockResolvedValue({
      ...V2_RESULT,
      data: { ...V2_RESULT.data, image: null },
    })
    const res = await request(app)
      .post('/api/ingredients/parse')
      .set(AUTH_HEADER)
      .send({ ingredientString: '2 cups flour' })
    expect(res.body.ingredientData).not.toHaveProperty('imagePath')
  })

  // ── Clean miss / error handling ────────────────────────────────────────────────

  it('returns 200 with ingredientData: null on a clean lookup miss (data: null)', async () => {
    ingredientParser.mockResolvedValue({ parsed: V2_RESULT.parsed, data: null })
    const res = await request(app)
      .post('/api/ingredients/parse')
      .set(AUTH_HEADER)
      .send({ ingredientString: 'zzqxnonexistent' })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ ingredientData: null })
  })

  it('returns a generic 500 (not the raw error) when ingredientParser throws', async () => {
    ingredientParser.mockRejectedValue(new Error('proxy exploded'))
    const res = await request(app)
      .post('/api/ingredients/parse')
      .set(AUTH_HEADER)
      .send({ ingredientString: '2 cups flour' })
    expect(res.status).toBe(500)
    // Body is generic; the real message ('proxy exploded') is logged, not echoed.
    expect(res.body).toHaveProperty('error', 'Internal server error')
  })
})

describe('ingredient lookup timeout', () => {
  const { withTimeout } = require('../routes/ingredients')

  it('rejects once the lookup takes longer than the limit', async () => {
    const never = new Promise(() => {})
    await expect(withTimeout(never, 20)).rejects.toThrow('timed out after 20ms')
  })

  it('passes a fast lookup through unchanged', async () => {
    await expect(withTimeout(Promise.resolve(V2_RESULT), 1000)).resolves.toBe(V2_RESULT)
  })
})
