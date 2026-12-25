const request = require('supertest')
const admin = require('firebase-admin')
const app = require('../app')
const { getDB } = require('../db')
const { seedUser } = require('./helpers/seed')

const TEST_UID = 'test-uid'
const AUTH_HEADER = { Authorization: 'Bearer fake-test-token' }

afterEach(async () => {
  const db = getDB()
  await Promise.all([
    db.collection('usernames').deleteMany({}),
    db.collection('userProfiles').deleteMany({}),
    db.collection('users').deleteMany({}),
    db.collection('userRecipeData').deleteMany({}),
    db.collection('recipes').deleteMany({}),
    db.collection('recipeDrafts').deleteMany({}),
    db.collection('ratings').deleteMany({}),
    db.collection('reports').deleteMany({}),
    db.collection('auditLog').deleteMany({}),
    db.collection('bugReports').deleteMany({}),
  ])
  admin.__deleteUser.mockClear()
})

// ─── verifyToken — rejected / malformed tokens ───────────────────────────────

describe('verifyToken rejects bad tokens', () => {
  it('returns 401 with no DB side effect when verifyIdToken rejects (expired/garbage token)', async () => {
    admin.__verifyIdToken.mockRejectedValueOnce(new Error('Firebase ID token has expired'))

    const res = await request(app)
      .post('/api/setUsername?username=newuser')
      .set({ Authorization: 'Bearer garbage' })

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'Invalid or expired token' })
    expect(await getDB().collection('usernames').countDocuments({})).toBe(0)
  })

  it('returns 401 for a bare "Bearer" header with no token', async () => {
    const res = await request(app)
      .post('/api/setUsername?username=newuser')
      .set({ Authorization: 'Bearer' })

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'Missing or invalid Authorization header' })
    expect(await getDB().collection('usernames').countDocuments({})).toBe(0)
  })
})

// ─── GET /getUsername ─────────────────────────────────────────────────────────

describe('GET /getUsername', () => {
  it("ignores a userId query param and only returns the caller's own username", async () => {
    await seedUser(TEST_UID, 'testuser')
    await seedUser('other-uid', 'otheruser')

    const res = await request(app)
      .get('/api/getUsername?userId=other-uid')
      .set(AUTH_HEADER)

    expect(res.status).toBe(200)
    expect(res.body).toBe('testuser')
  })
})

// ─── GET /getProfile ──────────────────────────────────────────────────────────

describe('GET /getProfile', () => {
  it("returns the caller's own profile, never another user's", async () => {
    await getDB()
      .collection('userProfiles')
      .insertOne({ _id: 'other-uid', bio: 'secret', location: 'NYC', isPublic: false })

    const res = await request(app).get('/api/getProfile').set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ bio: '', location: '', isPublic: true })
  })
})

// ─── POST /setUsername ────────────────────────────────────────────────────────

