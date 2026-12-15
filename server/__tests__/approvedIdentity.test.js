/**
 * Review fix D1 (AC-3): public names and photos come only from values the
 * server moderated. A client can write its own Firebase Auth displayName and
 * photoURL without the API, so nothing public may read them. The approved
 * values live in Mongo `userProfiles` (publicName, publicPhotoURL), and an
 * approved photo is a server-owned copy its owner can't overwrite.
 */

jest.mock('../util/textModeration', () => ({
  moderateText: jest.fn(),
  moderationEnabled: jest.fn(() => true),
}))
jest.mock('../util/imageModeration', () => ({
  moderateImage: jest.fn(),
  imageModerationEnabled: jest.fn(() => true),
}))

const request = require('supertest')
const admin = require('firebase-admin') // auto-mocked
const app = require('../app')
const { getDB } = require('../db')
const approvedIdentity = require('../util/approvedIdentity')
const { backfill } = require('../scripts/backfillPublicIdentity')
const { moderateText, moderationEnabled } = require('../util/textModeration')
const { moderateImage, imageModerationEnabled } = require('../util/imageModeration')
const { seedUser, seedRecipe, seedRating } = require('./helpers/seed')

const UID = 'test-uid'
const AUTH = { Authorization: 'Bearer fake-test-token' }
const CLEAN = { allowed: true, severity: 'clean', reason: null, category: null, source: 'openai' }
const BLOCKED = { allowed: false, severity: 'high', reason: 'x', category: 'adult', source: 'vision' }
const UNSCANNED = { allowed: false, severity: 'medium', reason: 'vision:unscanned', category: 'unscanned', source: 'error' }

const fbUrl = (path, token = 't') =>
  `https://firebasestorage.googleapis.com/v0/b/test-bucket/o/${encodeURIComponent(path)}?alt=media&token=${token}`
const UPLOAD = fbUrl(`profilePhotos/${UID}`)
const OLD_COPY = fbUrl(`approvedPhotos/${UID}/old-copy`)

const profiles = () => getDB().collection('userProfiles')
const updatePhoto = (photoURL) => request(app).post('/api/updatePhoto').set(AUTH).send({ photoURL })
const updateDisplayName = (displayName) =>
  request(app).post('/api/updateDisplayName').set(AUTH).send({ displayName })
const getProfile = async (username = 'chef') =>
  (await request(app).get(`/api/getPublicProfile?username=${username}`)).body

const failProfileWrites = () => {
  const db = getDB()
  const realCollection = db.collection.bind(db)
  return jest.spyOn(db, 'collection').mockImplementation((name, ...rest) =>
    name === 'userProfiles'
      ? { findOneAndUpdate: () => Promise.reject(new Error('mongo down')) }
      : realCollection(name, ...rest)
  )
}

beforeEach(async () => {
  jest.clearAllMocks()
  moderateText.mockReset().mockResolvedValue(CLEAN)
  moderateImage.mockReset().mockResolvedValue(CLEAN)
  await seedUser(UID, 'chef')
})

afterEach(async () => {
  admin.__resetUsers()
  const db = getDB()
  await Promise.all(
    ['usernames', 'userProfiles', 'recipes', 'ratings', 'users', 'auditLog', 'paidQuota'].map((c) =>
      db.collection(c).deleteMany({})
    )
  )
})

