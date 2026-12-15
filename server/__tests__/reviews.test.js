/**
 * Auth approach
 * ─────────────
 * server/__mocks__/firebase-admin/auth.js is the automatic mock. Its getAuth is
 * a jest.fn() whose default implementation returns { verifyIdToken } resolving
 * to { uid: 'test-uid' }.
 *
 * Tests that need a DIFFERENT uid (non-author 403 cases) call asUser(uid),
 * which swaps the implementation for the REST OF THE TEST; the shared
 * beforeEach restores the TEST_UID default before the next test. Deliberately
 * NOT mockReturnValueOnce: a one-shot override is consumed by whichever
 * getAuth() call happens to come next, so a stray async call (e.g. leaked
 * fire-and-forget audit/email work from an earlier test) could eat it and
 * shift the identity onto the wrong request — a real, load-dependent flake.
 *
 * Why beforeEach instead of beforeAll for seeding:
 * setupFilesAfterEnv registers setup.js's connectDB as a top-level beforeAll.
 * A test file's own top-level beforeAll is registered at the same scope and
 * can race with it. beforeEach is guaranteed to fire AFTER all beforeAlls have
 * settled, so getDB() is safe to call there.
 */

const request = require('supertest')
const app = require('../app')
const { getDB } = require('../db')
const { getAuth } = require('firebase-admin/auth')
const { seedRating } = require('./helpers/seed')

const TEST_UID = 'test-uid'
const TEST_USERNAME = 'testuser'
const OTHER_UID = 'other-uid'
const OTHER_USERNAME = 'otheruser'
const RECIPE_ID = 'recipe-rev-001'
const AUTH_HEADER = { Authorization: 'Bearer fake-test-token' }

// Authenticate as `uid` for the rest of the current test (see header comment).
const asUser = uid => {
  getAuth.mockImplementation(() => ({
    verifyIdToken: jest.fn().mockResolvedValue({ uid }),
  }))
}

// ─── Shared setup/teardown ────────────────────────────────────────────────────
// Seed shared fixtures and reset auth mock before every test.
// Using beforeEach (not beforeAll) so DB is guaranteed to be connected first.

beforeEach(async () => {
  const db = getDB()
  await db.collection('usernames').insertMany([
    { _id: TEST_UID, username: TEST_USERNAME, username_lower: TEST_USERNAME.toLowerCase() },
    { _id: OTHER_UID, username: OTHER_USERNAME, username_lower: OTHER_USERNAME.toLowerCase() },
  ])
  await db.collection('recipes').insertOne({
    _id: RECIPE_ID,
    title: 'Review Test Recipe',
    recipeImage: 'https://example.com/review-test.jpg',
    rating: { rateCount: 0, rateValue: 0 },
  })
  // Reset to default: verifyToken resolves req.uid = TEST_UID.
  getAuth.mockReset()
  getAuth.mockImplementation(() => ({
    verifyIdToken: jest.fn().mockResolvedValue({ uid: TEST_UID }),
  }))
})

afterEach(async () => {
  const db = getDB()
  await Promise.all([
    db.collection('usernames').deleteMany({}),
    db.collection('recipes').deleteMany({}),
    db.collection('ratings').deleteMany({}),
  ])
})

// ─── POST /addRating ───────────────────────────────────────────────────────────