describe('POST /setUsername', () => {
  it('stores a lowercased username_lower while preserving original casing', async () => {
    const res = await request(app)
      .post('/api/setUsername?username=NewUser')
      .set(AUTH_HEADER)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ success: true })

    const doc = await getDB().collection('usernames').findOne({ _id: TEST_UID })
    expect(doc.username).toBe('NewUser')
    expect(doc.username_lower).toBe('newuser')
  })

  it('returns 409 for a case-variant of a name taken by another user', async () => {
    await seedUser('other-uid', 'taken')

    const res = await request(app)
      .post('/api/setUsername?username=TAKEN')
      .set(AUTH_HEADER)

    expect(res.status).toBe(409)
  })

  it('allows a user to set their existing username without conflict (409)', async () => {
    await seedUser(TEST_UID, 'myname')

    const res = await request(app)
      .post('/api/setUsername?username=myname')
      .set(AUTH_HEADER)

    expect(res.status).toBe(200)
  })

  it('rejects a handle with an invisible or disallowed character (400)', async () => {
    for (const bad of ['john\u200Bsmith', 'john@smith']) {
      const res = await request(app)
        .post(`/api/setUsername?username=${encodeURIComponent(bad)}`)
        .set(AUTH_HEADER)
      expect(res.status).toBe(400)
    }
    expect(await getDB().collection('usernames').findOne({ _id: TEST_UID })).toBeNull()
  })

  // AC-17: a blocked word split by the allowed separators.
  it('blocks a split blocked word (422)', async () => {
    for (const username of ['fu.ck', 'nig_ger', 'sh-it']) {
      const res = await request(app)
        .post(`/api/setUsername?username=${encodeURIComponent(username)}`)
        .set(AUTH_HEADER)
      expect(res.status).toBe(422)
    }
    expect(await getDB().collection('usernames').findOne({ _id: TEST_UID })).toBeNull()
  })

  it('accepts a handle whose words only meet into a blocked word', async () => {
    for (const username of ['chris.luther', 'hiroshi_tanaka', 'shi.tao']) {
      const res = await request(app)
        .post(`/api/setUsername?username=${encodeURIComponent(username)}`)
        .set(AUTH_HEADER)
      expect(res.status).toBe(200)
      await getDB().collection('usernames').deleteMany({})
    }
  })

  describe('rename propagation', () => {
    it("rewrites the user's ratings (matched by userId) to the new username", async () => {
      await seedUser(TEST_UID, 'oldname')
      const db = getDB()
      await db
        .collection('ratings')
        .insertOne({ userId: TEST_UID, username: 'oldname', recipeId: 'r1', rating: 5 })

      const res = await request(app)
        .post('/api/setUsername?username=newname')
        .set(AUTH_HEADER)
      expect(res.status).toBe(200)

      expect(await db.collection('ratings').findOne({ username: 'oldname' })).toBeNull()
      const moved = await db.collection('ratings').findOne({ userId: TEST_UID })
      expect(moved.recipeId).toBe('r1')
      expect(moved.username).toBe('newname')
    })

    it('does not rewrite a legacy rating row that has no userId', async () => {
      await seedUser(TEST_UID, 'oldname')
      const db = getDB()
      await db
        .collection('ratings')
        .insertOne({ username: 'oldname', recipeId: 'legacy1', rating: 5 })

      const res = await request(app)
        .post('/api/setUsername?username=newname')
        .set(AUTH_HEADER)
      expect(res.status).toBe(200)

      const legacy = await db.collection('ratings').findOne({ recipeId: 'legacy1' })
      expect(legacy.username).toBe('oldname')
    })

    it('rewrites reportedUsername on open review reports', async () => {
      await seedUser(TEST_UID, 'oldname')
      const db = getDB()
      await db.collection('reports').insertOne({
        targetType: 'review',
        reportedUsername: 'oldname',
        reportedUid: TEST_UID,
        recipeId: 'r1',
        status: 'open',
      })

      await request(app)
        .post('/api/setUsername?username=newname')
        .set(AUTH_HEADER)

      const report = await db.collection('reports').findOne({ recipeId: 'r1' })
      expect(report.reportedUsername).toBe('newname')
    })
  })
})

// ─── POST /updateProfile & POST /updatePrivacy ───────────────────────────────

describe('POST /updateProfile & POST /updatePrivacy', () => {
  it('blocks a suspended user from editing their profile (403)', async () => {
    await getDB()
      .collection('users')
      .insertOne({ _id: TEST_UID, status: 'suspended' })

    const res = await request(app)
      .post('/api/updateProfile')
      .set(AUTH_HEADER)
      .send({ bio: 'sneaky edit', location: '' })

    expect(res.status).toBe(403)
    expect(res.body.code).toBe('ACCOUNT_SUSPENDED')
  })

  it('blocks a banned user from changing privacy (403)', async () => {
    await getDB()
      .collection('users')
      .insertOne({ _id: TEST_UID, status: 'banned' })

    const res = await request(app)
      .post('/api/updatePrivacy')
      .set(AUTH_HEADER)
      .send({ isPublic: true, hideLocation: false })

    expect(res.status).toBe(403)
    expect(res.body.code).toBe('ACCOUNT_BANNED')
  })

  it('updatePrivacy does not clobber existing bio/location', async () => {
    await getDB()
      .collection('userProfiles')
      .insertOne({ _id: TEST_UID, bio: 'keep me', location: 'PDX' })

    await request(app)
      .post('/api/updatePrivacy')
      .set(AUTH_HEADER)
      .send({ isPublic: false, hideLocation: false })

    const doc = await getDB()
      .collection('userProfiles')
      .findOne({ _id: TEST_UID })
    expect(doc.bio).toBe('keep me')
    expect(doc.location).toBe('PDX')
  })
})

