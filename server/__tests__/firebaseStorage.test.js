const admin = require('firebase-admin') // auto-mocked
const {
  deleteRecipeImage,
  deleteRecipeImageFolder,
  recipeImageCopyPaths,
} = require('../util/firebaseStorage')

describe('deleteRecipeImage', () => {
  const OWNER = 'user-abc'
  const ownUrl = (bucket = 'test-bucket') =>
    `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/recipeImages%2F${OWNER}%2Fphoto-1?alt=media&token=abc`

  beforeEach(() => admin.__deleteFile.mockClear())

  const deleted = () => admin.__deleteFile.mock.calls.map(([p]) => p)
  const WITH_COPIES = [
    `recipeImages/${OWNER}/photo-1`,
    `recipeImages/${OWNER}/photo-1_400x400`,
    `recipeImages/${OWNER}/photo-1_800x800`,
    `recipeImages/${OWNER}/photo-1_1600x1600`,
  ]

  it("deletes an image under the owner's recipeImages/{uid}/ prefix, with its resized copies, and returns true", async () => {
    await expect(deleteRecipeImage(ownUrl(), OWNER)).resolves.toBe(true)
    expect(deleted()).toEqual(WITH_COPIES)
  })

  // The image function may not have written a copy yet, or skipped the upload.
  it('lets a missing copy pass, but not a missing original', async () => {
    await deleteRecipeImage(ownUrl(), OWNER)
    const options = admin.__deleteFile.mock.calls.map(([, o]) => o)
    expect(options).toEqual([undefined, { ignoreNotFound: true }, { ignoreNotFound: true }, { ignoreNotFound: true }])
  })

  it('still deletes the copies when the original delete fails, and returns false', async () => {
    admin.__deleteFile.mockRejectedValueOnce(new Error('storage down'))
    await expect(deleteRecipeImage(ownUrl(), OWNER)).resolves.toBe(false)
    expect(deleted()).toEqual(WITH_COPIES)
  })

  it('returns false, without throwing, for a stored URL with a malformed escape', async () => {
    const bad = `https://firebasestorage.googleapis.com/v0/b/test-bucket/o/recipeImages%2F${OWNER}%2F%E0%A4%A?alt=media`
    await expect(deleteRecipeImage(bad, OWNER)).resolves.toBe(false)
    expect(admin.__deleteFile).not.toHaveBeenCalled()
  })

  it('returns false, without throwing, when the SDK throws before any request', async () => {
    admin.__storageInstance.bucket.mockImplementationOnce(() => {
      throw new Error('no bucket')
    })
    await expect(deleteRecipeImage(ownUrl(), OWNER)).resolves.toBe(false)
  })

  it('returns true when only a copy fails to delete', async () => {
    admin.__deleteFile
      .mockResolvedValueOnce([{}])
      .mockRejectedValueOnce(new Error('storage down'))
    await expect(deleteRecipeImage(ownUrl(), OWNER)).resolves.toBe(true)
    expect(deleted()).toEqual(WITH_COPIES)
  })

  // The recipe's image URL is client-supplied, so it can name any object the
  // Admin SDK can reach. None of these belong to OWNER and none may be deleted.
  it.each([
    ["another user's recipe image", 'recipeImages%2Fvictim-uid%2Fphoto-1'],
    ["another user's avatar", 'profilePhotos%2Fvictim-uid'],
    ['a legacy flat recipe image', 'recipeImages%2Ftuscan.jpg'],
    ['a nested path under the owner prefix', `recipeImages%2F${OWNER}%2Fsub%2Fphoto`],
    ['the owner prefix itself', `recipeImages%2F${OWNER}%2F`],
    ["a uid that only starts with the owner's", `recipeImages%2F${OWNER}x%2Fphoto-1`],
  ])('refuses to delete %s', async (_label, encodedPath) => {
    const url = `https://firebasestorage.googleapis.com/v0/b/test-bucket/o/${encodedPath}?alt=media&token=abc`
    await expect(deleteRecipeImage(url, OWNER)).resolves.toBe(false)
    expect(admin.__deleteFile).not.toHaveBeenCalled()
  })

  it('refuses an own-prefix path in a bucket outside this project', async () => {
    await expect(deleteRecipeImage(ownUrl('someone-elses-bucket'), OWNER)).resolves.toBe(false)
    expect(admin.__deleteFile).not.toHaveBeenCalled()
  })

  it('refuses when the owner uid is missing', async () => {
    await expect(deleteRecipeImage(ownUrl(), undefined)).resolves.toBe(false)
    await expect(deleteRecipeImage(ownUrl(), '')).resolves.toBe(false)
    expect(admin.__deleteFile).not.toHaveBeenCalled()
  })
})