describe('a name and photo written straight to Firebase Auth', () => {
  beforeEach(() =>
    admin.__setUsers([{ uid: UID, displayName: 'Unmoderated Name', photoURL: 'https://evil.example/x.jpg' }])
  )

  it('do not show on the public profile', async () => {
    const body = await getProfile()
    expect(body.displayName).toBe('chef')
    expect(body.photoURL).toBeNull()
  })

  it('do not show on a recipe, even to their owner', async () => {
    await seedRecipe({ _id: 'r1', title: 'R', userId: UID })
    const res = await request(app).get('/api/getRecipe?id=r1').set(AUTH)
    expect(res.body.authorPhotoURL).toBeNull()
  })

  it('do not show on a review', async () => {
    await seedRating({ userId: UID, username: 'chef', recipeId: 'r1', rating: 5, reviewText: 'Good', reviewCreatedAt: '1' })
    const res = await request(app).get('/api/getReviews?recipeId=r1')
    expect(res.body.reviews[0]).toMatchObject({ displayName: null, photoURL: null })
  })

  it('do not replace an approved name and photo', async () => {
    await profiles().insertOne({ _id: UID, publicName: 'Approved', publicPhotoURL: OLD_COPY })
    const body = await getProfile()
    expect(body.displayName).toBe('Approved')
    expect(body.photoURL).toBe(OLD_COPY)
  })
})

describe('POST /updateDisplayName', () => {
  it('publishes the approved name', async () => {
    expect((await updateDisplayName(' Jane Cook ')).status).toBe(200)
    expect((await getProfile()).displayName).toBe('Jane Cook')
    expect(admin.__updateUser).toHaveBeenCalledWith(UID, { displayName: 'Jane Cook' })
  })

  it('a blocked name leaves the published one alone', async () => {
    await profiles().insertOne({ _id: UID, publicName: 'Approved' })
    moderateText.mockResolvedValue(BLOCKED)
    expect((await updateDisplayName('bad')).status).toBe(422)
    expect((await getProfile()).displayName).toBe('Approved')
  })

  it('a blank name removes the published one and the Auth one, unscanned', async () => {
    await profiles().insertOne({ _id: UID, publicName: 'Jane Cook' })
    expect((await updateDisplayName('   ')).status).toBe(200)
    expect((await getProfile()).displayName).toBe('chef')
    expect((await profiles().findOne({ _id: UID })).publicName).toBeNull()
    expect(admin.__updateUser).toHaveBeenCalledWith(UID, { displayName: null })
    expect(moderateText).not.toHaveBeenCalled()
  })

  it('refuses a name that is not a string', async () => {
    expect((await updateDisplayName(null)).status).toBe(400)
    expect(admin.__updateUser).not.toHaveBeenCalled()
  })

  // Settings only sends a name that differs from the Auth one. If Auth changed
  // and publishing didn't, the user could never save that name again.
  it('leaves Auth alone when publishing fails', async () => {
    const spy = failProfileWrites()
    expect((await updateDisplayName('Jane Cook')).status).toBe(500)
    spy.mockRestore()
    expect(admin.__updateUser).not.toHaveBeenCalled()
  })
})