describe('POST /addRating', () => {
  it('rejects request with no auth token (401)', async () => {
    const res = await request(app).post(`/api/addRating?recipeId=${RECIPE_ID}&rating=4`)
    expect(res.status).toBe(401)
  })

  it('rejects non-numeric rating (400)', async () => {
    const res = await request(app)
      .post(`/api/addRating?recipeId=${RECIPE_ID}&rating=abc`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(400)
    expect(res.body.error).toBe('Invalid rating')
  })

  it('rejects rating above 5 (400)', async () => {
    const res = await request(app)
      .post(`/api/addRating?recipeId=${RECIPE_ID}&rating=6`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/between 1 and 5/)
  })

  it('rejects rating below 1 (400)', async () => {
    const res = await request(app)
      .post(`/api/addRating?recipeId=${RECIPE_ID}&rating=0`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/between 1 and 5/)
  })

  it('accepts a valid rating and updates the recipe rating stats', async () => {
    const res = await request(app)
      .post(`/api/addRating?recipeId=${RECIPE_ID}&rating=4`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ rated: true })

    const db = getDB()
    const recipe = await db.collection('recipes').findOne({ _id: RECIPE_ID })
    expect(recipe.rating.rateCount).toBe(1)
    expect(recipe.rating.rateValue).toBe(4)
  })

  // Audit §4 item 8: a review-only doc (rating: null) on the same recipe must be
  // excluded from the recompute — otherwise parseFloat(null) → NaN poisons the
  // whole average. The aggregate counts only the genuinely-rated doc.
  it('does not let a review-only (rating: null) doc poison the recipe average', async () => {
    const db = getDB()
    await seedRating({
      username: OTHER_USERNAME,
      recipeId: RECIPE_ID,
      rating: null,
      reviewText: 'Review with no star rating',
      ratingLastUpdated: '',
    })

    const res = await request(app)
      .post(`/api/addRating?recipeId=${RECIPE_ID}&rating=4`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(200)

    const recipe = await db.collection('recipes').findOne({ _id: RECIPE_ID })
    expect(recipe.rating.rateCount).toBe(1)
    expect(recipe.rating.rateValue).toBe(4)
    expect(Number.isNaN(recipe.rating.rateValue)).toBe(false)
  })

  // Same-user re-rate is an upsert on the unique (userId, recipeId) key: the
  // second rating replaces the first — one doc, and the aggregate counts the
  // user once at the new value. Pins routes/reviews.js:74-91 + util/recipeRating.
  it('re-rating replaces the previous rating (one doc, aggregate counts the user once)', async () => {
    const first = await request(app)
      .post(`/api/addRating?recipeId=${RECIPE_ID}&rating=4`)
      .set(AUTH_HEADER)
    expect(first.status).toBe(200)
    const second = await request(app)
      .post(`/api/addRating?recipeId=${RECIPE_ID}&rating=5`)
      .set(AUTH_HEADER)
    expect(second.status).toBe(200)

    const db = getDB()
    const docs = await db
      .collection('ratings')
      .find({ userId: TEST_UID, recipeId: RECIPE_ID })
      .toArray()
    expect(docs).toHaveLength(1)
    expect(docs[0].rating).toBe(5)

    const recipe = await db.collection('recipes').findOne({ _id: RECIPE_ID })
    expect(recipe.rating.rateCount).toBe(1)
    expect(recipe.rating.rateValue).toBe(5)
    expect(recipe.rating.breakdown[4]).toBe(0)
    expect(recipe.rating.breakdown[5]).toBe(1)
  })

  // Mirror of newReview's review-first $setOnInsert test (rating defaulted to
  // null): a rating-first insert must default the review fields so every ratings
  // doc has the consistent shape getReviews expects.
  it('defaults the review fields on a rating-first upsert ($setOnInsert)', async () => {
    const res = await request(app)
      .post(`/api/addRating?recipeId=${RECIPE_ID}&rating=4`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(200)

    const stored = await getDB()
      .collection('ratings')
      .findOne({ userId: TEST_UID, recipeId: RECIPE_ID })
    expect(stored).toHaveProperty('reviewText', '')
    expect(stored).toHaveProperty('reviewCreatedAt', '')
    expect(stored).toHaveProperty('reviewLastUpdated', '')
    expect(stored.username).toBe(TEST_USERNAME)
  })

  // Bug 2 regression: adding a 5-star can never LOWER a correctly-stored
  // average. Seed an existing 4-star from another user, then add a 5 → the
  // aggregate must rise to 4.5 (count 2), proving the recompute math is sound.
  it('adding a 5-star raises (never lowers) the average', async () => {
    const db = getDB()
    await seedRating({
      userId: OTHER_UID,
      username: OTHER_USERNAME,
      recipeId: RECIPE_ID,
      rating: 4,
      reviewText: '',
      ratingLastUpdated: new Date(),
    })

    const res = await request(app)
      .post(`/api/addRating?recipeId=${RECIPE_ID}&rating=5`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(200)

    const recipe = await db.collection('recipes').findOne({ _id: RECIPE_ID })
    expect(recipe.rating.rateCount).toBe(2)
    expect(recipe.rating.rateValue).toBe(4.5)
    expect(recipe.rating.rateValue).toBeGreaterThanOrEqual(4)
  })
})

// ─── Audit M2: rating/review target must exist, be visible, and not be self ─────
// addRating + newReview previously never loaded the recipe they wrote against, so
// they accepted ghost/hidden targets and let an author rate their OWN recipe.

describe('addRating / newReview — target recipe validation (audit M2)', () => {
  const SELF_RECIPE = 'recipe-self-001'
  const HIDDEN_RECIPE = 'recipe-hidden-001'
  beforeEach(async () => {
    const db = getDB()
    // A recipe the TEST_UID caller owns (self-rating target) and a soft-hidden one.
    await db.collection('recipes').insertMany([
      { _id: SELF_RECIPE, userId: TEST_UID, title: 'My Own Recipe', rating: { rateCount: 0, rateValue: 0 } },
      { _id: HIDDEN_RECIPE, userId: OTHER_UID, status: 'hidden', title: 'Hidden Recipe', rating: { rateCount: 0, rateValue: 0 } },
    ])
  })

  it('addRating on a NONEXISTENT recipe → 404 (no rating written)', async () => {
    const res = await request(app)
      .post('/api/addRating?recipeId=ghost-recipe-xyz&rating=5')
      .set(AUTH_HEADER)
    expect(res.status).toBe(404)
    expect(await getDB().collection('ratings').countDocuments({ recipeId: 'ghost-recipe-xyz' })).toBe(0)
  })

  it('addRating on a HIDDEN recipe → 404', async () => {
    const res = await request(app)
      .post(`/api/addRating?recipeId=${HIDDEN_RECIPE}&rating=5`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(404)
  })

  it('addRating on the caller’s OWN recipe → 403 (no self-rating)', async () => {
    const res = await request(app)
      .post(`/api/addRating?recipeId=${SELF_RECIPE}&rating=5`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(403)
    expect(res.body.error).toMatch(/your own recipe/i)
    expect(await getDB().collection('ratings').countDocuments({ recipeId: SELF_RECIPE })).toBe(0)
  })

  it('newReview on a NONEXISTENT recipe → 404 (no review written, no XP farming)', async () => {
    const res = await request(app)
      .post('/api/newReview')
      .set(AUTH_HEADER)
      .send({ recipeId: 'ghost-recipe-xyz', reviewText: 'nice' })
    expect(res.status).toBe(404)
    expect(await getDB().collection('ratings').countDocuments({ recipeId: 'ghost-recipe-xyz' })).toBe(0)
  })

  it('newReview on the caller’s OWN recipe → 403', async () => {
    const res = await request(app)
      .post('/api/newReview')
      .set(AUTH_HEADER)
      .send({ recipeId: SELF_RECIPE, reviewText: 'best recipe ever' })
    expect(res.status).toBe(403)
    expect(res.body.error).toMatch(/your own recipe/i)
  })

  it('CONTROL: a valid rating on someone else’s visible recipe still succeeds', async () => {
    // RECIPE_ID (seeded in the shared beforeEach) has no author uid, so it isn't
    // the caller's own recipe and is publicly visible.
    const res = await request(app)
      .post(`/api/addRating?recipeId=${RECIPE_ID}&rating=4`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ rated: true })
  })
})

// ─── POST /editReview ──────────────────────────────────────────────────────────

describe('POST /editReview', () => {
  beforeEach(async () => {
    const db = getDB()
    await db.collection('ratings').insertOne({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 4,
      reviewText: 'Original review text',
      reviewCreatedAt: '1000',
      reviewLastUpdated: '1000',
    })
  })

  it('rejects request with no auth token (401)', async () => {
    const res = await request(app).post(`/api/editReview?recipeId=${RECIPE_ID}&text=Modified`)
    expect(res.status).toBe(401)
  })

  it('returns 404 for a non-author (no doc for their uid, not a 403)', async () => {
    // verifyToken resolves other-uid → filter is {userId: req.uid, recipeId} →
    // a non-author can never match → matchedCount 0. That's purely "no such
    // doc for this uid" — not-found, not a permissions failure — so it's a 404
    // like /removeRating's identical case, not a 403.
    asUser(OTHER_UID)

    const res = await request(app)
      .post(`/api/editReview?recipeId=${RECIPE_ID}&text=Modified`)
      .set(AUTH_HEADER)

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'Review not found' })
  })

  it('allows the author to edit their own review', async () => {
    const res = await request(app)
      .post(`/api/editReview?recipeId=${RECIPE_ID}&text=Updated+review`)
      .set(AUTH_HEADER)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ edited: true })

    const db = getDB()
    const doc = await db
      .collection('ratings')
      .findOne({ username: TEST_USERNAME, recipeId: RECIPE_ID })
    expect(doc.reviewText).toBe('Updated review')
    // V5 cutover: an edit stamps a numeric epoch-ms reviewLastUpdated.
    expect(doc.reviewLastUpdated).toEqual(expect.any(Number))
  })

  it('accepts the params in a JSON body (the new client transport)', async () => {
    // The body form avoids the query-string corruption of &, #, %, + in review
    // text; verify a body with such characters round-trips intact.
    const tricky = 'Loved it — 100% & then #2 too + more'
    const res = await request(app)
      .post('/api/editReview')
      .set(AUTH_HEADER)
      .send({ recipeId: RECIPE_ID, text: tricky })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ edited: true })

    const doc = await getDB()
      .collection('ratings')
      .findOne({ userId: TEST_UID, recipeId: RECIPE_ID })
    expect(doc.reviewText).toBe(tricky)
  })

  it('prefers the body over the query string when both are present', async () => {
    const res = await request(app)
      .post(`/api/editReview?recipeId=${RECIPE_ID}&text=from-query`)
      .set(AUTH_HEADER)
      .send({ recipeId: RECIPE_ID, text: 'from-body' })

    expect(res.status).toBe(200)
    const doc = await getDB()
      .collection('ratings')
      .findOne({ userId: TEST_UID, recipeId: RECIPE_ID })
    expect(doc.reviewText).toBe('from-body')
  })

  // Audit §4 item 4: edited review text must be bounded too.
  it('rejects edited text longer than 2000 characters (400)', async () => {
    const res = await request(app)
      .post(`/api/editReview?recipeId=${RECIPE_ID}&text=${'x'.repeat(2001)}`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/cannot exceed/)
  })
})

// ─── DELETE /deleteReview ────────────────────────────────────────────────────────

