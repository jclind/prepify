/**
 * Drafts CRUD, ownership isolation (IDOR), TOCTOU 25-cap, optimistic locking
 * (409 DRAFT_CONFLICT), and unload-flush `supersede: true`.
 */

const request = require('supertest')
const { ObjectId } = require('mongodb')
const app = require('../app')
const { getDB } = require('../db')

const AUTH_HEADER = { Authorization: 'Bearer fake-test-token' }
const TEST_UID = 'test-uid'

afterEach(async () => {
  await getDB().collection('recipeDrafts').deleteMany({})
})

async function seedDraft(overrides = {}) {
  const now = Date.now().toString()
  const doc = {
    _id: new ObjectId(),
    userId: TEST_UID,
    title: 'Draft title',
    ingredients: [],
    instructions: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
  await getDB().collection('recipeDrafts').insertOne(doc)
  return doc
}

describe('POST /api/drafts', () => {
  it('creates a draft owned by the caller and returns it', async () => {
    const res = await request(app)
      .post('/api/drafts')
      .set(AUTH_HEADER)
      .send({ title: 'WIP recipe', cuisine: 'Italian' })
    expect(res.status).toBe(201)
    expect(res.body.title).toBe('WIP recipe')
    expect(res.body.cuisine).toBe('Italian')
    expect(res.body.userId).toBe(TEST_UID)
    expect(res.body._id).toBeDefined()
    expect(res.body.createdAt).toBeDefined()
    expect(res.body.updatedAt).toBeDefined()
  })

  it('ignores client-supplied userId / _id', async () => {
    const res = await request(app)
      .post('/api/drafts')
      .set(AUTH_HEADER)
      .send({ title: 'x', userId: 'someone-else', _id: 'forced-id' })
    expect(res.status).toBe(201)
    expect(res.body.userId).toBe(TEST_UID)
    expect(res.body._id).not.toBe('forced-id')
  })

  it('holds the cap under concurrent POSTs (TOCTOU regression): 5 concurrent creates at 24 existing drafts land exactly 1, reject 4 with 409 DRAFT_LIMIT', async () => {
    const now = Date.now().toString()
    const mine = Array.from({ length: 24 }, (_, i) => ({
      _id: new ObjectId(),
      userId: TEST_UID,
      title: `draft ${i}`,
      createdAt: now,
      updatedAt: now,
    }))
    await getDB().collection('recipeDrafts').insertMany(mine)

    const responses = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        request(app)
          .post('/api/drafts')
          .set(AUTH_HEADER)
          .send({ title: `concurrent ${i}` })
      )
    )

    const succeeded = responses.filter((res) => res.status === 201)
    const rejected = responses.filter((res) => res.status === 409)
    expect(succeeded).toHaveLength(1)
    expect(rejected).toHaveLength(4)
    rejected.forEach((res) => expect(res.body.code).toBe('DRAFT_LIMIT'))

    const finalCount = await getDB()
      .collection('recipeDrafts')
      .countDocuments({ userId: TEST_UID })
    expect(finalCount).toBe(25)
  })

  it('still allows editing an existing draft when at the cap', async () => {
    const now = Date.now().toString()
    const mine = Array.from({ length: 25 }, (_, i) => ({
      _id: new ObjectId(),
      userId: TEST_UID,
      title: `draft ${i}`,
      createdAt: now,
      updatedAt: now,
    }))
    await getDB().collection('recipeDrafts').insertMany(mine)

    const res = await request(app)
      .put(`/api/drafts/${mine[0]._id}`)
      .set(AUTH_HEADER)
      .send({ title: 'edited at cap', updatedAt: now })
    expect(res.status).toBe(200)
    expect(res.body.title).toBe('edited at cap')
  })
})

describe('GET /api/drafts', () => {
  it("returns only the caller's drafts, newest-updated first", async () => {
    await seedDraft({ title: 'older', updatedAt: '1000' })
    await seedDraft({ title: 'newer', updatedAt: '2000' })
    await seedDraft({ title: 'theirs', userId: 'other-uid' })

    const res = await request(app).get('/api/drafts').set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body).toHaveLength(2)
    expect(res.body.map((d) => d.title)).toEqual(['newer', 'older'])
  })
})