describe('POST /updatePhoto', () => {
  it('copies the upload, scans the copy, and publishes the copy', async () => {
    const res = await updatePhoto(UPLOAD)
    expect(res.status).toBe(200)

    const [from, to] = admin.__copyFile.mock.calls[0]
    expect(from).toBe(`profilePhotos/${UID}`)
    expect(to).toMatch(new RegExp(`^approvedPhotos/${UID}/[0-9a-f-]{36}$`))
    // The path isn't readable under storage.rules, so the URL needs its token.
    const token = admin.__setFileMetadata.mock.calls[0][1].metadata.firebaseStorageDownloadTokens
    const copyUrl = fbUrl(to, token)
    expect(admin.__setFileMetadata.mock.calls[0][0]).toBe(to)

    expect(moderateImage).toHaveBeenCalledTimes(1)
    expect(moderateImage).toHaveBeenCalledWith(copyUrl, 'profile.photo')
    expect(admin.__copyFile.mock.invocationCallOrder[0]).toBeLessThan(
      moderateImage.mock.invocationCallOrder[0]
    )
    expect(res.body.photoURL).toBe(copyUrl)
    expect(admin.__updateUser).toHaveBeenCalledWith(UID, { photoURL: copyUrl })
    expect((await getProfile()).photoURL).toBe(copyUrl)
    expect(admin.__deleteFile).not.toHaveBeenCalled()
  })

  it.each([['blocked', BLOCKED], ['unscanned', UNSCANNED]])(
    'deletes the copy of a %s photo and keeps the published one',
    async (_, verdict) => {
      await profiles().insertOne({ _id: UID, publicPhotoURL: OLD_COPY })
      moderateImage.mockResolvedValue(verdict)
      expect((await updatePhoto(UPLOAD)).status).toBe(422)
      expect(admin.__deleteFile.mock.calls).toEqual([[admin.__copyFile.mock.calls[0][1]]])
      expect(admin.__updateUser).not.toHaveBeenCalled()
      expect((await getProfile()).photoURL).toBe(OLD_COPY)
    }
  )

  it('deletes the previous copy when the photo is replaced', async () => {
    await profiles().insertOne({ _id: UID, publicPhotoURL: OLD_COPY })
    expect((await updatePhoto(UPLOAD)).status).toBe(200)
    expect(admin.__deleteFile.mock.calls).toEqual([[`approvedPhotos/${UID}/old-copy`]])
  })

  it('unpublishes and deletes the copy when the photo is cleared', async () => {
    await profiles().insertOne({ _id: UID, publicPhotoURL: OLD_COPY })
    expect((await updatePhoto('')).status).toBe(200)
    expect((await getProfile()).photoURL).toBeNull()
    expect(admin.__updateUser).toHaveBeenCalledWith(UID, { photoURL: null })
    expect(admin.__deleteFile.mock.calls).toEqual([[`approvedPhotos/${UID}/old-copy`]])
    expect(moderateImage).not.toHaveBeenCalled()
  })

  it('returns 400, with no scan or automod record, when the upload is missing', async () => {
    admin.__copyFile.mockRejectedValueOnce(Object.assign(new Error('No such object'), { code: 404 }))
    expect((await updatePhoto(UPLOAD)).status).toBe(400)
    expect(moderateImage).not.toHaveBeenCalled()
    expect(admin.__updateUser).not.toHaveBeenCalled()
    expect(await getDB().collection('auditLog').countDocuments({})).toBe(0)
  })

  it('publishes nothing when the copy fails, or its URL cannot be set up', async () => {
    admin.__copyFile.mockRejectedValueOnce(new Error('storage down'))
    expect((await updatePhoto(UPLOAD)).status).toBe(500)
    admin.__setFileMetadata.mockRejectedValueOnce(new Error('storage down'))
    expect((await updatePhoto(UPLOAD)).status).toBe(500)
    expect(admin.__deleteFile.mock.calls).toEqual([[admin.__copyFile.mock.calls[1][1]]])
    expect(moderateImage).not.toHaveBeenCalled()
    expect((await getProfile()).photoURL).toBeNull()
  })

  it('leaves Auth alone when publishing fails, and deletes the copy', async () => {
    const spy = failProfileWrites()
    expect((await updatePhoto(UPLOAD)).status).toBe(500)
    spy.mockRestore()
    expect(admin.__updateUser).not.toHaveBeenCalled()
    expect(admin.__deleteFile.mock.calls).toEqual([[admin.__copyFile.mock.calls[0][1]]])
  })

  it('keeps both the published copy and the one Auth still shows when the Auth update fails', async () => {
    await profiles().insertOne({ _id: UID, publicPhotoURL: OLD_COPY })
    admin.__updateUser.mockRejectedValueOnce(new Error('auth down'))
    expect((await updatePhoto(UPLOAD)).status).toBe(500)
    expect((await getProfile()).photoURL).toContain(encodeURIComponent(admin.__copyFile.mock.calls[0][1]))
    expect(admin.__deleteFile).not.toHaveBeenCalled()
  })
})

describe('POST /deleteAccount', () => {
  it("deletes the approved copies along with the upload", async () => {
    expect((await request(app).post('/api/deleteAccount').set(AUTH)).status).toBe(200)
    expect(admin.__deleteFiles).toHaveBeenCalledWith({ prefix: `approvedPhotos/${UID}/` })
    expect(admin.__deleteFile).toHaveBeenCalledWith(`profilePhotos/${UID}`)
  })
})