describe('DELETE /deleteReview', () => {
  beforeEach(async () => {
    const db = getDB()
    await db.collection('ratings').insertOne({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 3,
      reviewText: 'Review to be deleted',
      reviewCreatedAt: '1000',
      reviewLastUpdated: '1000',
    })
  })

  it('rejects request with no auth token (401)', async () => {
    const res = await request(app).delete(`/api/deleteReview?recipeId=${RECIPE_ID}`)
    expect(res.status).toBe(401)
  })

  it('returns 404 for a non-author (no doc for their uid, not a 403)', async () => {
    // Keyed by req.uid: a non-author has no doc to match, which is purely
    // "not found" — not a permissions failure — so it's a 404 like
    // /removeRating's identical no-doc case, not a 403.
    asUser(OTHER_UID)

    const res = await request(app)
      .delete(`/api/deleteReview?recipeId=${RECIPE_ID}`)
      .set(AUTH_HEADER)

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'Review not found' })
  })

  it('returns 404 when the user has no rating doc at all for the recipe', async () => {
    await getDB().collection('ratings').deleteMany({ userId: TEST_UID, recipeId: RECIPE_ID })

    const res = await request(app)
      .delete(`/api/deleteReview?recipeId=${RECIPE_ID}`)
      .set(AUTH_HEADER)

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'Review not found' })
  })

  it('allows the author to delete their own review but KEEPS the star rating', async () => {
    const res = await request(app)
      .delete(`/api/deleteReview?recipeId=${RECIPE_ID}`)
      .set(AUTH_HEADER)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ deleted: true })

    const db = getDB()
    const doc = await db
      .collection('ratings')
      .findOne({ username: TEST_USERNAME, recipeId: RECIPE_ID })
    // Review text gone, but the 3-star rating is retained on the doc.
    expect(doc.reviewText).toBe('')
    expect(doc.rating).toBe(3)
  })

  // Orphan cleanup: deleting a review on a doc that has NO star rating must
  // remove the whole doc, not leave one with neither text nor rating.
  it('deletes the whole doc when the review had no rating to keep', async () => {
    const db = getDB()
    // Replace the rated fixture with a review-only doc (rating: null).
    await db.collection('ratings').deleteMany({})
    await seedRating({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: null,
      reviewText: 'Review with no star rating',
      reviewCreatedAt: '1000',
      reviewLastUpdated: '1000',
      ratingLastUpdated: '',
    })

    const res = await request(app)
      .delete(`/api/deleteReview?recipeId=${RECIPE_ID}`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(200)

    const doc = await db
      .collection('ratings')
      .findOne({ userId: TEST_UID, recipeId: RECIPE_ID })
    expect(doc).toBeNull()
  })
})

// ─── DELETE /removeRating ────────────────────────────────────────────────────
// Bug 1: a user can remove just their star rating. The review (if any) is kept;
// a rating-only doc is deleted outright so no orphan lingers; and the recipe
// aggregate is recomputed so the removed star stops counting.

describe('DELETE /removeRating', () => {
  it('rejects request with no auth token (401)', async () => {
    const res = await request(app).delete(`/api/removeRating?recipeId=${RECIPE_ID}`)
    expect(res.status).toBe(401)
  })

  it('returns 400 if recipeId is missing', async () => {
    const res = await request(app).delete('/api/removeRating').set(AUTH_HEADER)
    expect(res.status).toBe(400)
  })

  it('returns 404 when the user has no rating doc for the recipe', async () => {
    const res = await request(app)
      .delete(`/api/removeRating?recipeId=${RECIPE_ID}`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(404)
  })

  it('removes the star rating but KEEPS the review, and recomputes the average', async () => {
    const db = getDB()
    await seedRating({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 5,
      reviewText: 'Loved it',
      reviewCreatedAt: '1000',
      reviewLastUpdated: '1000',
      ratingLastUpdated: new Date(),
    })

    const res = await request(app)
      .delete(`/api/removeRating?recipeId=${RECIPE_ID}`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ removed: true })

    const doc = await db
      .collection('ratings')
      .findOne({ userId: TEST_UID, recipeId: RECIPE_ID })
    // Review survives; the rating is cleared back to the review-only shape.
    expect(doc).not.toBeNull()
    expect(doc.reviewText).toBe('Loved it')
    expect(doc.rating).toBeNull()

    // The recipe aggregate drops the removed star — no ratings now → 0/0.
    const recipe = await db.collection('recipes').findOne({ _id: RECIPE_ID })
    expect(recipe.rating.rateCount).toBe(0)
    expect(recipe.rating.rateValue).toBe(0)
  })

  it('deletes the whole doc when removing a rating-only entry (no review)', async () => {
    const db = getDB()
    await seedRating({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 4,
      reviewText: '',
      ratingLastUpdated: new Date(),
    })

    const res = await request(app)
      .delete(`/api/removeRating?recipeId=${RECIPE_ID}`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(200)

    const doc = await db
      .collection('ratings')
      .findOne({ userId: TEST_UID, recipeId: RECIPE_ID })
    expect(doc).toBeNull()
  })

  it('recomputes the average from the remaining ratings after one is removed', async () => {
    const db = getDB()
    // TEST_UID rated 2, OTHER_UID rated 4 → avg 3. Remove TEST_UID's → avg 4.
    await seedRating({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 2,
      reviewText: '',
      ratingLastUpdated: new Date(),
    })
    await seedRating({
      userId: OTHER_UID,
      username: OTHER_USERNAME,
      recipeId: RECIPE_ID,
      rating: 4,
      reviewText: '',
      ratingLastUpdated: new Date(),
    })

    const res = await request(app)
      .delete(`/api/removeRating?recipeId=${RECIPE_ID}`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(200)

    const recipe = await db.collection('recipes').findOne({ _id: RECIPE_ID })
    expect(recipe.rating.rateCount).toBe(1)
    expect(recipe.rating.rateValue).toBe(4)
  })

  // Removing your own rating is a self-service delete, so it stays allowed even
  // for a suspended/banned account (mirrors /deleteReview — no requireActive).
  it('is allowed for a suspended account (self-service delete)', async () => {
    const db = getDB()
    await db.collection('users').insertOne({ _id: TEST_UID, status: 'suspended' })
    await seedRating({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 4,
      reviewText: '',
      ratingLastUpdated: new Date(),
    })
    try {
      const res = await request(app)
        .delete(`/api/removeRating?recipeId=${RECIPE_ID}`)
        .set(AUTH_HEADER)
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ removed: true })
    } finally {
      await db.collection('users').deleteMany({})
    }
  })
})

// ─── POST /newReview ───────────────────────────────────────────────────────────

