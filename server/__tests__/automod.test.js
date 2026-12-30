/**
 * util/automod — text gathering on real client payload shapes, report-gated
 * hold safety (fail-open + admin-takedown preservation), and raw-content
 * scrubbing in audit records.
 */

const { ObjectId } = require('mongodb')
const { getDB } = require('../db')
const { gatherRecipeText, holdRecipeForReview, auditContentBlock } = require('../util/automod')

const parsedIngredient = (originalIngredientString, ingredient) => ({
  parsedIngredient: {
    quantity: 2,
    unit: 'cups',
    unitPlural: 'cups',
    symbol: null,
    ingredient,
    originalIngredientString,
    minQty: 2,
    maxQty: null,
    comment: null,
  },
  ingredientData: { name: ingredient },
  id: 'ing-id',
})

describe('gatherRecipeText — real client payload shapes', () => {
  it('gathers a full mixed recipe (title, description, parsed ingredients, labels, steps)', () => {
    const blob = gatherRecipeText({
      title: 'Title TOK1',
      description: 'Description TOK2',
      ingredients: [
        { label: 'Section TOK3', id: 'l1' },
        parsedIngredient('1 tbsp TOK4 oil', 'oil'),
      ],
      instructions: [
        { label: 'Steps TOK5', id: 'l2' },
        { content: 'Heat TOK6 gently', index: 0, id: 's1' },
      ],
    })
    for (const tok of ['TOK1', 'TOK2', 'TOK3', 'TOK4', 'TOK5', 'TOK6']) {
      expect(blob).toContain(tok)
    }
  })

  // The recipe page shows each of these, so each has to reach moderation.
  it.each(['originalIngredientString', 'ingredient', 'comment', 'unit', 'unitPlural'])(
    'gathers parsedIngredient.%s',
    (field) => {
      const row = { id: 'i1', parsedIngredient: { [field]: 'SLURWORD' } }
      expect(gatherRecipeText({ title: 'T', ingredients: [row] })).toContain('SLURWORD')
    }
  )

  it('is defensive against empty/missing arrays and null rows', () => {
    expect(gatherRecipeText({})).toBe('')
    expect(gatherRecipeText({ title: 'Only Title' })).toBe('Only Title')
    expect(
      gatherRecipeText({ title: 'T', ingredients: [null], instructions: [null] })
    ).toBe('T')
  })
})

describe('holdRecipeForReview — report-gated hold', () => {
  const VERDICT = { severity: 'medium', reason: 'openai:harassment:0.60', category: 'harassment', source: 'openai' }

  it('does NOT hide the recipe when the report write fails (fail-open) and returns false', async () => {
    const recipeCalls = []
    const db = {
      collection: (name) => ({
        updateOne: name === 'reports'
          ? async () => { throw new Error('mongo down') }
          : async (...args) => { recipeCalls.push(args); return { acknowledged: true, matchedCount: 1 } },
        insertOne: async () => ({ acknowledged: true }),
      }),
    }
    const held = await holdRecipeForReview(db, { recipeId: 'rec-2', title: 'T', verdict: VERDICT })
    expect(held).toBe(false)
    expect(recipeCalls).toHaveLength(0)
  })

  // CR-11: an admin takedown landing while moderation is in flight must survive the hold write.
  describe.each(['hidden', 'unpublished'])('when an admin set status %s before the hold write', (takedown) => {
    afterEach(async () => {
      const db = getDB()
      await Promise.all(['recipes', 'reports', 'auditLog'].map((c) => db.collection(c).deleteMany({})))
    })

    it('keeps the takedown, returns false, and records no autohold', async () => {
      const db = getDB()
      const _id = new ObjectId()
      await db.collection('recipes').insertOne({ _id, title: 'T', status: takedown })

      const held = await holdRecipeForReview(db, { recipeId: String(_id), title: 'T', verdict: VERDICT })

      expect(held).toBe(false)
      expect((await db.collection('recipes').findOne({ _id })).status).toBe(takedown)
      expect(await db.collection('auditLog').countDocuments({ action: 'recipe.autohold' })).toBe(0)
    })
  })
})

describe('auditContentBlock — no raw content stored', () => {
  it('stores NO raw content — never the verdict.reason (which embeds the matched term) or the text', async () => {
    const inserts = []
    const db = {
      collection: (name) =>
        name === 'usernames'
          ? { findOne: async () => ({ username: 'baduser' }) }
          : { insertOne: async (doc) => { inserts.push(doc); return { acknowledged: true } } },
    }
    const verdict = { allowed: false, severity: 'high', reason: 'blocklist:slur:SLURWORD', category: 'slur', source: 'blocklist' }
    await auditContentBlock(db, { uid: 'uid-1', surface: 'username', verdict })
    const serialized = JSON.stringify(inserts[0])
    expect(serialized).not.toContain('SLURWORD')
    expect(serialized).not.toContain('blocklist:slur:')
    expect(inserts[0].reason).toBeFalsy()
  })
})
