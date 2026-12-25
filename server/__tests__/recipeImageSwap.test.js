/**
 * Replacing a recipe's photo deletes the old file from Storage. These pin what
 * must never be deleted, and that an edit can't point a recipe at a photo an
 * earlier edit deleted. moderateImage is mocked, so a test can act mid-edit.
 */

jest.mock('../util/textModeration', () => ({ moderateText: jest.fn() }))
jest.mock('../util/imageModeration', () => ({ moderateImage: jest.fn() }))

const request = require('supertest')
const admin = require('firebase-admin') // auto-mocked
const app = require('../app')
const { getDB } = require('../db')
const { moderateText } = require('../util/textModeration')
const { moderateImage } = require('../util/imageModeration')
const { seedRecipe } = require('./helpers/seed')

const UID = 'test-uid'
const ID = 'recipe-1'
const CLEAN = { allowed: true, severity: 'clean', reason: null, category: null, source: 'openai' }
const path = name => `recipeImages/${UID}/${name}`
const url = (name, query = '?alt=media&token=t') =>
  `https://firebasestorage.googleapis.com/v0/b/test-bucket/o/${encodeURIComponent(path(name))}${query}`

const edit = (body = {}) =>
  request(app)
    .put(`/api/editRecipe?recipeId=${ID}`)
    .set({ Authorization: 'Bearer fake-test-token' })
    .send({
      title: 'Updated Title',
      description: 'An updated description',
      ingredients: [{ id: 'i1', label: 'chicken' }],
      instructions: [{ content: 'Cook it well', index: 1, id: 's1' }],
      mealTypes: ['Dinner'],
      ...body,
    })
const stored = () => getDB().collection('recipes').findOne({ _id: ID })
const deleted = () => admin.__deleteFile.mock.calls.map(([p]) => p)
// A deleted photo takes the image function's three resized copies with it.
const withCopies = name => [path(name), ...['400x400', '800x800', '1600x1600'].map(size => path(`${name}_${size}`))]

beforeEach(async () => {
  await getDB().collection('recipes').deleteMany({})
  admin.__deleteFile.mockClear()
  moderateText.mockReset()
  moderateText.mockResolvedValue(CLEAN)
  moderateImage.mockReset()
  moderateImage.mockResolvedValue(CLEAN)
  await seedRecipe({ _id: ID, title: 'Skillet', userId: UID, servings: 4, recipeImage: url('old') })
})

describe('replacing a recipe photo', () => {
  it('deletes the old file and its copies, and nothing else', async () => {
    const res = await edit({ recipeImage: url('new') })
    expect(res.status).toBe(200)
    expect((await stored()).recipeImage).toBe(url('new'))
    expect(deleted()).toEqual(withCopies('old'))
  })

  it('still saves when the delete fails', async () => {
    admin.__deleteFile.mockRejectedValueOnce(new Error('storage down'))
    const res = await edit({ recipeImage: url('new') })
    expect(res.status).toBe(200)
    expect((await stored()).recipeImage).toBe(url('new'))
  })
})

describe('never deletes', () => {
  it.each([
    ['when the photo is unchanged', () => ({ recipeImage: url('old') })],
    ['when the edit sends no photo', () => ({})],
    ['the current file sent under another URL', () => ({ recipeImage: url('old', '?token=z') })],
  ])('%s', async (_name, body) => {
    expect((await edit(body())).status).toBe(200)
    expect((await stored()).recipeImage).toBe(url('old'))
    expect(deleted()).toEqual([])
  })

  it('when moderation refuses the edit', async () => {
    moderateImage.mockResolvedValue({ ...CLEAN, allowed: false, severity: 'high', reason: 'x', category: 'x' })
    expect((await edit({ recipeImage: url('new') })).status).toBe(422)
    expect((await stored()).recipeImage).toBe(url('old'))
    expect(deleted()).toEqual([])
  })

  it.each([
    ['the same URL', url('old')],
    ['another URL for the file', url('old', '?token=z')],
  ])("a file another of the author's recipes uses, by %s", async (_name, recipeImage) => {
    await seedRecipe({ _id: 'recipe-2', title: 'Twin', userId: UID, recipeImage })
    expect((await edit({ recipeImage: url('new') })).status).toBe(200)
    expect(deleted()).toEqual([])
  })

  it("a file whose resized copy another of the author's recipes uses", async () => {
    await seedRecipe({ _id: 'recipe-2', title: 'Twin', userId: UID, recipeImage: url('old_400x400') })
    expect((await edit({ recipeImage: url('new') })).status).toBe(200)
    expect(deleted()).toEqual([])
  })

  it("a file outside the author's own folder", async () => {
    const legacy = 'https://firebasestorage.googleapis.com/v0/b/test-bucket/o/recipeImages%2Fphoto.jpg?alt=media'
    await getDB().collection('recipes').updateOne({ _id: ID }, { $set: { recipeImage: legacy } })
    expect((await edit({ recipeImage: url('new') })).status).toBe(200)
    expect(deleted()).toEqual([])
  })
})