describe('GET /exportMyData', () => {
  it('includes the published name and photo', async () => {
    await profiles().insertOne({ _id: UID, publicName: 'Approved', publicPhotoURL: OLD_COPY })
    const res = await request(app).get('/api/exportMyData').set(AUTH)
    expect(JSON.parse(res.text).profile).toMatchObject({ publicName: 'Approved', publicPhotoURL: OLD_COPY })
  })
})

describe('scripts/backfillPublicIdentity', () => {
  const lines = []
  const run = (apply) => backfill(getDB(), { apply, log: (line) => lines.push(line) })

  beforeEach(async () => {
    lines.length = 0
    admin.__setUsers([
      { uid: UID, displayName: '$name', photoURL: UPLOAD },
      { uid: 'set', displayName: 'Other', photoURL: fbUrl('profilePhotos/set') },
      { uid: 'elsewhere', displayName: ' ', photoURL: 'https://evil.example/x.jpg' },
      { uid: 'nameless', displayName: 'Nobody yet' },
    ])
    await seedUser('set', 'set')
    await seedUser('elsewhere', 'elsewhere')
    // Has a name, and removed their photo.
    await profiles().insertOne({ _id: 'set', publicName: 'Chosen', publicPhotoURL: null })
  })

  it('a dry run only reads', async () => {
    expect(await run(false)).toEqual({
      users: 4,
      'no username yet': 1,
      name: { 'to check': 1, 'already set': 1, rejected: 1 },
      photo: { 'to check': 1, 'already set': 1, unsupported: 1 },
    })
    expect(moderateText).not.toHaveBeenCalled()
    expect(moderateImage).not.toHaveBeenCalled()
    expect(admin.__copyFile).not.toHaveBeenCalled()
    expect(await profiles().countDocuments({})).toBe(1)
  })

  it('--apply publishes what passes, as a copy, and is a no-op the second time', async () => {
    const counts = await run(true)
    expect(counts.name).toEqual({ approved: 1, 'already set': 1, rejected: 1 })
    expect(counts.photo).toEqual({ approved: 1, 'already set': 1, unsupported: 1 })
    const doc = await profiles().findOne({ _id: UID })
    expect(doc.publicName).toBe('$name')
    expect(doc.publicPhotoURL).toContain(encodeURIComponent(`approvedPhotos/${UID}/`))
    expect(await profiles().findOne({ _id: 'set' })).toEqual({ _id: 'set', publicName: 'Chosen', publicPhotoURL: null })
    expect(await profiles().findOne({ _id: 'elsewhere' })).toBeNull()

    moderateImage.mockClear()
    expect((await run(true)).photo).toEqual({ 'already set': 2, unsupported: 1 })
    expect(moderateImage).not.toHaveBeenCalled()
  })

  it('publishes nothing that was blocked or could not be checked, and logs no name or URL', async () => {
    moderateText.mockResolvedValue({ ...CLEAN, source: 'error' })
    moderateImage.mockResolvedValue(BLOCKED)
    const counts = await run(true)
    expect(counts.name.failed).toBe(1)
    expect(counts.photo.rejected).toBe(1)
    expect(await profiles().findOne({ _id: UID })).toBeNull()
    expect(admin.__deleteFile).toHaveBeenCalledWith(admin.__copyFile.mock.calls[0][1])
    expect(lines).toEqual([
      `  ${UID}: name failed`,
      `  ${UID}: photo rejected`,
      '  elsewhere: name rejected',
      '  elsewhere: photo unsupported',
    ])
  })

  it('does not overwrite a photo the user set while theirs was being checked', async () => {
    moderateImage.mockImplementation(async () => {
      await profiles().insertOne({ _id: UID, publicPhotoURL: OLD_COPY })
      return CLEAN
    })
    moderateText.mockResolvedValue({ ...CLEAN, source: 'error' })
    expect((await run(true)).photo['already set']).toBe(2)
    expect((await profiles().findOne({ _id: UID })).publicPhotoURL).toBe(OLD_COPY)
    expect(admin.__deleteFile).toHaveBeenCalledWith(admin.__copyFile.mock.calls[0][1])
  })

  it('publishes nothing for an account deleted while it was being checked', async () => {
    const forget = () => getDB().collection('usernames').deleteOne({ _id: UID })
    moderateText.mockImplementation(async () => (await forget(), CLEAN))
    await run(true)
    expect(await profiles().findOne({ _id: UID })).toBeNull()
    expect(admin.__deleteFile).toHaveBeenCalledWith(admin.__copyFile.mock.calls[0][1])
  })

  it.each([[moderationEnabled], [imageModerationEnabled]])('--apply refuses to run unmoderated', async (enabled) => {
    enabled.mockReturnValueOnce(false)
    await expect(run(true)).rejects.toThrow('moderation services')
    expect(admin.__copyFile).not.toHaveBeenCalled()
  })
})

