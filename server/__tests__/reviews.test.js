/**
 * Reviews & ratings routes (server/routes/reviews.js), including CR-19 race
 * safety and AC-9 moderation tombstone anti-evasion.
 */

const request = require('supertest')
const { Collection } = require('mongodb')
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

const asUser = (uid, extra = {}) => {
  getAuth.mockImplementation(() => ({
    verifyIdToken: jest.fn().mockResolvedValue({ uid, ...extra }),
  }))
}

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
  getAuth.mockReset()
  asUser(TEST_UID)
})

afterEach(async () => {
  const db = getDB()
  await Promise.all([
    db.collection('usernames').deleteMany({}),
    db.collection('recipes').deleteMany({}),
    db.collection('ratings').deleteMany({}),
    db.collection('userProfiles').deleteMany({}),
  ])
})

// ─── POST /addRating ──────────────────────────────────────────────────────────

describe('POST /addRating', () => {
  it('rejects request with no auth token (401)', async () => {
    const res = await request(app).post(`/api/addRating?recipeId=${RECIPE_ID}&rating=4`)
    expect(res.status).toBe(401)
  })

  it('rejects non-numeric or out-of-range ratings (400)', async () => {
    for (const bad of ['abc', '0', '6']) {
      const res = await request(app)
        .post(`/api/addRating?recipeId=${RECIPE_ID}&rating=${bad}`)
        .set(AUTH_HEADER)
      expect(res.status).toBe(400)
    }
  })

  it('accepts a valid rating and upserts/recomputes on re-rate', async () => {
    const first = await request(app)
      .post(`/api/addRating?recipeId=${RECIPE_ID}&rating=4`)
      .set(AUTH_HEADER)
    expect(first.status).toBe(200)
    expect(first.body).toEqual({ rated: true })

    const second = await request(app)
      .post(`/api/addRating?recipeId=${RECIPE_ID}&rating=5`)
      .set(AUTH_HEADER)
    expect(second.status).toBe(200)

    const db = getDB()
    const docs = await db.collection('ratings').find({ userId: TEST_UID, recipeId: RECIPE_ID }).toArray()
    expect(docs).toHaveLength(1)
    expect(docs[0].rating).toBe(5)

    const recipe = await db.collection('recipes').findOne({ _id: RECIPE_ID })
    expect(recipe.rating.rateCount).toBe(1)
    expect(recipe.rating.rateValue).toBe(5)
    expect(recipe.rating.breakdown[4]).toBe(0)
    expect(recipe.rating.breakdown[5]).toBe(1)
  })

  it('does not let a review-only (rating: null) doc poison the recipe average', async () => {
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

    const recipe = await getDB().collection('recipes').findOne({ _id: RECIPE_ID })
    expect(recipe.rating.rateCount).toBe(1)
    expect(recipe.rating.rateValue).toBe(4)
  })
})

// ─── Target recipe validation (audit M2) ──────────────────────────────────────

describe('addRating / newReview — target recipe validation (audit M2)', () => {
  const SELF_RECIPE = 'recipe-self-001'
  const HIDDEN_RECIPE = 'recipe-hidden-001'

  beforeEach(async () => {
    await getDB().collection('recipes').insertMany([
      { _id: SELF_RECIPE, userId: TEST_UID, title: 'My Own Recipe', rating: { rateCount: 0, rateValue: 0 } },
      { _id: HIDDEN_RECIPE, userId: OTHER_UID, status: 'hidden', title: 'Hidden Recipe', rating: { rateCount: 0, rateValue: 0 } },
    ])
  })

  it('404s on a nonexistent recipe without writing (addRating & newReview)', async () => {
    const r1 = await request(app).post('/api/addRating?recipeId=ghost-recipe-xyz&rating=5').set(AUTH_HEADER)
    expect(r1.status).toBe(404)
    const r2 = await request(app).post('/api/newReview').set(AUTH_HEADER).send({ recipeId: 'ghost-recipe-xyz', reviewText: 'nice' })
    expect(r2.status).toBe(404)
    expect(await getDB().collection('ratings').countDocuments({ recipeId: 'ghost-recipe-xyz' })).toBe(0)
  })

  it('404s on a hidden recipe', async () => {
    const res = await request(app).post(`/api/addRating?recipeId=${HIDDEN_RECIPE}&rating=5`).set(AUTH_HEADER)
    expect(res.status).toBe(404)
  })

  it('addRating on caller’s own recipe → 403', async () => {
    const res = await request(app).post(`/api/addRating?recipeId=${SELF_RECIPE}&rating=5`).set(AUTH_HEADER)
    expect(res.status).toBe(403)
    expect(res.body.error).toMatch(/your own recipe/i)
    expect(await getDB().collection('ratings').countDocuments({ recipeId: SELF_RECIPE })).toBe(0)
  })

  it('newReview on caller’s own recipe → 403', async () => {
    const res = await request(app)
      .post('/api/newReview')
      .set(AUTH_HEADER)
      .send({ recipeId: SELF_RECIPE, reviewText: 'best recipe ever' })
    expect(res.status).toBe(403)
    expect(res.body.error).toMatch(/your own recipe/i)
  })
})