describe('a flagged edit', () => {
  it('is hidden before the old photo is deleted', async () => {
    moderateImage.mockResolvedValue({ ...CLEAN, severity: 'medium', reason: 'x', category: 'x' })
    let statusAtDelete
    admin.__deleteFile.mockImplementationOnce(async () => {
      statusAtDelete = (await stored()).status
    })
    const res = await edit({ recipeImage: url('new') })
    expect(res.body.status).toBe('pending_review')
    expect(statusAtDelete).toBe('pending_review')
  })
})

describe('an edit from a tab that still has the old photo', () => {
  it('saves the text and keeps the current photo', async () => {
    await edit({ recipeImage: url('new') })
    admin.__deleteFile.mockClear()
    moderateImage.mockClear()
    const res = await edit({ recipeImage: url('old'), title: 'Fixed typo' })
    expect(res.status).toBe(200)
    expect(res.body.recipeImage).toBe(url('new'))
    expect(await stored()).toMatchObject({ title: 'Fixed typo', recipeImage: url('new') })
    expect(deleted()).toEqual([])
    expect(moderateImage).toHaveBeenCalledWith(null, 'recipe.image')
  })

  it('keeps the current photo even before the old file is deleted', async () => {
    let late
    admin.__deleteFile.mockImplementationOnce(async () => {
      late = await edit({ recipeImage: url('old'), title: 'Fixed typo' })
    })
    await edit({ recipeImage: url('new') })
    expect(late.status).toBe(200)
    expect(await stored()).toMatchObject({ title: 'Fixed typo', recipeImage: url('new') })
    expect(deleted()).toEqual(withCopies('old'))
  })

  it('is refused, not applied, when the photo is replaced while it is being checked', async () => {
    moderateText.mockImplementationOnce(async () => {
      expect((await edit({ recipeImage: url('new') })).status).toBe(200)
      return CLEAN
    })
    const res = await edit({ recipeImage: url('old'), title: 'Late edit' })
    expect(res.status).toBe(409)
    expect(res.body.code).toBe('EDIT_CONFLICT')
    expect(await stored()).toMatchObject({ title: 'Updated Title', recipeImage: url('new') })
    expect(deleted()).toEqual(withCopies('old'))
  })

  it('still answers 404 when the recipe is deleted while it is being checked', async () => {
    moderateText.mockImplementationOnce(async () => {
      await getDB().collection('recipes').deleteOne({ _id: ID })
      return CLEAN
    })
    expect((await edit({ recipeImage: url('new') })).status).toBe(404)
    expect(deleted()).toEqual([])
  })
})

describe('the rest of the edit route', () => {
  it('gives a recipe its first photo', async () => {
    await getDB().collection('recipes').updateOne({ _id: ID }, { $unset: { recipeImage: '' } })
    expect((await edit({ recipeImage: url('new') })).status).toBe(200)
    expect((await stored()).recipeImage).toBe(url('new'))
    expect(deleted()).toEqual([])
  })

  it('refuses a malformed photo URL with a 400', async () => {
    const bad = 'https://firebasestorage.googleapis.com/v0/b/test-bucket/o/%E0%A4%A?alt=media'
    expect((await edit({ recipeImage: bad })).status).toBe(400)
  })

  it('keeps the list of replaced photos out of every response', async () => {
    expect((await edit({ recipeImage: url('new') })).body).not.toHaveProperty('replacedImages')
    expect((await stored()).replacedImages).toEqual([`test-bucket/${path('old')}`])
    const read = await request(app).get(`/api/getRecipe?id=${ID}`)
    expect(read.status).toBe(200)
    expect(read.body).not.toHaveProperty('replacedImages')
    const mine = await request(app)
      .get('/api/exportMyData')
      .set({ Authorization: 'Bearer fake-test-token' })
    expect(mine.status).toBe(200)
    expect(JSON.stringify(mine.body)).not.toContain('replacedImages')
  })
})
