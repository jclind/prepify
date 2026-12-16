/**
 * Text moderation foundation (util/textModeration + util/moderationBlocklist).
 * Pure-unit: no DB, no app; fetch is stubbed per-test.
 */

const { moderateText } = require('../util/textModeration')
const { checkBlocklist, normalizeToken } = require('../util/moderationBlocklist')

const realFetch = global.fetch

function mockModeration({ flagged = false, categories = {}, category_scores = {} }) {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ results: [{ flagged, categories, category_scores }] }),
  })
}

beforeEach(() => {
  process.env.OPENAI_API_KEY = 'test-key'
  delete process.env.MODERATION_ENABLED
  delete process.env.MODERATION_HIGH_THRESHOLD
  delete process.env.MODERATION_MEDIUM_THRESHOLD
})

afterEach(() => {
  global.fetch = realFetch
  jest.restoreAllMocks()
  delete process.env.MODERATION_ENABLED
  delete process.env.MODERATION_HIGH_THRESHOLD
  delete process.env.MODERATION_MEDIUM_THRESHOLD
})

afterAll(() => {
  delete process.env.OPENAI_API_KEY
})

describe('moderationBlocklist.checkBlocklist', () => {
  it('catches exact and leetspeak/obfuscated slurs', () => {
    expect(checkBlocklist('you are a bitch', 'review')).toMatchObject({ kind: 'slur' })
    expect(checkBlocklist('f4ggot', 'review')).toMatchObject({ kind: 'slur' })
    expect(checkBlocklist('sh1t', 'review')).toMatchObject({ kind: 'slur' })
    expect(normalizeToken('Fuuuck')).toBe('fuck')
  })

  it('is Scunthorpe-safe and allows real surnames while blocking non-allowlisted compounds', () => {
    expect(checkBlocklist('Scunthorpe assistant classic recipe', 'recipe.title')).toBeNull()
    expect(checkBlocklist('shitake mushroom stir fry', 'recipe.title')).toBeNull()
    expect(checkBlocklist('coat the pan with fire retardant', 'recipe.description')).toBeNull()
    expect(checkBlocklist('Scunthorpe', 'username')).toBeNull()
    for (const surname of ['Yamashita', 'Kinoshita', 'Matsushita', 'Slutsky']) {
      expect(checkBlocklist(`Ken ${surname}`, 'displayName')).toBeNull()
      expect(checkBlocklist(surname.toLowerCase(), 'username')).toBeNull()
    }
    expect(checkBlocklist('yamashitlord', 'username')).toMatchObject({ kind: 'slur' })
    expect(checkBlocklist('slutskyx', 'username')).toMatchObject({ kind: 'slur' })
  })

  it('catches hard-slur substrings everywhere, but soft concatenated slurs on identity fields only', () => {
    expect(checkBlocklist('what a niggerlover', 'review')).toMatchObject({ kind: 'slur' })
    expect(checkBlocklist('xXcuntXx', 'recipe.title')).toMatchObject({ kind: 'slur' })
    expect(checkBlocklist('shitfuck', 'username')).toMatchObject({ kind: 'slur' })
    expect(checkBlocklist('shitlord', 'displayName')).toMatchObject({ kind: 'slur' })
    expect(checkBlocklist('this shitfuck of a day', 'review')).toBeNull()
  })

  it('defeats letter-spacing evasion', () => {
    expect(checkBlocklist('s h i t', 'username')).toMatchObject({ kind: 'slur' })
    expect(checkBlocklist('n i g g e r', 'review')).toMatchObject({ kind: 'slur' })
    expect(checkBlocklist('you f.u.c.k', 'review')).toMatchObject({ kind: 'slur' })
  })

  it('defeats Cyrillic/fullwidth homoglyphs and invisible format characters without false-positives', () => {
    // Cyrillic 'с' (U+0441), fullwidth Latin, zero-width / soft-hyphen / BOM
    expect(checkBlocklist('fuсk you', 'review')).toMatchObject({ kind: 'slur' })
    expect(checkBlocklist('ｓｈｉｔ happens', 'review')).toMatchObject({ kind: 'slur' })
    expect(checkBlocklist('fu\u200Bck you', 'review')).toMatchObject({ kind: 'slur' })
    expect(checkBlocklist('bit\u00ADch', 'review')).toMatchObject({ kind: 'slur' })
    expect(checkBlocklist('fuck\u200Byou', 'review')).toMatchObject({ kind: 'slur' })
    // Legitimate Cyrillic, Persian ZWNJ, and ZWJ emoji stay clean
    expect(checkBlocklist('Классический рецепт борща', 'recipe.title')).toBeNull()
    expect(checkBlocklist('نیک\u200Cنام', 'displayName')).toBeNull()
    expect(checkBlocklist('Ana \u{1F469}\u200D\u{1F373}', 'displayName')).toBeNull()
  })

  it('catches split fragments on identity fields without joining prose or ordinary display names', () => {
    expect(checkBlocklist('fu.ck', 'username')).toMatchObject({ kind: 'slur' })
    expect(checkBlocklist('Fu Ck', 'displayName')).toMatchObject({ kind: 'slur' })
    expect(checkBlocklist('Sh 1t', 'displayName')).toMatchObject({ kind: 'slur' })
    expect(checkBlocklist('a little fu ck around', 'review')).toBeNull()
    expect(checkBlocklist('Pierre Tardieu', 'displayName')).toBeNull()
    expect(checkBlocklist('shi.tao', 'username')).toBeNull()
  })

  it('applies URL/domain spam rules only to identity fields', () => {
    expect(checkBlocklist('visit www.spam.com', 'username')).toMatchObject({ kind: 'spam' })
    expect(checkBlocklist('spam\u200B.com', 'displayName')).toMatchObject({ kind: 'spam' })
    expect(checkBlocklist('adapted from www.spam.com', 'recipe.description')).toBeNull()
  })
})