// ─── POST /editReview ─────────────────────────────────────────────────────────

describe('POST /editReview', () => {
  beforeEach(async () => {
    await getDB().collection('ratings').insertOne({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 4,
      reviewText: 'Original review text',
      reviewCreatedAt: '1000',
      reviewLastUpdated: '1000',
    })
  })

  it('returns 404 for a non-author (IDOR protection)', async () => {
    asUser(OTHER_UID)
    const res = await request(app)
      .post(`/api/editReview?recipeId=${RECIPE_ID}&text=Modified`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'Review not found' })
  })

  it('allows author edit via JSON body preserving special characters', async () => {
    const tricky = 'Loved it — 100% & then #2 too + more'
    const res = await request(app)
      .post('/api/editReview')
      .set(AUTH_HEADER)
      .send({ recipeId: RECIPE_ID, text: tricky })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ edited: true })

    const doc = await getDB().collection('ratings').findOne({ userId: TEST_UID, recipeId: RECIPE_ID })
    expect(doc.reviewText).toBe(tricky)
    expect(doc.reviewLastUpdated).toEqual(expect.any(Number))
  })

  it('rejects edited text longer than 2000 characters (400)', async () => {
    const res = await request(app)
      .post(`/api/editReview?recipeId=${RECIPE_ID}&text=${'x'.repeat(2001)}`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/cannot exceed/)
  })
})

// ─── DELETE /deleteReview ─────────────────────────────────────────────────────

describe('DELETE /deleteReview', () => {
  beforeEach(async () => {
    await getDB().collection('ratings').insertOne({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 3,
      reviewText: 'Review to be deleted',
      reviewCreatedAt: '1000',
      reviewLastUpdated: '1000',
    })
  })

  it('returns 404 for a non-author', async () => {
    asUser(OTHER_UID)
    const res = await request(app).delete(`/api/deleteReview?recipeId=${RECIPE_ID}`).set(AUTH_HEADER)
    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'Review not found' })
  })

  it('allows the author to delete their review while keeping the star rating', async () => {
    const res = await request(app).delete(`/api/deleteReview?recipeId=${RECIPE_ID}`).set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ deleted: true })

    const doc = await getDB().collection('ratings').findOne({ userId: TEST_UID, recipeId: RECIPE_ID })
    expect(doc.reviewText).toBe('')
    expect(doc.rating).toBe(3)
  })

  it('deletes the whole doc when the review had no rating to keep', async () => {
    const db = getDB()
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

    const res = await request(app).delete(`/api/deleteReview?recipeId=${RECIPE_ID}`).set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(await db.collection('ratings').findOne({ userId: TEST_UID, recipeId: RECIPE_ID })).toBeNull()
  })
})

// ─── DELETE /removeRating ─────────────────────────────────────────────────────