// ─── GET /exportMyData ───────────────────────────────────────────────────────

describe('GET /exportMyData', () => {
  it('hydrates saved-recipe references into full recipe bodies and nulls deleted refs', async () => {
    await seedUser(TEST_UID, 'saver')
    const db = getDB()
    await db
      .collection('recipes')
      .insertOne({ _id: 'saved-1', userId: 'other', title: 'Saved Soup', status: 'published' })
    await db.collection('userRecipeData').insertOne({
      _id: TEST_UID,
      savedRecipes: [
        { recipeId: 'saved-1', dateSaved: '100' },
        { recipeId: 'missing', dateSaved: '200' },
      ],
    })

    const res = await request(app).get('/api/exportMyData').set(AUTH_HEADER)

    expect(res.status).toBe(200)
    const [hit, miss] = res.body.savedRecipes
    expect(hit.recipeId).toBe('saved-1')
    expect(hit.dateSaved).toBe('100')
    expect(hit.recipe.title).toBe('Saved Soup')
    expect(miss.recipeId).toBe('missing')
    expect(miss.dateSaved).toBe('200')
    expect(miss.recipe).toBeNull()
  })

  it('does not leak the body of a saved recipe that was later hidden', async () => {
    await seedUser(TEST_UID, 'saver')
    const db = getDB()
    await db
      .collection('recipes')
      .insertOne({ _id: 'hidden-1', userId: 'other', title: 'Gone', status: 'hidden' })
    await db
      .collection('userRecipeData')
      .insertOne({ _id: TEST_UID, savedRecipes: [{ recipeId: 'hidden-1', dateSaved: '1' }] })

    const res = await request(app).get('/api/exportMyData').set(AUTH_HEADER)

    expect(res.body.savedRecipes).toHaveLength(1)
    expect(res.body.savedRecipes[0].recipeId).toBe('hidden-1')
    expect(res.body.savedRecipes[0].recipe).toBeNull()
  })

  it("does not leak another user's admin moderation stamps into the hydrated body", async () => {
    await seedUser(TEST_UID, 'saver')
    const db = getDB()
    await db.collection('recipes').insertOne({
      _id: 'stamped-1',
      userId: 'other',
      title: 'Stamped Stew',
      status: 'published',
      ingredients: [{ name: 'water' }],
      moderatedBy: 'admin-uid-1',
      moderatedAt: '2026-01-01',
      featuredBy: 'admin-uid-2',
      featuredAt: '2026-01-02',
      publishUpdatedBy: 'admin-uid-3',
      publishUpdatedAt: '2026-01-03',
    })
    await db
      .collection('userRecipeData')
      .insertOne({ _id: TEST_UID, savedRecipes: [{ recipeId: 'stamped-1', dateSaved: '1' }] })

    const res = await request(app).get('/api/exportMyData').set(AUTH_HEADER)

    const { recipe } = res.body.savedRecipes[0]
    expect(recipe.title).toBe('Stamped Stew')
    for (const field of [
      'moderatedBy',
      'moderatedAt',
      'featuredBy',
      'featuredAt',
      'publishUpdatedBy',
      'publishUpdatedAt',
    ]) {
      expect(recipe).not.toHaveProperty(field)
    }
  })

  it("strips admin moderation stamps from the user's OWN recipes and drafts", async () => {
    await seedUser(TEST_UID, 'exporter')
    const db = getDB()
    const STAMPS = {
      moderatedBy: 'admin-uid-1',
      moderatedAt: '2026-01-01',
      featuredBy: 'admin-uid-2',
      featuredAt: '2026-01-02',
      publishUpdatedBy: 'admin-uid-3',
      publishUpdatedAt: '2026-01-03',
    }
    await db.collection('recipes').insertOne({
      _id: 'own-1',
      userId: TEST_UID,
      title: 'My Stew',
      description: 'a private note the whitelist would drop',
      ...STAMPS,
    })
    await db.collection('recipeDrafts').insertOne({
      _id: 'draft-1',
      userId: TEST_UID,
      title: 'My Draft',
      description: 'draft note',
      ...STAMPS,
    })

    const res = await request(app).get('/api/exportMyData').set(AUTH_HEADER)

    expect(res.status).toBe(200)
    const [ownRecipe] = res.body.recipes
    const [ownDraft] = res.body.drafts
    expect(ownRecipe.title).toBe('My Stew')
    expect(ownRecipe.description).toBe('a private note the whitelist would drop')
    expect(ownDraft.title).toBe('My Draft')
    for (const field of Object.keys(STAMPS)) {
      expect(ownRecipe).not.toHaveProperty(field)
      expect(ownDraft).not.toHaveProperty(field)
    }
  })

  it("strips the admin moderation stamps from the user's ratings but keeps the hidden flag (CR-17)", async () => {
    await seedUser(TEST_UID, 'exporter')
    await getDB().collection('ratings').insertOne({
      userId: TEST_UID,
      username: 'exporter',
      recipeId: 'r1',
      rating: 2,
      reviewText: 'taken down',
      moderationHidden: true,
      moderatedBy: 'admin-uid-1',
      moderatedAt: new Date('2026-01-01'),
    })

    const res = await request(app).get('/api/exportMyData').set(AUTH_HEADER)

    const [rating] = res.body.ratings
    expect(rating.reviewText).toBe('taken down')
    expect(rating.moderationHidden).toBe(true)
    expect(rating).not.toHaveProperty('moderatedBy')
    expect(rating).not.toHaveProperty('moderatedAt')
  })

  it('includes the collection definitions and the made list (CR-36)', async () => {
    const collection = { id: 'c1', name: 'Weeknight', createdAt: '100' }
    await getDB().collection('userRecipeData').insertOne({
      _id: TEST_UID,
      madeRecipes: [{ recipeId: 'r2' }],
      collections: [collection],
    })

    const res = await request(app).get('/api/exportMyData').set(AUTH_HEADER)

    expect(res.body.collections).toEqual([collection])
    expect(res.body.madeRecipes).toEqual([{ recipeId: 'r2' }])
  })
})