describe('POST /newReview', () => {
  it('rejects request with no auth token (401)', async () => {
    const res = await request(app)
      .post('/api/newReview')
      .send({ recipeId: RECIPE_ID, reviewText: 'Great!' })
    expect(res.status).toBe(401)
  })

  it('returns 400 if reviewText is missing from body', async () => {
    const res = await request(app)
      .post('/api/newReview')
      .set(AUTH_HEADER)
      .send({ recipeId: RECIPE_ID })
    expect(res.status).toBe(400)
  })

  it('returns 400 if the user has no username set', async () => {
    asUser('no-username-uid')

    const res = await request(app)
      .post('/api/newReview')
      .set(AUTH_HEADER)
      .send({ recipeId: RECIPE_ID, reviewText: 'Text' })

    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/Username not found/)
  })

  it('creates a new review and returns the saved document', async () => {
    const res = await request(app)
      .post('/api/newReview')
      .set(AUTH_HEADER)
      .send({ recipeId: RECIPE_ID, reviewText: 'Amazing dish!' })

    expect(res.status).toBe(200)
    expect(res.body.reviewText).toBe('Amazing dish!')
    expect(res.body.username).toBe(TEST_USERNAME)
    expect(res.body.recipeId).toBe(RECIPE_ID)
    // V5 cutover: timestamps are numeric epoch-ms, never strings.
    expect(res.body.reviewCreatedAt).toEqual(expect.any(Number))
    expect(res.body.reviewLastUpdated).toEqual(expect.any(Number))
  })

  // Audit §4 item 4: reviewText must be bounded (mirrors DESCRIPTION_MAX_LENGTH).
  it('rejects a review longer than 2000 characters (400)', async () => {
    const res = await request(app)
      .post('/api/newReview')
      .set(AUTH_HEADER)
      .send({ recipeId: RECIPE_ID, reviewText: 'x'.repeat(2001) })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/cannot exceed/)
  })

  // Audit §4 item 8: a review posted before any rating must still produce a
  // ratings doc with a `rating` key (defaulted to null on insert), so the
  // recipe-average recompute never sees an undefined rating → NaN.
  it('defaults rating to null on a review-only upsert', async () => {
    await request(app)
      .post('/api/newReview')
      .set(AUTH_HEADER)
      .send({ recipeId: RECIPE_ID, reviewText: 'Review without a star rating' })

    const db = getDB()
    const stored = await db
      .collection('ratings')
      .findOne({ username: TEST_USERNAME, recipeId: RECIPE_ID })
    expect(stored).toHaveProperty('rating', null)
    expect(stored).toHaveProperty('ratingLastUpdated', '')
  })

  it('updates an existing review entry (upsert)', async () => {
    await seedRating({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 4,
      reviewText: 'Original text',
      reviewCreatedAt: '1000',
      reviewLastUpdated: '1000',
    })

    const res = await request(app)
      .post('/api/newReview')
      .set(AUTH_HEADER)
      .send({ recipeId: RECIPE_ID, reviewText: 'Updated text' })

    expect(res.status).toBe(200)
    expect(res.body.reviewText).toBe('Updated text')
    // V5 cutover: the upsert overwrites the legacy string timestamps with
    // numeric epoch-ms.
    expect(res.body.reviewCreatedAt).toEqual(expect.any(Number))
    expect(res.body.reviewLastUpdated).toEqual(expect.any(Number))
  })

  // Identity is resolved server-side from req.uid → usernames collection.
  // Anything the client puts in body.username must be ignored.
  it('ignores client-supplied username in body and stores token-resolved username', async () => {
    const res = await request(app)
      .post('/api/newReview')
      .set(AUTH_HEADER)
      .send({
        recipeId: RECIPE_ID,
        reviewText: 'Identity spoofing attempt',
        username: OTHER_USERNAME, // attacker tries to write as another user
      })

    expect(res.status).toBe(200)
    expect(res.body.username).toBe(TEST_USERNAME)

    const db = getDB()
    const stored = await db
      .collection('ratings')
      .findOne({ recipeId: RECIPE_ID, reviewText: 'Identity spoofing attempt' })
    expect(stored).not.toBeNull()
    expect(stored.username).toBe(TEST_USERNAME)
    // And no doc was written under the attacker's username
    const spoofed = await db
      .collection('ratings')
      .findOne({ username: OTHER_USERNAME, recipeId: RECIPE_ID })
    expect(spoofed).toBeNull()
  })
})

// CR-17 / AC-16: a taken-down review keeps its doc, so a repost lands on it.
// The author sees the hidden flag but never the moderating admin's uid.
describe('own-review responses drop the admin moderation stamps', () => {
  const seedModerated = () =>
    seedRating({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: null,
      ratingLastUpdated: '',
      reviewText: 'Old text',
      reviewCreatedAt: 1000,
      reviewLastUpdated: 1000,
      moderationHidden: true,
      moderatedBy: 'admin-uid-1',
      moderatedAt: new Date('2026-01-01'),
    })

  it('POST /newReview', async () => {
    await seedModerated()
    const res = await request(app)
      .post('/api/newReview')
      .set(AUTH_HEADER)
      .send({ recipeId: RECIPE_ID, reviewText: 'Reposted text' })

    expect(res.status).toBe(200)
    expect(res.body.reviewText).toBe('Reposted text')
    expect(res.body.moderationHidden).toBe(true)
    expect(res.body).not.toHaveProperty('moderatedBy')
    expect(res.body).not.toHaveProperty('moderatedAt')
  })

  it('GET /checkIfReviewed', async () => {
    await seedModerated()
    const res = await request(app)
      .get(`/api/checkIfReviewed?recipeId=${RECIPE_ID}`)
      .set(AUTH_HEADER)

    expect(res.status).toBe(200)
    expect(res.body.reviewed).toBe(true)
    expect(res.body.reviewText).toBe('Old text')
    expect(res.body.moderationHidden).toBe(true)
    expect(res.body).not.toHaveProperty('moderatedBy')
    expect(res.body).not.toHaveProperty('moderatedAt')
  })
})

// ─── GET /checkIfReviewed ─────────────────────────────────────────────────────

describe('GET /checkIfReviewed', () => {
  it('rejects request with no auth token (401)', async () => {
    const res = await request(app).get(`/api/checkIfReviewed?recipeId=${RECIPE_ID}`)
    expect(res.status).toBe(401)
  })

  it('returns 400 if recipeId is missing', async () => {
    const res = await request(app).get('/api/checkIfReviewed').set(AUTH_HEADER)
    expect(res.status).toBe(400)
  })

  it('returns { reviewed: false } when no rating document exists', async () => {
    const res = await request(app)
      .get(`/api/checkIfReviewed?recipeId=${RECIPE_ID}`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ reviewed: false })
  })

  it('returns { reviewed: true, rating } when a rating exists with empty reviewText (rating-only)', async () => {
    await seedRating({ userId: TEST_UID, username: TEST_USERNAME, recipeId: RECIPE_ID, rating: 3, reviewText: '' })

    const res = await request(app)
      .get(`/api/checkIfReviewed?recipeId=${RECIPE_ID}`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body.reviewed).toBe(true)
    expect(res.body.rating).toBe(3)
    expect(res.body.reviewText).toBe('')
  })

  it('returns the full ratings doc plus reviewed:true when a review exists', async () => {
    await seedRating({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 5,
      reviewText: 'Really good!',
      reviewCreatedAt: '1700000000000',
      reviewLastUpdated: '1700000000000',
    })

    const res = await request(app)
      .get(`/api/checkIfReviewed?recipeId=${RECIPE_ID}`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body.reviewed).toBe(true)
    expect(res.body.reviewText).toBe('Really good!')
    expect(res.body.rating).toBe(5)
    // RecipeReview reads these fields off currUserReview — if any is missing,
    // formatDate(undefined) crashes downstream on Invalid Date → undefined.substring.
    expect(res.body.username).toBe(TEST_USERNAME)
    expect(res.body.recipeId).toBe(RECIPE_ID)
    expect(res.body.reviewCreatedAt).toBe('1700000000000')
  })
})

// ─── GET /getReviews ──────────────────────────────────────────────────────────