describe('DELETE /removeRating', () => {
  it('removes the star rating, keeps the review, and recomputes the average', async () => {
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

    const res = await request(app).delete(`/api/removeRating?recipeId=${RECIPE_ID}`).set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ removed: true })

    const db = getDB()
    const doc = await db.collection('ratings').findOne({ userId: TEST_UID, recipeId: RECIPE_ID })
    expect(doc.reviewText).toBe('Loved it')
    expect(doc.rating).toBeNull()

    const recipe = await db.collection('recipes').findOne({ _id: RECIPE_ID })
    expect(recipe.rating.rateCount).toBe(0)
    expect(recipe.rating.rateValue).toBe(0)
  })

  it('deletes the whole doc when removing a rating-only entry', async () => {
    await seedRating({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: 4,
      reviewText: '',
      ratingLastUpdated: new Date(),
    })

    const res = await request(app).delete(`/api/removeRating?recipeId=${RECIPE_ID}`).set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(await getDB().collection('ratings').findOne({ userId: TEST_UID, recipeId: RECIPE_ID })).toBeNull()
  })

  it('recomputes the average from the remaining ratings after one is removed', async () => {
    await seedRating({ userId: TEST_UID, username: TEST_USERNAME, recipeId: RECIPE_ID, rating: 2, reviewText: '', ratingLastUpdated: new Date() })
    await seedRating({ userId: OTHER_UID, username: OTHER_USERNAME, recipeId: RECIPE_ID, rating: 4, reviewText: '', ratingLastUpdated: new Date() })

    const res = await request(app).delete(`/api/removeRating?recipeId=${RECIPE_ID}`).set(AUTH_HEADER)
    expect(res.status).toBe(200)

    const recipe = await getDB().collection('recipes').findOne({ _id: RECIPE_ID })
    expect(recipe.rating.rateCount).toBe(1)
    expect(recipe.rating.rateValue).toBe(4)
  })
})

// ─── POST /newReview ──────────────────────────────────────────────────────────

describe('POST /newReview', () => {
  it('returns 400 if the user has no username set', async () => {
    asUser('no-username-uid')
    const res = await request(app)
      .post('/api/newReview')
      .set(AUTH_HEADER)
      .send({ recipeId: RECIPE_ID, reviewText: 'Text' })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/Username not found/)
  })

  it('rejects whitespace-only text and writes nothing (400)', async () => {
    const res = await request(app)
      .post('/api/newReview')
      .set(AUTH_HEADER)
      .send({ recipeId: RECIPE_ID, reviewText: '   ' })
    expect(res.status).toBe(400)
    expect(await getDB().collection('ratings').countDocuments({})).toBe(0)
  })

  it('rejects a review over 2,000 characters and writes nothing (400)', async () => {
    const res = await request(app)
      .post('/api/newReview')
      .set(AUTH_HEADER)
      .send({ recipeId: RECIPE_ID, reviewText: 'x'.repeat(2001) })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/cannot exceed/)
    expect(await getDB().collection('ratings').countDocuments({})).toBe(0)
  })

  it('creates a review defaulting rating to null with numeric timestamps', async () => {
    const res = await request(app)
      .post('/api/newReview')
      .set(AUTH_HEADER)
      .send({ recipeId: RECIPE_ID, reviewText: 'Amazing dish!' })

    expect(res.status).toBe(200)
    expect(res.body.reviewText).toBe('Amazing dish!')
    expect(res.body.username).toBe(TEST_USERNAME)
    expect(res.body.reviewCreatedAt).toEqual(expect.any(Number))
    expect(res.body.reviewLastUpdated).toEqual(expect.any(Number))

    const stored = await getDB().collection('ratings').findOne({ userId: TEST_UID, recipeId: RECIPE_ID })
    expect(stored).toHaveProperty('rating', null)
    expect(stored).toHaveProperty('ratingLastUpdated', '')
  })

  it('upserts onto an existing review entry', async () => {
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
    expect(res.body.reviewCreatedAt).toEqual(expect.any(Number))
  })

  it('ignores client-supplied username and stores token-resolved username', async () => {
    const res = await request(app)
      .post('/api/newReview')
      .set(AUTH_HEADER)
      .send({ recipeId: RECIPE_ID, reviewText: 'Identity spoofing attempt', username: OTHER_USERNAME })

    expect(res.status).toBe(200)
    expect(res.body.username).toBe(TEST_USERNAME)
    expect(await getDB().collection('ratings').findOne({ username: OTHER_USERNAME, recipeId: RECIPE_ID })).toBeNull()
  })
})