// ─── POST /deleteAccount ─────────────────────────────────────────────────────

describe('POST /deleteAccount', () => {
  it('deletes the user across every collection and removes the Firebase account', async () => {
    await seedUser(TEST_UID, 'goner')
    const db = getDB()
    await db.collection('userProfiles').insertOne({ _id: TEST_UID, bio: 'bye' })
    await db.collection('users').insertOne({ _id: TEST_UID, status: 'active' })
    await db.collection('userRecipeData').insertOne({ _id: TEST_UID, savedRecipes: [] })
    await db.collection('recipes').insertOne({ _id: 'r1', userId: TEST_UID })
    await db.collection('recipeDrafts').insertOne({ _id: 'd1', userId: TEST_UID })
    await db.collection('ratings').insertOne({ userId: TEST_UID, username: 'goner', recipeId: 'r1', rating: 4 })

    const res = await request(app).post('/api/deleteAccount').set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ success: true })

    expect(await db.collection('usernames').findOne({ _id: TEST_UID })).toBeNull()
    expect(await db.collection('userProfiles').findOne({ _id: TEST_UID })).toBeNull()
    expect(await db.collection('users').findOne({ _id: TEST_UID })).toBeNull()
    expect(await db.collection('userRecipeData').findOne({ _id: TEST_UID })).toBeNull()
    expect(await db.collection('recipes').findOne({ userId: TEST_UID })).toBeNull()
    expect(await db.collection('recipeDrafts').findOne({ userId: TEST_UID })).toBeNull()
    expect(await db.collection('ratings').findOne({ username: 'goner' })).toBeNull()
    expect(admin.__deleteUser).toHaveBeenCalledWith(TEST_UID)
  })

  describe('cascade (D2/D4/D5/D6)', () => {
    const KEEPER_UID = 'keeper-uid'
    const ORIGINAL_BUCKET = process.env.FIREBASE_STORAGE_BUCKET

    beforeAll(() => {
      process.env.FIREBASE_STORAGE_BUCKET = 'test-bucket'
    })
    afterAll(() => {
      if (ORIGINAL_BUCKET === undefined) delete process.env.FIREBASE_STORAGE_BUCKET
      else process.env.FIREBASE_STORAGE_BUCKET = ORIGINAL_BUCKET
    })

    const seedCascade = async () => {
      const db = getDB()
      await seedUser(TEST_UID, 'goner')
      await seedUser(KEEPER_UID, 'keeper')
      await db.collection('users').insertOne({ _id: TEST_UID, status: 'active' })

      await db.collection('recipes').insertMany([
        { _id: 'owned', userId: TEST_UID, recipeImage: `https://firebasestorage.googleapis.com/v0/b/test-bucket/o/recipeImages%2F${TEST_UID}%2Fowned.jpg?alt=media&token=t` },
        { _id: 'kept', userId: KEEPER_UID, rating: { rateCount: 0, rateValue: 0 } },
      ])

      await db.collection('userRecipeData').insertMany([
        { _id: TEST_UID, savedRecipes: [{ recipeId: 'kept' }], madeRecipes: [], userRecipes: [{ recipeId: 'owned' }] },
        { _id: KEEPER_UID, savedRecipes: [{ recipeId: 'owned' }], madeRecipes: [{ recipeId: 'owned' }], userRecipes: [{ recipeId: 'kept' }] },
      ])

      await db.collection('ratings').insertMany([
        { userId: KEEPER_UID, username: 'keeper', recipeId: 'owned', rating: 5 },
        { userId: KEEPER_UID, username: 'keeper', recipeId: 'kept', rating: 4 },
        { userId: TEST_UID, username: 'goner', recipeId: 'kept', rating: 2 },
      ])
      await db.collection('recipes').updateOne({ _id: 'kept' }, { $set: { rating: { rateCount: 2, rateValue: 3 } } })
    }

    beforeEach(() => admin.__deleteFile.mockClear())

    it("removes other users' ratings of the departing user's recipes (D2)", async () => {
      await seedCascade()
      await request(app).post('/api/deleteAccount').set(AUTH_HEADER)
      expect(await getDB().collection('ratings').countDocuments({ recipeId: 'owned' })).toBe(0)
    })

    it("pulls the deleted recipe from other users' saved/made lists (D6)", async () => {
      await seedCascade()
      await request(app).post('/api/deleteAccount').set(AUTH_HEADER)

      const keeper = await getDB().collection('userRecipeData').findOne({ _id: KEEPER_UID })
      expect(keeper.savedRecipes).toEqual([])
      expect(keeper.madeRecipes).toEqual([])
      expect(keeper.userRecipes).toEqual([{ recipeId: 'kept' }])
    })

    it('recomputes the aggregate of a surviving recipe the departing user reviewed (D4)', async () => {
      await seedCascade()
      await request(app).post('/api/deleteAccount').set(AUTH_HEADER)

      const db = getDB()
      expect(await db.collection('ratings').countDocuments({ recipeId: 'kept' })).toBe(1)
      const kept = await db.collection('recipes').findOne({ _id: 'kept' })
      expect(kept.rating).toEqual({
        rateCount: 1,
        rateValue: 4,
        breakdown: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 0 },
      })
    })

    it("deletes the departing user's recipe images and profile photo from Storage (D5)", async () => {
      admin.__deleteFiles.mockClear()
      await seedCascade()
      await request(app).post('/api/deleteAccount').set(AUTH_HEADER)
      const deleted = admin.__deleteFile.mock.calls.map(([p]) => p)
      expect(deleted).toEqual([
        `recipeImages/${TEST_UID}/owned.jpg`,
        `recipeImages/${TEST_UID}/owned_400x400.webp`,
        `recipeImages/${TEST_UID}/owned_800x800.webp`,
        `recipeImages/${TEST_UID}/owned_1600x1600.webp`,
        `profilePhotos/${TEST_UID}`,
      ])
      // The whole folder goes too, so a save the server refused leaves nothing.
      expect(admin.__deleteFiles).toHaveBeenCalledWith({ prefix: `recipeImages/${TEST_UID}/`, force: true })
    })

    // A photo in another of this project's buckets (prod's images are in the
    // old appspot.com one) gets that bucket swept too.
    it("sweeps the folder in each recipe photo's bucket, not only FIREBASE_STORAGE_BUCKET", async () => {
      const ORIGINAL_ACCOUNT = process.env.FIREBASE_SERVICE_ACCOUNT
      process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ project_id: 'prepify-test' })
      try {
        admin.__deleteFiles.mockClear()
        admin.__storageInstance.bucket.mockClear()
        await seedCascade()
        await getDB().collection('recipes').updateOne(
          { _id: 'owned' },
          { $set: { recipeImage: `https://firebasestorage.googleapis.com/v0/b/prepify-test.appspot.com/o/recipeImages%2F${TEST_UID}%2Fowned?alt=media&token=t` } }
        )
        await request(app).post('/api/deleteAccount').set(AUTH_HEADER)
        const folderSweeps = admin.__deleteFiles.mock.calls.filter(([o]) => o.prefix === `recipeImages/${TEST_UID}/`)
        expect(folderSweeps).toHaveLength(2)
        expect(admin.__storageInstance.bucket.mock.calls.map(([b]) => b)).toContain('prepify-test.appspot.com')
      } finally {
        if (ORIGINAL_ACCOUNT === undefined) delete process.env.FIREBASE_SERVICE_ACCOUNT
        else process.env.FIREBASE_SERVICE_ACCOUNT = ORIGINAL_ACCOUNT
      }
    })

    it('anonymizes reports the departing user filed, preserving the record (D6)', async () => {
      await seedCascade()
      const db = getDB()
      await db.collection('reports').insertOne({
        targetType: 'recipe',
        recipeId: 'kept',
        reporterUid: TEST_UID,
        reason: 'spam',
        status: 'open',
        createdAt: new Date(),
      })

      await request(app).post('/api/deleteAccount').set(AUTH_HEADER)

      const report = await db.collection('reports').findOne({ recipeId: 'kept' })
      expect(report).not.toBeNull()
      expect(report.reporterUid).toBeNull()
    })

    it("clears the departing user's identity from their bug reports, keeping the reports (CR-35)", async () => {
      await seedCascade()
      const db = getDB()
      await db.collection('bugReports').insertMany([
        { reporterUid: TEST_UID, reporterEmail: 'goner@example.com', description: 'mine', status: 'open' },
        { reporterUid: KEEPER_UID, reporterEmail: 'keeper@example.com', description: 'theirs', status: 'open' },
      ])

      await request(app).post('/api/deleteAccount').set(AUTH_HEADER)

      const mine = await db.collection('bugReports').findOne({ description: 'mine' })
      expect(mine).not.toBeNull()
      expect(mine.reporterUid).toBeNull()
      expect(mine.reporterEmail).toBeNull()
      const theirs = await db.collection('bugReports').findOne({ description: 'theirs' })
      expect(theirs.reporterUid).toBe(KEEPER_UID)
      expect(theirs.reporterEmail).toBe('keeper@example.com')
    })

    it("leaves another user's own recipe and review intact", async () => {
      await seedCascade()
      await request(app).post('/api/deleteAccount').set(AUTH_HEADER)

      const db = getDB()
      expect(await db.collection('recipes').findOne({ _id: 'kept' })).not.toBeNull()
      expect(
        await db.collection('ratings').findOne({ userId: KEEPER_UID, recipeId: 'kept' })
      ).not.toBeNull()
    })

    it('retries, alerts, and records a failed post-commit recompute instead of swallowing it', async () => {
      await seedCascade()
      const recipeRating = require('../util/recipeRating')
      const Sentry = require('@sentry/node')
      const recomputeSpy = jest
        .spyOn(recipeRating, 'recomputeRecipeRating')
        .mockRejectedValue(new Error('mongo down'))
      const sentrySpy = jest
        .spyOn(Sentry, 'captureException')
        .mockImplementation(() => {})

      try {
        const res = await request(app).post('/api/deleteAccount').set(AUTH_HEADER)

        expect(res.status).toBe(200)
        expect(admin.__deleteUser).toHaveBeenCalledWith(TEST_UID)
        expect(recomputeSpy).toHaveBeenCalledTimes(3)
        expect(recomputeSpy).toHaveBeenCalledWith(expect.anything(), 'kept')
        expect(sentrySpy).toHaveBeenCalledTimes(1)
        const entry = await getDB()
          .collection('auditLog')
          .findOne({ action: 'user.delete' })
        expect(entry.metadata.staleRatingRecipeIds).toEqual(['kept'])
      } finally {
        recomputeSpy.mockRestore()
        sentrySpy.mockRestore()
      }
    })
  })
})