describe('GET /getReviews', () => {
  it('returns 400 if recipeId is missing', async () => {
    const res = await request(app).get('/api/getReviews')
    expect(res.status).toBe(400)
  })

  it('returns reviews and totalCount for a recipe', async () => {
    await seedRating({
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 5,
      reviewText: 'First review',
      reviewCreatedAt: '1000',
    })
    await seedRating({
      username: OTHER_USERNAME,
      recipeId: RECIPE_ID,
      rating: 4,
      reviewText: 'Second review',
      reviewCreatedAt: '2000',
    })

    const res = await request(app).get(`/api/getReviews?recipeId=${RECIPE_ID}`)
    expect(res.status).toBe(200)
    expect(res.body.totalCount).toBe(2)
    expect(res.body.reviews).toHaveLength(2)
  })

  it('excludes ratings with empty reviewText', async () => {
    await seedRating({
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 4,
      reviewText: 'Has a review',
    })
    await seedRating({
      username: OTHER_USERNAME,
      recipeId: RECIPE_ID,
      rating: 3,
      reviewText: '',
    })

    const res = await request(app).get(`/api/getReviews?recipeId=${RECIPE_ID}`)
    expect(res.status).toBe(200)
    expect(res.body.totalCount).toBe(1)
  })

  it('sets isCurrentUser=true for the authenticated caller’s own review', async () => {
    await seedRating({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 5,
      reviewText: 'My review',
      reviewCreatedAt: '1000',
    })

    // Token resolves to TEST_UID → TEST_USERNAME; flag comes from the token.
    const res = await request(app)
      .get(`/api/getReviews?recipeId=${RECIPE_ID}`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body.reviews[0].isCurrentUser).toBe(true)
  })

  it('ignores the username query param — no token means isCurrentUser=false (spoof closed)', async () => {
    await seedRating({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 5,
      reviewText: 'My review',
      reviewCreatedAt: '1000',
    })

    // Anonymous request passing ?username=<victim> must NOT be flagged as theirs.
    const res = await request(app).get(
      `/api/getReviews?recipeId=${RECIPE_ID}&username=${TEST_USERNAME}`
    )
    expect(res.status).toBe(200)
    expect(res.body.reviews[0].isCurrentUser).toBe(false)
  })

  it('sets isCurrentUser=false for another user’s review even when authenticated', async () => {
    await seedRating({
      username: OTHER_USERNAME,
      recipeId: RECIPE_ID,
      rating: 4,
      reviewText: 'Their review',
      reviewCreatedAt: '1000',
    })

    // Authenticated as TEST_UID, but the review belongs to OTHER_USERNAME.
    const res = await request(app)
      .get(`/api/getReviews?recipeId=${RECIPE_ID}`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body.reviews[0].isCurrentUser).toBe(false)
  })

  // Audit M1: the public review payload must NOT carry the reviewer's Firebase
  // uid or the moderation stamps (moderatedBy/moderatedAt/moderationHidden — the
  // admin uid + timestamp of a takedown/restore). Seed a review carrying all of
  // them, then assert an anonymous read strips them while still rendering the
  // display fields + the derived isCurrentUser flag.
  it('does not leak userId or moderation stamps to a public caller', async () => {
    await seedRating({
      userId: OTHER_UID,
      username: OTHER_USERNAME,
      recipeId: RECIPE_ID,
      rating: 4,
      reviewText: 'A restored review',
      reviewCreatedAt: '1000',
      reviewLastUpdated: '1000',
      moderationHidden: false, // restored → visible again, but stamps remain
      moderatedBy: 'admin-uid-123',
      moderatedAt: new Date(),
    })

    const res = await request(app).get(`/api/getReviews?recipeId=${RECIPE_ID}`)
    expect(res.status).toBe(200)
    const review = res.body.reviews[0]
    // No internal identifiers.
    expect(review).not.toHaveProperty('userId')
    expect(review).not.toHaveProperty('moderatedBy')
    expect(review).not.toHaveProperty('moderatedAt')
    expect(review).not.toHaveProperty('moderationHidden')
    // Display fields still present so the review renders.
    expect(review.username).toBe(OTHER_USERNAME)
    expect(review.rating).toBe(4)
    expect(review.reviewText).toBe('A restored review')
    expect(review.isCurrentUser).toBe(false)
  })

  it('paginates results', async () => {
    for (let i = 0; i < 3; i++) {
      await seedRating({
        username: `paginationuser${i}`,
        recipeId: RECIPE_ID,
        rating: 3,
        reviewText: `Review ${i}`,
        reviewCreatedAt: `${i}000`,
      })
    }

    const res = await request(app).get(
      `/api/getReviews?recipeId=${RECIPE_ID}&page=0&reviewsPerPage=2`
    )
    expect(res.status).toBe(200)
    expect(res.body.reviews).toHaveLength(2)
    expect(res.body.totalCount).toBe(3)
  })

  it('treats a negative page as page 0 (no negative skip / 500)', async () => {
    await seedRating({
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 5,
      reviewText: 'First review',
      reviewCreatedAt: '1000',
    })
    await seedRating({
      username: OTHER_USERNAME,
      recipeId: RECIPE_ID,
      rating: 4,
      reviewText: 'Second review',
      reviewCreatedAt: '2000',
    })

    const res = await request(app).get(`/api/getReviews?recipeId=${RECIPE_ID}&page=-1`)
    expect(res.status).toBe(200)
    expect(res.body.totalCount).toBe(2)
    expect(res.body.reviews).toHaveLength(2)
  })

  it('floors a negative reviewsPerPage instead of 500ing (negative limit/skip)', async () => {
    for (let i = 0; i < 3; i++) {
      await seedRating({
        username: `negperpageuser${i}`,
        recipeId: RECIPE_ID,
        rating: 3,
        reviewText: `Review ${i}`,
        reviewCreatedAt: `${i}000`,
      })
    }

    const res = await request(app).get(
      `/api/getReviews?recipeId=${RECIPE_ID}&page=1&reviewsPerPage=-5`
    )
    expect(res.status).toBe(200)
    // A negative reviewsPerPage floors to 1, so page=1 (skip=1) returns 1 review.
    expect(res.body.reviews).toHaveLength(1)
    expect(res.body.totalCount).toBe(3)
  })

  it('caps reviewsPerPage at 50 even when a larger page is requested', async () => {
    const db = getDB()
    await db.collection('ratings').insertMany(
      Array.from({ length: 55 }, (_, i) => ({
        userId: `cap-uid-${i}`,
        username: `capuser${i}`,
        recipeId: RECIPE_ID,
        rating: 3,
        reviewText: `Review ${i}`,
        reviewCreatedAt: `${i}`,
      }))
    )

    const res = await request(app).get(
      `/api/getReviews?recipeId=${RECIPE_ID}&page=0&reviewsPerPage=500`
    )
    expect(res.status).toBe(200)
    expect(res.body.reviews).toHaveLength(50)
    expect(res.body.totalCount).toBe(55)
  })

  // ── avatar + display-name enrichment (§D) ──────────────────────────────────
  describe('reviewer identity enrichment', () => {
    const seedIdentity = (uid, publicPhotoURL, publicName, rest) =>
      getDB().collection('userProfiles').insertOne({ _id: uid, publicPhotoURL, publicName, ...rest })

    afterEach(() => getDB().collection('userProfiles').deleteMany({}))

    it('enriches each review with the author’s photoURL and displayName', async () => {
      await seedIdentity('rev-uid-1', 'https://cdn/avatar-1.jpg', 'Reviewer One')
      await seedRating({
        userId: 'rev-uid-1',
        username: 'reviewerone',
        recipeId: RECIPE_ID,
        rating: 5,
        reviewText: 'Great recipe',
        reviewCreatedAt: '1000',
      })

      const res = await request(app).get(`/api/getReviews?recipeId=${RECIPE_ID}`)
      expect(res.status).toBe(200)
      expect(res.body.reviews[0].photoURL).toBe('https://cdn/avatar-1.jpg')
      expect(res.body.reviews[0].displayName).toBe('Reviewer One')
    })

    it('withholds the photo and display name of a reviewer whose profile is private', async () => {
      await seedIdentity('rev-private', 'https://cdn/private.jpg', 'Private Person', { isPublic: false })
      await seedIdentity('rev-public', 'https://cdn/public.jpg', 'Public Person')
      await seedRating({ userId: 'rev-private', username: 'priv', recipeId: RECIPE_ID, rating: 5, reviewText: 'Quiet', reviewCreatedAt: '2000' })
      await seedRating({ userId: 'rev-public', username: 'pub', recipeId: RECIPE_ID, rating: 4, reviewText: 'Loud', reviewCreatedAt: '1000' })

      const res = await request(app).get(`/api/getReviews?recipeId=${RECIPE_ID}`)
      expect(res.status).toBe(200)
      const byText = Object.fromEntries(res.body.reviews.map(r => [r.reviewText, r]))
      expect(byText.Quiet.photoURL).toBeNull()
      expect(byText.Quiet.displayName).toBeNull()
      expect(byText.Loud.photoURL).toBe('https://cdn/public.jpg')
    })

    it('returns null photoURL/displayName when the reviewer has no approved identity', async () => {
      await seedRating({
        userId: 'ghost-uid',
        username: 'ghost',
        recipeId: RECIPE_ID,
        rating: 4,
        reviewText: 'Left before deleting account',
        reviewCreatedAt: '1000',
      })

      const res = await request(app).get(`/api/getReviews?recipeId=${RECIPE_ID}`)
      expect(res.status).toBe(200)
      expect(res.body.reviews[0].photoURL).toBeNull()
      expect(res.body.reviews[0].displayName).toBeNull()
    })

    it('still returns the reviews (null identity) when the identity lookup throws', async () => {
      await seedIdentity('rev-uid-1', 'https://cdn/avatar-1.jpg', 'Reviewer One')
      const db = getDB()
      const realCollection = db.collection.bind(db)
      jest.spyOn(db, 'collection').mockImplementation((name, ...rest) => {
        if (name !== 'userProfiles') return realCollection(name, ...rest)
        return { find: () => ({ toArray: () => Promise.reject(new Error('mongo down')) }) }
      })
      await seedRating({
        userId: 'rev-uid-1',
        username: 'reviewerone',
        recipeId: RECIPE_ID,
        rating: 5,
        reviewText: 'Great recipe',
        reviewCreatedAt: '1000',
      })

      const res = await request(app).get(`/api/getReviews?recipeId=${RECIPE_ID}`)
      db.collection.mockRestore()
      expect(res.status).toBe(200)
      expect(res.body.reviews).toHaveLength(1)
      expect(res.body.reviews[0].photoURL).toBeNull()
      expect(res.body.reviews[0].displayName).toBeNull()
    })

    it('resolves every author on the page', async () => {
      await seedIdentity('u1', 'p1', 'D1')
      await seedIdentity('u2', 'p2', 'D2')
      await seedRating({ userId: 'u1', username: 'u1name', recipeId: RECIPE_ID, rating: 5, reviewText: 'A', reviewCreatedAt: '1000' })
      await seedRating({ userId: 'u2', username: 'u2name', recipeId: RECIPE_ID, rating: 4, reviewText: 'B', reviewCreatedAt: '2000' })

      const res = await request(app).get(`/api/getReviews?recipeId=${RECIPE_ID}`)
      const byText = Object.fromEntries(res.body.reviews.map(r => [r.reviewText, r.displayName]))
      expect(byText).toEqual({ A: 'D1', B: 'D2' })
    })

    it('gives a review with no uid a null identity', async () => {
      // Legacy docs written before the uid backfill have only a username.
      await seedRating({ username: 'legacy', recipeId: RECIPE_ID, rating: 3, reviewText: 'Old review', reviewCreatedAt: '1000' })

      const res = await request(app).get(`/api/getReviews?recipeId=${RECIPE_ID}`)
      expect(res.status).toBe(200)
      expect(res.body.reviews[0].photoURL).toBeNull()
    })
  })
})