describe('own-review responses drop admin moderation stamps', () => {
  it('POST /newReview and GET /checkIfReviewed keep moderationHidden but drop moderatedBy/moderatedAt', async () => {
    await seedRating({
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

    const check = await request(app).get(`/api/checkIfReviewed?recipeId=${RECIPE_ID}`).set(AUTH_HEADER)
    expect(check.status).toBe(200)
    expect(check.body.moderationHidden).toBe(true)
    expect(check.body).not.toHaveProperty('moderatedBy')
    expect(check.body).not.toHaveProperty('moderatedAt')

    const repost = await request(app)
      .post('/api/newReview')
      .set(AUTH_HEADER)
      .send({ recipeId: RECIPE_ID, reviewText: 'Reposted text' })
    expect(repost.status).toBe(200)
    expect(repost.body.moderationHidden).toBe(true)
    expect(repost.body).not.toHaveProperty('moderatedBy')
    expect(repost.body).not.toHaveProperty('moderatedAt')
  })
})

// ─── GET /checkIfReviewed ─────────────────────────────────────────────────────

describe('GET /checkIfReviewed', () => {
  it('returns { reviewed: false } when no rating document exists', async () => {
    const res = await request(app).get(`/api/checkIfReviewed?recipeId=${RECIPE_ID}`).set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ reviewed: false })
  })

  it('returns reviewed:true for both rating-only and full review docs', async () => {
    await seedRating({ userId: TEST_UID, username: TEST_USERNAME, recipeId: RECIPE_ID, rating: 3, reviewText: '' })
    const ratingOnly = await request(app).get(`/api/checkIfReviewed?recipeId=${RECIPE_ID}`).set(AUTH_HEADER)
    expect(ratingOnly.status).toBe(200)
    expect(ratingOnly.body).toMatchObject({ reviewed: true, rating: 3, reviewText: '' })

    await getDB().collection('ratings').updateOne(
      { userId: TEST_UID, recipeId: RECIPE_ID },
      { $set: { rating: 5, reviewText: 'Really good!', reviewCreatedAt: '1700000000000' } }
    )
    const full = await request(app).get(`/api/checkIfReviewed?recipeId=${RECIPE_ID}`).set(AUTH_HEADER)
    expect(full.status).toBe(200)
    expect(full.body).toMatchObject({
      reviewed: true,
      rating: 5,
      reviewText: 'Really good!',
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      reviewCreatedAt: '1700000000000',
    })
  })
})

// ─── GET /getReviews ──────────────────────────────────────────────────────────

