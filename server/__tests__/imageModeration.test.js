/**
 * P2 — image moderation foundation (util/imageModeration).
 *
 * Pure-unit: no DB, no app. `fetch` is replaced per-test so the Vision layer is
 * exercised without a network call.
 */

const { moderateImage } = require('../util/imageModeration')

const realFetch = global.fetch
const URL = 'https://firebasestorage.googleapis.com/v0/b/x/o/recipeImages%2Fp.jpg?alt=media&token=t'

function mockSafeSearch(annotation) {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ responses: [{ safeSearchAnnotation: annotation }] }),
  })
}

beforeEach(() => {
  process.env.GOOGLE_VISION_API_KEY = 'test-key'
  delete process.env.MODERATION_ENABLED
  delete process.env.MODERATION_IMAGE_HIGH
  delete process.env.MODERATION_IMAGE_MEDIUM
})

afterEach(() => {
  global.fetch = realFetch
  jest.restoreAllMocks()
})

afterAll(() => {
  delete process.env.GOOGLE_VISION_API_KEY
})

describe('imageModeration — env gating & input validation', () => {
  it('no-ops to a CLEAN/allowed verdict when no key is set (never calls Vision)', async () => {
    delete process.env.GOOGLE_VISION_API_KEY
    global.fetch = jest.fn()
    const v = await moderateImage(URL, 'recipe.image')
    expect(v).toMatchObject({ allowed: true, severity: 'clean', source: 'disabled' })
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('fails CLOSED on a non-string value instead of calling it empty', async () => {
    global.fetch = jest.fn()
    for (const value of [[URL], { url: URL }, 42]) {
      const v = await moderateImage(value, 'recipe.image')
      expect(v.allowed).toBe(false)
      expect(v.severity).toBe('medium')
      expect(v.source).toBe('error')
    }
    expect(global.fetch).not.toHaveBeenCalled()
  })
})

describe('imageModeration — grading', () => {
  it('grades adult and violence VERY_LIKELY as HIGH (block)', async () => {
    mockSafeSearch({ adult: 'VERY_LIKELY', violence: 'UNLIKELY', racy: 'POSSIBLE' })
    const adult = await moderateImage(URL, 'recipe.image')
    expect(adult).toMatchObject({ allowed: false, severity: 'high', category: 'adult', source: 'vision' })
    expect(adult.reason).toBe('vision:adult:VERY_LIKELY')

    mockSafeSearch({ adult: 'UNLIKELY', violence: 'VERY_LIKELY', racy: 'UNLIKELY' })
    const violence = await moderateImage(URL)
    expect(violence).toMatchObject({ allowed: false, severity: 'high', category: 'violence' })
  })

  it('grades adult LIKELY (below high) as MEDIUM (hold)', async () => {
    mockSafeSearch({ adult: 'LIKELY', violence: 'UNLIKELY', racy: 'UNLIKELY' })
    const v = await moderateImage(URL)
    expect(v).toMatchObject({ allowed: false, severity: 'medium', category: 'adult' })
  })

  it('racy only ever contributes MEDIUM, and only at VERY_LIKELY', async () => {
    mockSafeSearch({ adult: 'UNLIKELY', violence: 'UNLIKELY', racy: 'VERY_LIKELY' })
    expect((await moderateImage(URL)).severity).toBe('medium')

    mockSafeSearch({ adult: 'UNLIKELY', violence: 'UNLIKELY', racy: 'LIKELY' })
    expect((await moderateImage(URL)).severity).toBe('clean')
  })

  it('grades an all-clear image as CLEAN/allowed', async () => {
    mockSafeSearch({ adult: 'VERY_UNLIKELY', violence: 'UNLIKELY', racy: 'POSSIBLE' })
    const v = await moderateImage(URL)
    expect(v).toMatchObject({ allowed: true, severity: 'clean', reason: null })
  })
})

describe('imageModeration — fail CLOSED', () => {
  it('fails closed on a network throw or non-2xx HTTP response', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('network down'))
    const thrown = await moderateImage(URL, 'recipe.image')
    expect(thrown).toMatchObject({ allowed: false, severity: 'medium', category: 'unscanned', source: 'error' })

    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({}) })
    const httpErr = await moderateImage(URL)
    expect(httpErr).toMatchObject({ allowed: false, severity: 'medium', source: 'error' })
  })

  it('fails closed on a Vision per-image error or empty annotation', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ responses: [{ error: { code: 3, message: 'Bad image data' } }] }),
    })
    const visionErr = await moderateImage(URL)
    expect(visionErr).toMatchObject({ allowed: false, severity: 'medium', source: 'error' })

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ responses: [{}] }),
    })
    const empty = await moderateImage(URL)
    expect(empty).toMatchObject({ allowed: false, severity: 'medium', source: 'error' })
  })
})