// ─── GET /getSingleUserReviews ────────────────────────────────────────────────

describe('GET /getSingleUserReviews', () => {
  it('returns 400 if username is missing', async () => {
    const res = await request(app).get('/api/getSingleUserReviews')
    expect(res.status).toBe(400)
  })

  it('returns only reviews for the specified user', async () => {
    await seedRating({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 5,
      reviewText: 'My review',
      reviewCreatedAt: '1000',
    })
    await seedRating({
      userId: OTHER_UID,
      username: OTHER_USERNAME,
      recipeId: RECIPE_ID,
      rating: 3,
      reviewText: 'Other review',
      reviewCreatedAt: '2000',
    })

    const res = await request(app).get(`/api/getSingleUserReviews?username=${TEST_USERNAME}`)
    expect(res.status).toBe(200)
    expect(res.body.totalCount).toBe(1)
    expect(res.body.reviews[0].username).toBe(TEST_USERNAME)
  })

  it('includes recipeData when returnRecipeData=true', async () => {
    await seedRating({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 4,
      reviewText: 'Great recipe!',
      reviewCreatedAt: '1000',
    })

    const res = await request(app).get(
      `/api/getSingleUserReviews?username=${TEST_USERNAME}&returnRecipeData=true`
    )
    expect(res.status).toBe(200)
    expect(res.body.reviews[0].recipeData).toBeDefined()
    expect(res.body.reviews[0].recipeData._id).toBe(RECIPE_ID)
  })

  // Audit M1: the returnRecipeData join must strip BOTH the review-level reviewer
  // uid/moderation stamps AND the recipe's internal admin stamps (featuredBy/
  // moderatedBy/publishUpdatedBy + timestamps) — this join path used to bypass the
  // publicRecipeProjection every other public recipe read applies.
  it('strips reviewer uid + recipe internal admin stamps when returnRecipeData=true', async () => {
    const db = getDB()
    // Stamp the joined recipe with admin uids that must never reach a public read.
    await db.collection('recipes').updateOne(
      { _id: RECIPE_ID },
      { $set: { featuredBy: 'admin-uid-1', featuredAt: new Date(), moderatedBy: 'admin-uid-2', publishUpdatedBy: 'admin-uid-3' } }
    )
    await seedRating({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 4,
      reviewText: 'Great recipe!',
      reviewCreatedAt: '1000',
      moderatedBy: 'admin-uid-9',
      moderatedAt: new Date(),
    })

    const res = await request(app).get(
      `/api/getSingleUserReviews?username=${TEST_USERNAME}&returnRecipeData=true`
    )
    expect(res.status).toBe(200)
    const review = res.body.reviews[0]
    // Review-level internal fields gone.
    expect(review).not.toHaveProperty('userId')
    expect(review).not.toHaveProperty('moderatedBy')
    expect(review).not.toHaveProperty('moderatedAt')
    // Joined recipe's internal admin stamps gone.
    const rd = review.recipeData
    expect(rd).not.toHaveProperty('featuredBy')
    expect(rd).not.toHaveProperty('featuredAt')
    expect(rd).not.toHaveProperty('moderatedBy')
    expect(rd).not.toHaveProperty('publishUpdatedBy')
    // Still renders.
    expect(rd.title).toBe('Review Test Recipe')
    expect(review.recipeTitle).toBe('Review Test Recipe')
  })

  // The account "Ratings" list reads flat recipeImage/recipeTitle off each
  // review (the rating doc stores neither) — they must be denormalized from the
  // recipe doc, or the thumbnail and title render blank.
  it('flattens recipeImage and recipeTitle from the recipe when returnRecipeData=true', async () => {
    await seedRating({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 4,
      reviewText: 'Great recipe!',
      reviewCreatedAt: '1000',
    })

    const res = await request(app).get(
      `/api/getSingleUserReviews?username=${TEST_USERNAME}&returnRecipeData=true`
    )
    expect(res.status).toBe(200)
    expect(res.body.reviews[0].recipeImage).toBe(
      'https://example.com/review-test.jpg'
    )
    expect(res.body.reviews[0].recipeTitle).toBe('Review Test Recipe')
  })

  // A rating whose recipe was soft-hidden (moderation takedown / unpublished /
  // pending_review) must not surface in the user's public ratings list when we
  // join the recipe. The route drops it via RECIPE_VISIBLE → findOne returns
  // null → the entry is filtered out. Pins reviews.js:294-295/308.
  it('excludes ratings whose recipe is soft-hidden when returnRecipeData=true', async () => {
    const db = getDB()
    await db.collection('recipes').insertOne({
      _id: 'recipe-hidden-001',
      title: 'Hidden Recipe',
      recipeImage: 'https://example.com/hidden.jpg',
      status: 'hidden',
      rating: { rateCount: 0, rateValue: 0 },
    })
    // Rating on the visible recipe (kept) + rating on the hidden recipe (dropped).
    await seedRating({ userId: TEST_UID, username: TEST_USERNAME, recipeId: RECIPE_ID, rating: 4, reviewText: 'Visible', reviewCreatedAt: '1000' })
    await seedRating({ userId: TEST_UID, username: TEST_USERNAME, recipeId: 'recipe-hidden-001', rating: 5, reviewText: 'On a hidden recipe', reviewCreatedAt: '2000' })

    const res = await request(app).get(
      `/api/getSingleUserReviews?username=${TEST_USERNAME}&returnRecipeData=true`
    )
    expect(res.status).toBe(200)
    expect(res.body.reviews).toHaveLength(1)
    expect(res.body.reviews[0].recipeId).toBe(RECIPE_ID)
    expect(
      res.body.reviews.some((r) => r.recipeId === 'recipe-hidden-001')
    ).toBe(false)
  })

  // Load-More count bug: totalCount must count only the ratings the list can
  // actually return — i.e. AFTER the soft-hidden-recipe filter, not before.
  // If it counted the hidden-recipe rating too, the client's
  // "loaded (1) < totalCount (2)" check would keep Load-More visible forever.
  it('totalCount excludes soft-hidden-recipe ratings when returnRecipeData=true', async () => {
    const db = getDB()
    await db.collection('recipes').insertOne({
      _id: 'recipe-hidden-002',
      title: 'Hidden Recipe',
      recipeImage: 'https://example.com/hidden.jpg',
      status: 'hidden',
      rating: { rateCount: 0, rateValue: 0 },
    })
    await seedRating({ userId: TEST_UID, username: TEST_USERNAME, recipeId: RECIPE_ID, rating: 4, reviewText: 'Visible', reviewCreatedAt: '1000' })
    await seedRating({ userId: TEST_UID, username: TEST_USERNAME, recipeId: 'recipe-hidden-002', rating: 5, reviewText: 'On a hidden recipe', reviewCreatedAt: '2000' })

    const res = await request(app).get(
      `/api/getSingleUserReviews?username=${TEST_USERNAME}&returnRecipeData=true`
    )
    expect(res.status).toBe(200)
    // One returnable rating → count and list agree, so Load-More settles.
    expect(res.body.reviews).toHaveLength(1)
    expect(res.body.totalCount).toBe(1)
  })

  // Sibling to the above without the recipe join: totalCount matches the
  // visible reviews on the plain (non-returnRecipeData) path too.
  it('totalCount matches returnable reviews on the non-returnRecipeData path', async () => {
    await seedRating({ userId: TEST_UID, username: TEST_USERNAME, recipeId: RECIPE_ID, rating: 4, reviewText: 'A', reviewCreatedAt: '1000' })
    await seedRating({ userId: TEST_UID, username: TEST_USERNAME, recipeId: 'recipe-x', rating: 5, reviewText: 'B', reviewCreatedAt: '2000' })

    const res = await request(app).get(
      `/api/getSingleUserReviews?username=${TEST_USERNAME}&reviewsPerPage=1`
    )
    expect(res.status).toBe(200)
    expect(res.body.reviews).toHaveLength(1)
    expect(res.body.totalCount).toBe(2)
  })

  // Defensive: a recipe doc missing title/recipeImage must not crash the join —
  // the flattened fields are simply absent (undefined → omitted from JSON), and
  // recipeData is still attached. Documents the no-fallback contract.
  it('tolerates a recipe with no title/recipeImage (flattened fields just absent)', async () => {
    const db = getDB()
    await db.collection('recipes').insertOne({
      _id: 'recipe-bare-001',
      rating: { rateCount: 0, rateValue: 0 },
    })
    await seedRating({ userId: TEST_UID, username: TEST_USERNAME, recipeId: 'recipe-bare-001', rating: 4, reviewText: 'No image recipe', reviewCreatedAt: '1000' })

    const res = await request(app).get(
      `/api/getSingleUserReviews?username=${TEST_USERNAME}&returnRecipeData=true`
    )
    expect(res.status).toBe(200)
    const review = res.body.reviews.find((r) => r.recipeId === 'recipe-bare-001')
    expect(review).toBeDefined()
    expect(review.recipeImage).toBeUndefined()
    expect(review.recipeTitle).toBeUndefined()
    expect(review.recipeData._id).toBe('recipe-bare-001')
  })

  it('does not include recipeData when returnRecipeData is not set', async () => {
    await seedRating({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 4,
      reviewText: 'Great recipe!',
      reviewCreatedAt: '1000',
    })

    const res = await request(app).get(`/api/getSingleUserReviews?username=${TEST_USERNAME}`)
    expect(res.status).toBe(200)
    expect(res.body.reviews[0].recipeData).toBeUndefined()
  })

  // The "rated recipes" tab on the Account page needs rating-only docs to
  // show up. Earlier the filter required reviewText to exist and be non-empty,
  // which silently dropped any rating without a written review.
  it('includes rating-only entries (empty reviewText)', async () => {
    await seedRating({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 4,
      reviewText: '',
      ratingLastUpdated: new Date(),
    })

    const res = await request(app).get(`/api/getSingleUserReviews?username=${TEST_USERNAME}`)
    expect(res.status).toBe(200)
    expect(res.body.totalCount).toBe(1)
    expect(res.body.reviews[0].rating).toBe(4)
    expect(res.body.reviews[0].reviewText).toBe('')
  })

  it('paginates results', async () => {
    for (let i = 0; i < 4; i++) {
      await seedRating({
        userId: TEST_UID,
        username: TEST_USERNAME,
        recipeId: `recipe-${i}`,
        rating: 3,
        reviewText: `Review ${i}`,
        reviewCreatedAt: `${i}000`,
      })
    }

    const res = await request(app).get(
      `/api/getSingleUserReviews?username=${TEST_USERNAME}&page=0&reviewsPerPage=2`
    )
    expect(res.status).toBe(200)
    expect(res.body.reviews).toHaveLength(2)
    expect(res.body.totalCount).toBe(4)
  })

  it('treats a negative page as page 0 (no negative skip / 500)', async () => {
    await seedRating({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 5,
      reviewText: 'A',
      reviewCreatedAt: '1000',
    })
    await seedRating({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: 'recipe-x',
      rating: 4,
      reviewText: 'B',
      reviewCreatedAt: '2000',
    })

    const res = await request(app).get(
      `/api/getSingleUserReviews?username=${TEST_USERNAME}&page=-1`
    )
    expect(res.status).toBe(200)
    expect(res.body.totalCount).toBe(2)
    expect(res.body.reviews).toHaveLength(2)
  })

  it('floors a negative reviewsPerPage instead of 500ing (negative limit/skip)', async () => {
    for (let i = 0; i < 3; i++) {
      await seedRating({
        userId: TEST_UID,
        username: TEST_USERNAME,
        recipeId: `negperpage-recipe-${i}`,
        rating: 3,
        reviewText: `Review ${i}`,
        reviewCreatedAt: `${i}000`,
      })
    }

    const res = await request(app).get(
      `/api/getSingleUserReviews?username=${TEST_USERNAME}&page=1&reviewsPerPage=-5`
    )
    expect(res.status).toBe(200)
    // A negative reviewsPerPage floors to 1, so page=1 (skip=1) returns 1 review.
    expect(res.body.reviews).toHaveLength(1)
    expect(res.body.totalCount).toBe(3)
  })

  // D2 (AC-11): a private profile hides its review history. The list comes
  // back exactly like an unknown handle's, so it doesn't reveal the account
  // exists. The owner and admins still see it. Names on individual reviews
  // elsewhere are untouched.
  describe('private profile (D2)', () => {
    const EMPTY = { reviews: [], totalCount: 0 }

    beforeEach(async () => {
      await getDB().collection('userProfiles').insertOne({ _id: TEST_UID, isPublic: false })
      await seedRating({
        userId: TEST_UID,
        username: TEST_USERNAME,
        recipeId: RECIPE_ID,
        rating: 5,
        reviewText: 'Private review',
        reviewCreatedAt: '1000',
      })
    })

    afterEach(() => getDB().collection('userProfiles').deleteMany({}))

    it('returns an empty list to an anonymous caller', async () => {
      const res = await request(app).get(`/api/getSingleUserReviews?username=${TEST_USERNAME}`)
      expect(res.status).toBe(200)
      expect(res.body).toEqual(EMPTY)
    })

    it('returns an empty list with recipe data requested too', async () => {
      const res = await request(app).get(
        `/api/getSingleUserReviews?username=${TEST_USERNAME}&returnRecipeData=true`
      )
      expect(res.status).toBe(200)
      expect(res.body).toEqual(EMPTY)
    })

    it('returns an empty list to another signed-in user', async () => {
      asUser(OTHER_UID)
      const res = await request(app)
        .get(`/api/getSingleUserReviews?username=${TEST_USERNAME}`)
        .set(AUTH_HEADER)
      expect(res.status).toBe(200)
      expect(res.body).toEqual(EMPTY)
    })

    it('still shows the owner their own list', async () => {
      const res = await request(app)
        .get(`/api/getSingleUserReviews?username=${TEST_USERNAME}&returnRecipeData=true`)
        .set(AUTH_HEADER)
      expect(res.status).toBe(200)
      expect(res.body.totalCount).toBe(1)
      expect(res.body.reviews[0].reviewText).toBe('Private review')
    })

    it('still shows an admin the list', async () => {
      getAuth.mockImplementation(() => ({
        verifyIdToken: jest.fn().mockResolvedValue({ uid: 'admin-uid', admin: true }),
      }))
      const res = await request(app)
        .get(`/api/getSingleUserReviews?username=${TEST_USERNAME}`)
        .set(AUTH_HEADER)
      expect(res.status).toBe(200)
      expect(res.body.totalCount).toBe(1)
    })

    it('shows the list again once the profile is public', async () => {
      await getDB()
        .collection('userProfiles')
        .updateOne({ _id: TEST_UID }, { $set: { isPublic: true } })
      const res = await request(app).get(`/api/getSingleUserReviews?username=${TEST_USERNAME}`)
      expect(res.status).toBe(200)
      expect(res.body.totalCount).toBe(1)
    })
  })
})