// Same names as resizedPath() in functions/src/resize.ts (see its tests).
describe('recipeImageCopyPaths', () => {
  it.each([
    ['an extensionless uuid upload', 'recipeImages/u/abc', ['recipeImages/u/abc_400x400', 'recipeImages/u/abc_800x800', 'recipeImages/u/abc_1600x1600']],
    ['a known image extension, swapped for .webp', 'recipeImages/u/photo.jpg', ['recipeImages/u/photo_400x400.webp', 'recipeImages/u/photo_800x800.webp', 'recipeImages/u/photo_1600x1600.webp']],
    ['a known extension in capitals', 'recipeImages/u/photo.PNG', ['recipeImages/u/photo_400x400.webp', 'recipeImages/u/photo_800x800.webp', 'recipeImages/u/photo_1600x1600.webp']],
    ['an unknown extension, kept', 'recipeImages/u/photo.bmp', ['recipeImages/u/photo.bmp_400x400', 'recipeImages/u/photo.bmp_800x800', 'recipeImages/u/photo.bmp_1600x1600']],
  ])('names the copies of %s', (_label, path, expected) => {
    expect(recipeImageCopyPaths(path)).toEqual(expected)
  })
})

describe('deleteRecipeImageFolder', () => {
  const UID = 'user-abc'
  const ORIGINAL_ACCOUNT = process.env.FIREBASE_SERVICE_ACCOUNT
  const imageIn = bucket =>
    `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/recipeImages%2F${UID}%2Fx?alt=media&token=t`
  const sweptBuckets = () => admin.__storageInstance.bucket.mock.calls.map(([b]) => b)

  beforeEach(() => {
    admin.__deleteFiles.mockClear()
    admin.__storageInstance.bucket.mockClear()
    // Makes prepify-test.appspot.com one of this project's buckets.
    process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ project_id: 'prepify-test' })
  })
  afterAll(() => {
    if (ORIGINAL_ACCOUNT === undefined) delete process.env.FIREBASE_SERVICE_ACCOUNT
    else process.env.FIREBASE_SERVICE_ACCOUNT = ORIGINAL_ACCOUNT
  })

  it("sweeps the user's folder in FIREBASE_STORAGE_BUCKET and in each recipe photo's bucket", async () => {
    await deleteRecipeImageFolder(UID, [imageIn('test-bucket'), imageIn('prepify-test.appspot.com')])
    expect(sweptBuckets()).toEqual(['test-bucket', 'prepify-test.appspot.com'])
    // force: one file failing doesn't stop the rest of the folder.
    expect(admin.__deleteFiles.mock.calls).toEqual([
      [{ prefix: `recipeImages/${UID}/`, force: true }],
      [{ prefix: `recipeImages/${UID}/`, force: true }],
    ])
  })

  it("leaves a bucket outside this project alone, and skips a URL that isn't one", async () => {
    await deleteRecipeImageFolder(UID, [imageIn('someone-elses-bucket'), '', 'not a url', undefined])
    expect(sweptBuckets()).toEqual(['test-bucket'])
  })

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['a path', 'a/b'],
  ])('sweeps nothing when the uid is %s', async (_label, uid) => {
    await deleteRecipeImageFolder(uid, [imageIn('test-bucket')])
    expect(admin.__deleteFiles).not.toHaveBeenCalled()
  })

  it('never throws when the sweep fails, and still sweeps the next bucket', async () => {
    const logged = jest.spyOn(console, 'error').mockImplementation(() => {})
    // With force, the SDK rejects with the list of per-file errors.
    admin.__deleteFiles.mockRejectedValueOnce([new Error('file a'), new Error('file b')])
    await expect(
      deleteRecipeImageFolder(UID, [imageIn('prepify-test.appspot.com')])
    ).resolves.toBeUndefined()
    expect(admin.__deleteFiles).toHaveBeenCalledTimes(2)
    expect(logged).toHaveBeenCalledWith('Failed to delete recipe images from storage:', 'file a; file b')
    logged.mockRestore()
  })
})