describe('GET /getReviews', () => {
  it('excludes empty reviewText and paginates results', async () => {
    for (let i = 0; i < 3; i++) {
      await seedRating({ username: `u${i}`, recipeId: RECIPE_ID, rating: 4, reviewText: `Review ${i}`, reviewCreatedAt: `${i}000` })
    }
    await seedRating({ username: 'ratingonly', recipeId: RECIPE_ID, rating: 3, reviewText: '' })

    const res = await request(app).get(`/api/getReviews?recipeId=${RECIPE_ID}&page=0&reviewsPerPage=2`)
    expect(res.status).toBe(200)
    expect(res.body.reviews).toHaveLength(2)
    expect(res.body.totalCount).toBe(3)
  })

  it('sets isCurrentUser from auth token and ignores spoofed ?username=', async () => {
    await seedRating({ userId: TEST_UID, username: TEST_USERNAME, recipeId: RECIPE_ID, rating: 5, reviewText: 'My review', reviewCreatedAt: '1000' })

    const spoofed = await request(app).get(`/api/getReviews?recipeId=${RECIPE_ID}&username=${TEST_USERNAME}`)
    expect(spoofed.status).toBe(200)
    expect(spoofed.body.reviews[0].isCurrentUser).toBe(false)

    const authed = await request(app).get(`/api/getReviews?recipeId=${RECIPE_ID}`).set(AUTH_HEADER)
    expect(authed.status).toBe(200)
    expect(authed.body.reviews[0].isCurrentUser).toBe(true)
  })

  it('strips userId and moderation stamps from public responses', async () => {
    await seedRating({
      userId: OTHER_UID,
      username: OTHER_USERNAME,
      recipeId: RECIPE_ID,
      rating: 4,
      reviewText: 'A restored review',
      reviewCreatedAt: '1000',
      moderationHidden: false,
      moderatedBy: 'admin-uid-123',
      moderatedAt: new Date(),
    })

    const res = await request(app).get(`/api/getReviews?recipeId=${RECIPE_ID}`)
    expect(res.status).toBe(200)
    const review = res.body.reviews[0]
    expect(review).not.toHaveProperty('userId')
    expect(review).not.toHaveProperty('moderatedBy')
    expect(review).not.toHaveProperty('moderatedAt')
    expect(review).not.toHaveProperty('moderationHidden')
    expect(review).toMatchObject({ username: OTHER_USERNAME, rating: 4, reviewText: 'A restored review', isCurrentUser: false })
  })

  it('enriches reviews with author photoURL and displayName (or null if absent)', async () => {
    await getDB().collection('userProfiles').insertOne({ _id: 'rev-uid-1', publicPhotoURL: 'https://cdn/a1.jpg', publicName: 'Reviewer One' })
    await seedRating({ userId: 'rev-uid-1', username: 'r1', recipeId: RECIPE_ID, rating: 5, reviewText: 'Has identity', reviewCreatedAt: '2000' })
    await seedRating({ userId: 'ghost-uid', username: 'ghost', recipeId: RECIPE_ID, rating: 4, reviewText: 'No identity', reviewCreatedAt: '1000' })

    const res = await request(app).get(`/api/getReviews?recipeId=${RECIPE_ID}`)
    expect(res.status).toBe(200)
    const byText = Object.fromEntries(res.body.reviews.map((r) => [r.reviewText, r]))
    expect(byText['Has identity']).toMatchObject({ photoURL: 'https://cdn/a1.jpg', displayName: 'Reviewer One' })
    expect(byText['No identity']).toMatchObject({ photoURL: null, displayName: null })
  })

  it('withholds photoURL and displayName of a reviewer whose profile is private', async () => {
    await getDB().collection('userProfiles').insertMany([
      { _id: 'rev-private', publicPhotoURL: 'https://cdn/priv.jpg', publicName: 'Private Person', isPublic: false },
      { _id: 'rev-public', publicPhotoURL: 'https://cdn/pub.jpg', publicName: 'Public Person' },
    ])
    await seedRating({ userId: 'rev-private', username: 'priv', recipeId: RECIPE_ID, rating: 5, reviewText: 'Quiet', reviewCreatedAt: '2000' })
    await seedRating({ userId: 'rev-public', username: 'pub', recipeId: RECIPE_ID, rating: 4, reviewText: 'Loud', reviewCreatedAt: '1000' })

    const res = await request(app).get(`/api/getReviews?recipeId=${RECIPE_ID}`)
    expect(res.status).toBe(200)
    const byText = Object.fromEntries(res.body.reviews.map((r) => [r.reviewText, r]))
    expect(byText.Quiet).toMatchObject({ photoURL: null, displayName: null })
    expect(byText.Loud).toMatchObject({ photoURL: 'https://cdn/pub.jpg', displayName: 'Public Person' })
  })
})

// ─── GET /getSingleUserReviews ────────────────────────────────────────────────