describe('moderateText — gating', () => {
  it('disables API when OPENAI_API_KEY is absent while keeping blocklist active', async () => {
    delete process.env.OPENAI_API_KEY
    global.fetch = jest.fn()
    expect(await moderateText('a perfectly normal sentence', 'review')).toMatchObject({
      allowed: true,
      severity: 'clean',
      source: 'disabled',
    })
    expect(await moderateText('total bitch move', 'review')).toMatchObject({
      allowed: false,
      severity: 'high',
      source: 'blocklist',
    })
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('MODERATION_ENABLED=false disables API while keeping blocklist active', async () => {
    process.env.MODERATION_ENABLED = 'false'
    global.fetch = jest.fn()
    expect(await moderateText('a perfectly normal sentence', 'review')).toMatchObject({
      allowed: true,
      severity: 'clean',
      source: 'disabled',
    })
    expect(await moderateText('total bitch move', 'review')).toMatchObject({
      allowed: false,
      severity: 'high',
      source: 'blocklist',
    })
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('treats empty/blank text as clean without calling the API', async () => {
    global.fetch = jest.fn()
    expect(await moderateText('', 'bio')).toMatchObject({ allowed: true, severity: 'clean' })
    expect(await moderateText('   ', 'bio')).toMatchObject({ allowed: true, severity: 'clean' })
    expect(global.fetch).not.toHaveBeenCalled()
  })
})

describe('moderateText — OpenAI grading', () => {
  it('grades high, medium (including flagged with no scores), and clean scores', async () => {
    mockModeration({ flagged: true, category_scores: { hate: 0.97 } })
    expect(await moderateText('borderline content', 'review')).toMatchObject({
      allowed: false,
      severity: 'high',
      source: 'openai',
    })

    mockModeration({ flagged: true, category_scores: { harassment: 0.6 } })
    expect(await moderateText('borderline content', 'recipe.description')).toMatchObject({
      allowed: false,
      severity: 'medium',
      source: 'openai',
    })

    mockModeration({ flagged: true, category_scores: {} })
    expect(await moderateText('borderline content', 'recipe.description')).toMatchObject({
      severity: 'medium',
      category: 'flagged',
      reason: 'openai:flagged:0.00',
    })

    mockModeration({ flagged: false, category_scores: { harassment: 0.01 } })
    expect(await moderateText('a wholesome lasagna recipe', 'recipe.description')).toMatchObject({
      allowed: true,
      severity: 'clean',
      source: 'openai',
    })
  })

  it('treats sexual/minors as high regardless of score', async () => {
    mockModeration({ flagged: true, categories: { 'sexual/minors': true }, category_scores: { 'sexual/minors': 0.2 } })
    expect(await moderateText('borderline content', 'review')).toMatchObject({
      severity: 'high',
      category: 'sexual/minors',
    })
  })

  it('respects env-tuned high and medium thresholds', async () => {
    process.env.MODERATION_HIGH_THRESHOLD = '0.5'
    mockModeration({ flagged: true, category_scores: { hate: 0.55 } })
    expect((await moderateText('borderline content', 'review')).severity).toBe('high')

    delete process.env.MODERATION_HIGH_THRESHOLD
    process.env.MODERATION_MEDIUM_THRESHOLD = '0.3'
    mockModeration({ flagged: false, category_scores: { harassment: 0.35 } })
    expect((await moderateText('borderline content', 'review')).severity).toBe('medium')
  })
})

describe('moderateText — fail-open', () => {
  it('returns clean when the API call rejects or returns non-2xx', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {})

    global.fetch = jest.fn().mockRejectedValue(new Error('network down'))
    expect(await moderateText('a perfectly normal sentence', 'review')).toMatchObject({
      allowed: true,
      severity: 'clean',
      source: 'error',
    })

    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) })
    expect(await moderateText('a perfectly normal sentence', 'review')).toMatchObject({
      allowed: true,
      severity: 'clean',
      source: 'error',
    })
  })
})
