/**
 * Test runner: Jest (not Vitest)
 * Server tests use Jest + supertest. How lines turn into numbers is covered in
 * nutritionFacts.test.js; this is the route around it.
 */

const request = require('supertest')
const app = require('../app')
const { MAX_INGREDIENTS, INGREDIENT_MAX_LENGTH } = require('../util/recipeLimits')

const post = body =>
  request(app)
    .post('/api/nutrition/details')
    .set({ Authorization: 'Bearer fake-test-token' })
    .send(body)

describe('POST /api/nutrition/details', () => {
  let warn
  beforeEach(() => {
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => warn.mockRestore())

  it('rejects request with no auth token (401)', async () => {
    const res = await request(app)
      .post('/api/nutrition/details')
      .send({ ingr: ['2 cups flour'] })
    expect(res.status).toBe(401)
  })

  it.each([
    ['no ingr', {}],
    ['an empty list', { ingr: [] }],
    ['a line that is not text', { ingr: ['2 cups flour', 42] }],
    ['too many lines', { ingr: Array.from({ length: MAX_INGREDIENTS + 1 }, () => '1 cup flour') }],
    ['a line that is too long', { ingr: ['x'.repeat(INGREDIENT_MAX_LENGTH + 1)] }],
  ])('returns 400 for %s', async (_case, body) => {
    const res = await post(body)
    expect(res.status).toBe(400)
    expect(res.body).toHaveProperty('error')
  })

  it('answers with the facts, and how many lines they count', async () => {
    const res = await post({ ingr: ['200 grams sugar', '100 grams butter', '1 box brownie mix'] })
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ source: 'USDA', calories: 1491, lines: 3, counted: 2 })
    // The name goes to the log, for the catalog, and never into a saved recipe.
    expect(JSON.stringify(res.body)).not.toContain('brownie')
    expect(warn.mock.calls[0].join(' ')).toContain('brownie mix')
  })

  it('answers null when it knows too little of the recipe', async () => {
    const res = await post({ ingr: ['1 box brownie mix', '2 cups water'] })
    expect(res.status).toBe(200)
    expect(res.body).toBeNull()
  })
})