// ─── D1: ratings are keyed by the stable userId, not the mutable username ──────
// These pin the root-cause fix: a review's identity is the author's uid, so a
// username that no longer matches the doc (a rename happened) can neither
// detach the author from their own review nor let the stale handle be used to
// reach it.

describe('D1: review identity keyed on userId', () => {
  // Simulate a post-rename state: the user's CURRENT username is TEST_USERNAME
  // (from the usernames doc seeded in beforeEach), but their existing rating doc
  // still carries the OLD denormalized handle.
  const STALE_HANDLE = 'old-handle'

  it('lets the author edit their own review found by uid even when the stored username is stale', async () => {
    await seedRating({
      userId: TEST_UID,
      username: STALE_HANDLE,
      recipeId: RECIPE_ID,
      rating: 4,
      reviewText: 'before',
      reviewCreatedAt: '1000',
      reviewLastUpdated: '1000',
    })

    const res = await request(app)
      .post(`/api/editReview?recipeId=${RECIPE_ID}&text=after`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(200)

    const doc = await getDB()
      .collection('ratings')
      .findOne({ userId: TEST_UID, recipeId: RECIPE_ID })
    expect(doc.reviewText).toBe('after')
  })

  it('upserts onto the existing doc by uid (no duplicate) when the stored username is stale', async () => {
    await seedRating({
      userId: TEST_UID,
      username: STALE_HANDLE,
      recipeId: RECIPE_ID,
      rating: 5,
      reviewText: 'original',
      reviewCreatedAt: '1000',
      reviewLastUpdated: '1000',
    })

    await request(app)
      .post('/api/newReview')
      .set(AUTH_HEADER)
      .send({ recipeId: RECIPE_ID, reviewText: 'updated' })

    const docs = await getDB()
      .collection('ratings')
      .find({ userId: TEST_UID, recipeId: RECIPE_ID })
      .toArray()
    expect(docs).toHaveLength(1)
    expect(docs[0].reviewText).toBe('updated')
  })

  it('flags isCurrentUser from the uid, not the (possibly stale) stored username', async () => {
    await seedRating({
      userId: TEST_UID,
      username: STALE_HANDLE,
      recipeId: RECIPE_ID,
      rating: 5,
      reviewText: 'mine',
      reviewCreatedAt: '1000',
    })

    const res = await request(app)
      .get(`/api/getReviews?recipeId=${RECIPE_ID}`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body.reviews[0].isCurrentUser).toBe(true)
  })
})

// ─── Paging stability with tied sort keys (CR-37) ────────────────────────────
// Ratings run 1-5, so ties on "top" are the norm, and two reviews can share a
// reviewCreatedAt. MongoDB doesn't promise a stable order among ties across
// separate skip/limit queries, so each page sort needs a unique last key.
// The routes break ties by _id, newest first, so the full order is fixed.
describe('review paging with tied sort keys (CR-37)', () => {
  const { ObjectId } = require('mongodb')
  const COUNT = 23
  const PER_PAGE = 4

  // Insert in an order unrelated to _id so natural order can't mask the bug.
  // Returns the reviewTexts in the order the tiebreaker should produce.
  const seedTied = async (makeDoc) => {
    const ids = Array.from({ length: COUNT }, () => new ObjectId())
    const order = ids.map((_, i) => (i * 7) % COUNT)
    for (const i of order) await seedRating({ _id: ids[i], ...makeDoc(i) })
    return ids
      .map((id, i) => ({ hex: id.toHexString(), text: makeDoc(i).reviewText }))
      .sort((a, b) => (a.hex < b.hex ? 1 : -1))
      .map((d) => d.text)
  }

  const pageThrough = async (urlFor) => {
    const seen = []
    for (let page = 0; page * PER_PAGE < COUNT; page++) {
      const res = await request(app).get(urlFor(page))
      expect(res.status).toBe(200)
      seen.push(...res.body.reviews.map((r) => r.reviewText))
    }
    return seen
  }

  const expectEveryReviewOnce = (seen, expected) => {
    expect(new Set(seen).size).toBe(COUNT)
    expect(seen).toEqual(expected)
  }

  describe.each(['top', 'new'])('filter=%s', (filter) => {
    it('GET /getReviews pages through every review once, ties newest _id first', async () => {
      const expected = await seedTied((i) => ({
        userId: `tie-user-${i}`,
        username: `tieuser${i}`,
        recipeId: RECIPE_ID,
        rating: 4,
        reviewText: `Tied review ${i}`,
        reviewCreatedAt: '1700000000000',
      }))
      const seen = await pageThrough(
        (page) =>
          `/api/getReviews?recipeId=${RECIPE_ID}&filter=${filter}&page=${page}&reviewsPerPage=${PER_PAGE}`
      )
      expectEveryReviewOnce(seen, expected)
    })

    it.each([false, true])(
      'GET /getSingleUserReviews (returnRecipeData=%s) pages through every review once, ties newest _id first',
      async (withRecipe) => {
        const recipeIds = Array.from({ length: COUNT }, (_, i) => `tie-recipe-${i}`)
        await getDB()
          .collection('recipes')
          .insertMany(recipeIds.map((_id) => ({ _id, title: _id, rating: { rateCount: 1, rateValue: 4 } })))
        const expected = await seedTied((i) => ({
          userId: TEST_UID,
          username: TEST_USERNAME,
          recipeId: recipeIds[i],
          rating: 4,
          reviewText: `Tied review ${i}`,
          reviewCreatedAt: '1700000000000',
        }))
        const seen = await pageThrough(
          (page) =>
            `/api/getSingleUserReviews?username=${TEST_USERNAME}&filter=${filter}&page=${page}` +
            `&reviewsPerPage=${PER_PAGE}&returnRecipeData=${withRecipe}`
        )
        expectEveryReviewOnce(seen, expected)
      }
    )
  })
})