describe('GET /getSingleUserReviews', () => {
  it('returns user reviews and flattens recipeTitle/recipeImage while stripping internal stamps', async () => {
    await getDB().collection('recipes').updateOne(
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
    await seedRating({ userId: OTHER_UID, username: OTHER_USERNAME, recipeId: RECIPE_ID, rating: 3, reviewText: 'Other', reviewCreatedAt: '2000' })

    const res = await request(app).get(`/api/getSingleUserReviews?username=${TEST_USERNAME}&returnRecipeData=true`)
    expect(res.status).toBe(200)
    expect(res.body.totalCount).toBe(1)
    const review = res.body.reviews[0]
    expect(review.recipeTitle).toBe('Review Test Recipe')
    expect(review.recipeImage).toBe('https://example.com/review-test.jpg')
    expect(review).not.toHaveProperty('userId')
    expect(review).not.toHaveProperty('moderatedBy')
    expect(review.recipeData).not.toHaveProperty('featuredBy')
    expect(review.recipeData).not.toHaveProperty('moderatedBy')
    expect(review.recipeData).not.toHaveProperty('publishUpdatedBy')
  })

  it('excludes soft-hidden-recipe ratings from both list and totalCount when returnRecipeData=true', async () => {
    await getDB().collection('recipes').insertOne({
      _id: 'recipe-hidden-001',
      title: 'Hidden Recipe',
      status: 'hidden',
      rating: { rateCount: 0, rateValue: 0 },
    })
    await seedRating({ userId: TEST_UID, username: TEST_USERNAME, recipeId: RECIPE_ID, rating: 4, reviewText: 'Visible', reviewCreatedAt: '1000' })
    await seedRating({ userId: TEST_UID, username: TEST_USERNAME, recipeId: 'recipe-hidden-001', rating: 5, reviewText: 'Hidden', reviewCreatedAt: '2000' })

    const res = await request(app).get(`/api/getSingleUserReviews?username=${TEST_USERNAME}&returnRecipeData=true`)
    expect(res.status).toBe(200)
    expect(res.body.reviews).toHaveLength(1)
    expect(res.body.totalCount).toBe(1)
    expect(res.body.reviews[0].recipeId).toBe(RECIPE_ID)
  })

  it('private profile (D2): returns empty list to anonymous and other signed-in callers', async () => {
    await getDB().collection('userProfiles').insertOne({ _id: TEST_UID, isPublic: false })
    await seedRating({ userId: TEST_UID, username: TEST_USERNAME, recipeId: RECIPE_ID, rating: 5, reviewText: 'Private', reviewCreatedAt: '1000' })

    const anon = await request(app).get(`/api/getSingleUserReviews?username=${TEST_USERNAME}&returnRecipeData=true`)
    expect(anon.status).toBe(200)
    expect(anon.body).toEqual({ reviews: [], totalCount: 0 })

    asUser(OTHER_UID)
    const other = await request(app).get(`/api/getSingleUserReviews?username=${TEST_USERNAME}`).set(AUTH_HEADER)
    expect(other.status).toBe(200)
    expect(other.body).toEqual({ reviews: [], totalCount: 0 })
  })

  it('private profile (D2): still shows the list to the owner and admins', async () => {
    await getDB().collection('userProfiles').insertOne({ _id: TEST_UID, isPublic: false })
    await seedRating({ userId: TEST_UID, username: TEST_USERNAME, recipeId: RECIPE_ID, rating: 5, reviewText: 'Private', reviewCreatedAt: '1000' })

    const owner = await request(app)
      .get(`/api/getSingleUserReviews?username=${TEST_USERNAME}&returnRecipeData=true`)
      .set(AUTH_HEADER)
    expect(owner.status).toBe(200)
    expect(owner.body.totalCount).toBe(1)

    asUser('admin-uid', { admin: true })
    const adminRes = await request(app)
      .get(`/api/getSingleUserReviews?username=${TEST_USERNAME}`)
      .set(AUTH_HEADER)
    expect(adminRes.status).toBe(200)
    expect(adminRes.body.totalCount).toBe(1)
  })
})

// ─── D1: review identity keyed on userId ──────────────────────────────────────

describe('D1: review identity keyed on userId', () => {
  const STALE_HANDLE = 'old-handle'

  it('lets the author edit their review by uid even when the stored username is stale', async () => {
    await seedRating({
      userId: TEST_UID,
      username: STALE_HANDLE,
      recipeId: RECIPE_ID,
      rating: 4,
      reviewText: 'before',
      reviewCreatedAt: '1000',
      reviewLastUpdated: '1000',
    })

    const res = await request(app).post(`/api/editReview?recipeId=${RECIPE_ID}&text=after`).set(AUTH_HEADER)
    expect(res.status).toBe(200)
    const doc = await getDB().collection('ratings').findOne({ userId: TEST_UID, recipeId: RECIPE_ID })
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

    await request(app).post('/api/newReview').set(AUTH_HEADER).send({ recipeId: RECIPE_ID, reviewText: 'updated' })

    const docs = await getDB().collection('ratings').find({ userId: TEST_UID, recipeId: RECIPE_ID }).toArray()
    expect(docs).toHaveLength(1)
    expect(docs[0].reviewText).toBe('updated')
  })
})

// ─── Concurrent delete races (CR-19) & moderation tombstones (AC-9) ───────────

describe('review/rating delete races (CR-19) and moderation tombstones (AC-9)', () => {
  const ratings = () => getDB().collection('ratings')
  const ownDoc = () => ratings().findOne({ userId: TEST_UID, recipeId: RECIPE_ID })
  const seedOwn = (fields) =>
    ratings().insertOne({
      userId: TEST_UID,
      username: TEST_USERNAME,
      recipeId: RECIPE_ID,
      rating: null,
      ratingLastUpdated: '',
      reviewText: '',
      reviewCreatedAt: '',
      reviewLastUpdated: '',
      ...fields,
    })

  const raceBeforeDelete = (concurrentWrite) => {
    const realDeleteOne = Collection.prototype.deleteOne
    return jest
      .spyOn(Collection.prototype, 'deleteOne')
      .mockImplementationOnce(async function (...args) {
        await concurrentWrite()
        return realDeleteOne.apply(this, args)
      })
  }

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('CR-19: deleteReview keeps a rating that lands concurrently after the read', async () => {
    await seedOwn({ reviewText: 'Review only', reviewCreatedAt: 1000, reviewLastUpdated: 1000 })
    raceBeforeDelete(() =>
      ratings().updateOne({ userId: TEST_UID, recipeId: RECIPE_ID }, { $set: { rating: 4 } })
    )

    const res = await request(app).delete(`/api/deleteReview?recipeId=${RECIPE_ID}`).set(AUTH_HEADER)
    expect(res.status).toBe(200)
    const doc = await ownDoc()
    expect(doc).not.toBeNull()
    expect(doc.rating).toBe(4)
    expect(doc.reviewText).toBe('')
  })

  it('CR-19: removeRating keeps a review that lands concurrently after the read', async () => {
    await seedOwn({ rating: 3, ratingLastUpdated: new Date() })
    raceBeforeDelete(() =>
      ratings().updateOne({ userId: TEST_UID, recipeId: RECIPE_ID }, { $set: { reviewText: 'Just posted' } })
    )

    const res = await request(app).delete(`/api/removeRating?recipeId=${RECIPE_ID}`).set(AUTH_HEADER)
    expect(res.status).toBe(200)
    const doc = await ownDoc()
    expect(doc).not.toBeNull()
    expect(doc.reviewText).toBe('Just posted')
    expect(doc.rating).toBeNull()
  })

  it('AC-9: deleting, removing rating, then reposting/re-rating a taken-down review stays hidden', async () => {
    await seedOwn({
      moderationHidden: true,
      moderatedBy: 'admin-uid',
      moderatedAt: new Date(),
      rating: 1,
      reviewText: 'Taken down',
      reviewCreatedAt: 1000,
    })

    for (const path of ['deleteReview', 'removeRating']) {
      expect((await request(app).delete(`/api/${path}?recipeId=${RECIPE_ID}`).set(AUTH_HEADER)).status).toBe(200)
    }
    expect(await ownDoc()).toMatchObject({ moderationHidden: true, reviewText: '', rating: null })

    await request(app).post('/api/newReview').set(AUTH_HEADER).send({ recipeId: RECIPE_ID, reviewText: 'Taken down' })
    await request(app).post(`/api/addRating?recipeId=${RECIPE_ID}&rating=1`).set(AUTH_HEADER)

    const list = await request(app).get(`/api/getReviews?recipeId=${RECIPE_ID}`)
    expect(list.body.totalCount).toBe(0)
    const recipe = await getDB().collection('recipes').findOne({ _id: RECIPE_ID })
    expect(recipe.rating.rateCount).toBe(0)
    expect((await ownDoc()).moderationHidden).toBe(true)
  })

  it('AC-9: admin restoring an emptied takedown removes the empty tombstone doc', async () => {
    await seedOwn({
      moderationHidden: true,
      moderatedBy: 'admin-uid',
      moderatedAt: new Date(),
      reviewText: '',
      rating: null,
    })
    asUser('admin-uid', { admin: true })

    const res = await request(app)
      .patch('/api/admin/reviews/moderation')
      .set(AUTH_HEADER)
      .send({ recipeId: RECIPE_ID, userId: TEST_UID, moderationHidden: false })

    expect(res.status).toBe(200)
    expect(await ownDoc()).toBeNull()
  })
})