// ─── POST /deleteAccount — recent sign-in (AC-15) ────────────────────────────

describe('POST /deleteAccount requires a recent sign-in', () => {
  const nowSec = () => Math.floor(Date.now() / 1000)

  afterEach(() => {
    admin.__resetClaims()
    admin.__resetRevoked()
  })

  it('refuses a token from a sign-in more than five minutes ago and deletes nothing', async () => {
    await seedUser(TEST_UID, 'goner')
    admin.__setClaims({ auth_time: nowSec() - 10 * 60 })

    const res = await request(app).post('/api/deleteAccount').set(AUTH_HEADER)

    expect(res.status).toBe(401)
    expect(res.body.code).toBe('REAUTH_REQUIRED')
    expect(admin.__deleteUser).not.toHaveBeenCalled()
    expect(await getDB().collection('usernames').findOne({ _id: TEST_UID })).not.toBeNull()
  })

  it('refuses a token with no auth_time', async () => {
    admin.__setClaims({ auth_time: undefined })
    const res = await request(app).post('/api/deleteAccount').set(AUTH_HEADER)
    expect(res.status).toBe(401)
    expect(res.body.code).toBe('REAUTH_REQUIRED')
    expect(admin.__deleteUser).not.toHaveBeenCalled()
  })

  it('accepts a token from a sign-in a minute ago', async () => {
    await seedUser(TEST_UID, 'goner')
    admin.__setClaims({ auth_time: nowSec() - 60 })

    const res = await request(app).post('/api/deleteAccount').set(AUTH_HEADER)

    expect(res.status).toBe(200)
    expect(admin.__deleteUser).toHaveBeenCalledWith(TEST_UID)
  })

  it('refuses a revoked token and deletes nothing', async () => {
    await seedUser(TEST_UID, 'goner')
    await admin.__revokeRefreshTokens(TEST_UID)

    const res = await request(app).post('/api/deleteAccount').set(AUTH_HEADER)

    expect(res.status).toBe(401)
    expect(admin.__deleteUser).not.toHaveBeenCalled()
    expect(await getDB().collection('usernames').findOne({ _id: TEST_UID })).not.toBeNull()
  })
})
