// Review and rating deletes (4e): a delete clears only its own field and the
// doc goes away only when it is empty at write time (CR-19), a taken-down doc
// survives a delete so a repost stays hidden (AC-9), and blank review text is
// rejected (CR-22). firebase-admin is auto-mocked; every request is TEST_UID.

const request = require('supertest')
const { Collection } = require('mongodb')
const app = require('../app')
const { getDB } = require('../db')

const TEST_UID = 'test-uid'
const RECIPE_ID = 'recipe-del-001'
const AUTH = { Authorization: 'Bearer fake-test-token' }

const ratings = () => getDB().collection('ratings')
const ownDoc = () => ratings().findOne({ userId: TEST_UID, recipeId: RECIPE_ID })
const seed = (fields) =>
  ratings().insertOne({
    userId: TEST_UID,
    username: 'testuser',
    recipeId: RECIPE_ID,
    rating: null,
    ratingLastUpdated: '',
    reviewText: '',
    reviewCreatedAt: '',
    reviewLastUpdated: '',
    ...fields,
  })

// Runs `concurrentWrite` right before the route's next deleteOne reaches the
// database, the window a second tab's write can land in.
const raceBeforeDelete = (concurrentWrite) => {
  const realDeleteOne = Collection.prototype.deleteOne
  return jest
    .spyOn(Collection.prototype, 'deleteOne')
    .mockImplementationOnce(async function (...args) {
      await concurrentWrite()
      return realDeleteOne.apply(this, args)
    })
}

beforeEach(async () => {
  const db = getDB()
  await db.collection('usernames').insertOne({ _id: TEST_UID, username: 'testuser', username_lower: 'testuser' })
  await db.collection('recipes').insertOne({ _id: RECIPE_ID, title: 'Delete Test', userId: 'author-uid' })
})

afterEach(async () => {
  jest.restoreAllMocks()
  require('firebase-admin').__resetClaims()
  const db = getDB()
  await Promise.all(['usernames', 'recipes', 'ratings'].map((c) => db.collection(c).deleteMany({})))
})

describe('concurrent write to the other field (CR-19)', () => {
  it('deleteReview keeps a rating that lands after the read', async () => {
    await seed({ reviewText: 'Review only', reviewCreatedAt: 1000, reviewLastUpdated: 1000 })
    raceBeforeDelete(() =>
      ratings().updateOne({ userId: TEST_UID, recipeId: RECIPE_ID }, { $set: { rating: 4 } })
    )

    const res = await request(app).delete(`/api/deleteReview?recipeId=${RECIPE_ID}`).set(AUTH)

    expect(res.status).toBe(200)
    const doc = await ownDoc()
    expect(doc).not.toBeNull()
    expect(doc.rating).toBe(4)
    expect(doc.reviewText).toBe('')
  })

  it('removeRating keeps a review that lands after the read', async () => {
    await seed({ rating: 3, ratingLastUpdated: new Date() })
    raceBeforeDelete(() =>
      ratings().updateOne({ userId: TEST_UID, recipeId: RECIPE_ID }, { $set: { reviewText: 'Just posted' } })
    )

    const res = await request(app).delete(`/api/removeRating?recipeId=${RECIPE_ID}`).set(AUTH)

    expect(res.status).toBe(200)
    const doc = await ownDoc()
    expect(doc).not.toBeNull()
    expect(doc.reviewText).toBe('Just posted')
    expect(doc.rating).toBeNull()
  })
})

describe('taken-down review (AC-9)', () => {
  const takenDown = { moderationHidden: true, moderatedBy: 'admin-uid', moderatedAt: new Date() }

  it('delete, remove rating, then repost and re-rate stays hidden', async () => {
    await seed({ ...takenDown, rating: 1, reviewText: 'Taken down', reviewCreatedAt: 1000 })

    for (const path of ['deleteReview', 'removeRating']) {
      const res = await request(app).delete(`/api/${path}?recipeId=${RECIPE_ID}`).set(AUTH)
      expect(res.status).toBe(200)
    }
    const tombstone = await ownDoc()
    expect(tombstone).toMatchObject({ moderationHidden: true, reviewText: '', rating: null })

    await request(app).post('/api/newReview').set(AUTH).send({ recipeId: RECIPE_ID, reviewText: 'Taken down' })
    await request(app).post(`/api/addRating?recipeId=${RECIPE_ID}&rating=1`).set(AUTH)

    const list = await request(app).get(`/api/getReviews?recipeId=${RECIPE_ID}`)
    expect(list.body.totalCount).toBe(0)
    const recipe = await getDB().collection('recipes').findOne({ _id: RECIPE_ID })
    expect(recipe.rating.rateCount).toBe(0)
    expect((await ownDoc()).moderationHidden).toBe(true)
  })

  it('a review-only takedown survives deleteReview', async () => {
    await seed({ ...takenDown, reviewText: 'Taken down', reviewCreatedAt: 1000 })

    const res = await request(app).delete(`/api/deleteReview?recipeId=${RECIPE_ID}`).set(AUTH)

    expect(res.status).toBe(200)
    expect(await ownDoc()).toMatchObject({ moderationHidden: true, reviewText: '' })
  })

  it('restoring a takedown the author emptied removes the empty doc', async () => {
    await seed({ ...takenDown, reviewText: '', rating: null })
    require('firebase-admin').__setClaims({ admin: true })

    const res = await request(app)
      .patch('/api/admin/reviews/moderation')
      .set(AUTH)
      .send({ recipeId: RECIPE_ID, userId: TEST_UID, moderationHidden: false })

    expect(res.status).toBe(200)
    expect(await ownDoc()).toBeNull()
  })
})

describe('blank review text (CR-22)', () => {
  it('newReview rejects whitespace-only text and writes nothing', async () => {
    const res = await request(app).post('/api/newReview').set(AUTH).send({ recipeId: RECIPE_ID, reviewText: '   ' })

    expect(res.status).toBe(400)
    expect(await ownDoc()).toBeNull()
  })

  it('editReview rejects empty text and keeps the old text', async () => {
    await seed({ reviewText: 'Keep me', reviewCreatedAt: 1000, reviewLastUpdated: 1000 })

    const res = await request(app).post('/api/editReview').set(AUTH).send({ recipeId: RECIPE_ID, text: '' })

    expect(res.status).toBe(400)
    expect((await ownDoc()).reviewText).toBe('Keep me')
  })
})