describe('POST /setUsername: the name and photo a new account arrives with', () => {
  const GOOGLE = 'https://lh3.googleusercontent.com/a/abc=s96-c'
  const jpeg = (body = 'jpeg', headers = { 'content-type': 'image/jpeg' }, init) =>
    new Response(body, { headers, ...init })
  const arriveWith = (displayName, photoURL) => admin.__setUsers([{ uid: UID, displayName, photoURL }])
  // The create-username page sends keepPhoto=1 when the user kept the photo it showed.
  const setUsername = async ({ keepPhoto = true } = {}) => {
    const res = await request(app)
      .post(`/api/setUsername?username=chef${keepPhoto ? '&keepPhoto=1' : ''}`)
      .set(AUTH)
    expect(res.status).toBe(200)
    // The check runs after the response.
    await approveSignupPhoto.mock.results.at(-1)?.value
    return res
  }
  const published = () => profiles().findOne({ _id: UID })
  const realFetch = globalThis.fetch
  let approveSignupPhoto

  beforeEach(async () => {
    await getDB().collection('usernames').deleteMany({})
    approveSignupPhoto = jest.spyOn(approvedIdentity, 'approveSignupPhoto')
    globalThis.fetch = jest.fn(async () => jpeg())
    jest.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    jest.restoreAllMocks()
    globalThis.fetch = realFetch
    delete process.env.PAID_QUOTA_ENFORCE_IN_TEST
    delete process.env.PAID_QUOTA_VISION_USER_DAILY
  })

  it('publishes a copy of a kept Google photo, and never the Google name', async () => {
    arriveWith('Jane Cook', GOOGLE)
    await setUsername()
    const doc = await published()
    expect(doc).not.toHaveProperty('publicName')
    expect(moderateText).not.toHaveBeenCalledWith('Jane Cook', expect.anything())
    const [path, data, options] = admin.__saveFile.mock.calls[0]
    expect(path).toMatch(new RegExp(`^approvedPhotos/${UID}/`))
    expect(String(data)).toBe('jpeg')
    expect(options.contentType).toBe('image/jpeg')
    expect(doc.publicPhotoURL).toContain(encodeURIComponent(path))
    expect(moderateImage).toHaveBeenCalledWith(doc.publicPhotoURL, 'profile.photo')
    expect(fetch).toHaveBeenCalledWith(expect.objectContaining({ href: GOOGLE }), expect.objectContaining({ redirect: 'error' }))
  })

  it('publishes and checks nothing when the user removed the photo', async () => {
    arriveWith('Jane Cook', GOOGLE)
    await setUsername({ keepPhoto: false })
    expect(approveSignupPhoto).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
    expect(await published()).toBeNull()
  })

  it('publishes nothing that was blocked, and tells and records nothing', async () => {
    arriveWith('Jane Cook', GOOGLE)
    moderateImage.mockResolvedValue(BLOCKED)
    await setUsername()
    expect(await published()).toBeNull()
    expect(admin.__deleteFile).toHaveBeenCalledWith(admin.__saveFile.mock.calls[0][0])
    expect(await getDB().collection('auditLog').countDocuments({})).toBe(0)
  })

  it('a failed lookup is not an error for the user', async () => {
    admin.__getUser.mockRejectedValueOnce(new Error('auth down'))
    await setUsername()
    expect(await published()).toBeNull()
  })

  it('checks nothing on a later rename (Settings never sends keepPhoto)', async () => {
    await seedUser(UID, 'before')
    arriveWith('Changed Since', GOOGLE)
    await setUsername({ keepPhoto: false })
    expect(approveSignupPhoto).not.toHaveBeenCalled()
    expect(await published()).toBeNull()
  })

  // The create-username page sends the username again when a later step failed.
  it('a retry with keepPhoto still publishes the kept photo', async () => {
    await seedUser(UID, 'chef')
    arriveWith(null, GOOGLE)
    await setUsername()
    expect((await published()).publicPhotoURL).toContain(encodeURIComponent(`approvedPhotos/${UID}/`))
  })

  it('a retry publishes nothing once the user removed the photo', async () => {
    await seedUser(UID, 'chef')
    await profiles().insertOne({ _id: UID, publicPhotoURL: null })
    arriveWith(null, GOOGLE)
    await setUsername()
    expect(fetch).not.toHaveBeenCalled()
    expect((await published()).publicPhotoURL).toBeNull()
  })

  it('skips the photo, without fetching it, when the Vision quota is spent', async () => {
    process.env.PAID_QUOTA_ENFORCE_IN_TEST = '1'
    process.env.PAID_QUOTA_VISION_USER_DAILY = '1'
    const day = new Date().toISOString().slice(0, 10)
    await getDB().collection('paidQuota').insertOne({ _id: `${day}:vision:u:${UID}`, count: 1 })
    arriveWith('Jane Cook', GOOGLE)
    await setUsername()
    expect(await published()).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
    expect(moderateImage).not.toHaveBeenCalled()
  })

  it('skips the photo, without fetching it, when the Vision counter errors (D3)', async () => {
    process.env.PAID_QUOTA_ENFORCE_IN_TEST = '1'
    const day = new Date().toISOString().slice(0, 10)
    // A string count makes the counter's $inc throw, like a database error.
    await getDB().collection('paidQuota').insertOne({ _id: `${day}:vision:u:${UID}`, count: 'broken' })
    arriveWith('Jane Cook', GOOGLE)
    await setUsername()
    expect(await published()).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
    expect(moderateImage).not.toHaveBeenCalled()
  })

  it.each([
    'https://evil.example/x.jpg',
    'http://lh3.googleusercontent.com/a/abc',
    'https://lh3.googleusercontent.com.evil.example/x.jpg',
    'https://lh3.googleusercontent.com:8443/a/abc',
    'https://lh3.googleusercontent.com@169.254.169.254/x.jpg',
    'not a url',
  ])('never fetches %s', async (url) => {
    arriveWith(null, url)
    await setUsername()
    expect(fetch).not.toHaveBeenCalled()
    expect(await published()).toBeNull()
  })

  it.each([
    ['not an image', () => jpeg('<svg>', { 'content-type': 'image/svg+xml' })],
    ['an error page', () => jpeg('x', undefined, { status: 404 })],
    ['over the size cap', () => jpeg(new Uint8Array(5 * 1024 * 1024 + 1))],
  ])('stores nothing when the photo is %s', async (_, response) => {
    fetch.mockImplementation(async () => response())
    arriveWith(null, GOOGLE)
    await setUsername()
    expect(admin.__saveFile).not.toHaveBeenCalled()
    expect(moderateImage).not.toHaveBeenCalled()
    expect(await published()).toBeNull()
  })
})