describe('GET /api/drafts/:id', () => {
  it("forbids reading another user's draft", async () => {
    const draft = await seedDraft({ userId: 'other-uid' })
    const res = await request(app)
      .get(`/api/drafts/${draft._id}`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(403)
  })
})

describe('PUT /api/drafts/:id', () => {
  it('updates content and bumps updatedAt', async () => {
    const draft = await seedDraft({ title: 'before', updatedAt: '1000' })
    const res = await request(app)
      .put(`/api/drafts/${draft._id}`)
      .set(AUTH_HEADER)
      .send({ title: 'after', servings: 4, updatedAt: '1000' })
    expect(res.status).toBe(200)
    expect(res.body.title).toBe('after')
    expect(res.body.servings).toBe(4)
    expect(Number(res.body.updatedAt)).toBeGreaterThan(1000)
  })

  it("forbids updating another user's draft", async () => {
    const draft = await seedDraft({ userId: 'other-uid' })
    const res = await request(app)
      .put(`/api/drafts/${draft._id}`)
      .set(AUTH_HEADER)
      .send({ title: 'hijacked' })
    expect(res.status).toBe(403)
  })

  it('does not change userId/createdAt even if sent', async () => {
    const draft = await seedDraft({ createdAt: '500' })
    const res = await request(app)
      .put(`/api/drafts/${draft._id}`)
      .set(AUTH_HEADER)
      .send({
        title: 'x',
        userId: 'other-uid',
        createdAt: '999',
        updatedAt: draft.updatedAt,
      })
    expect(res.status).toBe(200)
    expect(res.body.userId).toBe(TEST_UID)
    expect(res.body.createdAt).toBe('500')
  })

  it("409s with DRAFT_CONFLICT + the current draft when updatedAt doesn't match — the two-tab clobber this closes (B5/D2)", async () => {
    const draft = await seedDraft({ title: 'original', updatedAt: '1000' })
    const tabA = await request(app)
      .put(`/api/drafts/${draft._id}`)
      .set(AUTH_HEADER)
      .send({ title: 'from tab A', updatedAt: '1000' })
    expect(tabA.status).toBe(200)

    const tabB = await request(app)
      .put(`/api/drafts/${draft._id}`)
      .set(AUTH_HEADER)
      .send({ title: 'from tab B', updatedAt: '1000' })
    expect(tabB.status).toBe(409)
    expect(tabB.body.code).toBe('DRAFT_CONFLICT')
    expect(tabB.body.draft.title).toBe('from tab A')

    const stored = await getDB()
      .collection('recipeDrafts')
      .findOne({ _id: draft._id })
    expect(stored.title).toBe('from tab A')
  })

  it('with supersede:true writes unconditionally, bypassing the updatedAt precondition without persisting the flag', async () => {
    const draft = await seedDraft({ title: 'original', updatedAt: '1000' })
    const ahead = await request(app)
      .put(`/api/drafts/${draft._id}`)
      .set(AUTH_HEADER)
      .send({ title: 'raced ahead', updatedAt: '1000' })
    expect(ahead.status).toBe(200)

    const flush = await request(app)
      .put(`/api/drafts/${draft._id}`)
      .set(AUTH_HEADER)
      .send({ title: 'flush wins', updatedAt: '1000', supersede: true })
    expect(flush.status).toBe(200)
    expect(flush.body.title).toBe('flush wins')

    const stored = await getDB()
      .collection('recipeDrafts')
      .findOne({ _id: draft._id })
    expect(stored.title).toBe('flush wins')
    expect(stored.supersede).toBeUndefined()
  })

  it('with supersede:true still 404s when the draft was deleted (a flush never resurrects it)', async () => {
    const res = await request(app)
      .put(`/api/drafts/${new ObjectId()}`)
      .set(AUTH_HEADER)
      .send({ title: 'flush after delete', updatedAt: '1000', supersede: true })
    expect(res.status).toBe(404)
  })

  it("with supersede:true still can't touch another user's draft (403)", async () => {
    const draft = await seedDraft({ userId: 'other-uid' })
    const res = await request(app)
      .put(`/api/drafts/${draft._id}`)
      .set(AUTH_HEADER)
      .send({ title: 'hijacked', updatedAt: '1000', supersede: true })
    expect(res.status).toBe(403)
  })
})

describe('DELETE /api/drafts/:id', () => {
  it('deletes the draft for its owner', async () => {
    const draft = await seedDraft()
    const res = await request(app)
      .delete(`/api/drafts/${draft._id}`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(200)
    const remaining = await getDB()
      .collection('recipeDrafts')
      .findOne({ _id: draft._id })
    expect(remaining).toBeNull()
  })

  it("forbids deleting another user's draft", async () => {
    const draft = await seedDraft({ userId: 'other-uid' })
    const res = await request(app)
      .delete(`/api/drafts/${draft._id}`)
      .set(AUTH_HEADER)
    expect(res.status).toBe(403)
  })
})
