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
const url = name =>
  `https://firebasestorage.googleapis.com/v0/b/test-bucket/o/${encodeURIComponent(path(name))}?alt=media&token=t`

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

beforeEach(async () => {
  await getDB().collection('recipes').deleteMany({})
  admin.__deleteFile.mockClear()
  admin.__fileExists.mockReset()
  admin.__fileExists.mockResolvedValue([true])
  moderateText.mockReset()
  moderateText.mockResolvedValue(CLEAN)
  moderateImage.mockReset()
  moderateImage.mockResolvedValue(CLEAN)
  await seedRecipe({ _id: ID, title: 'Skillet', userId: UID, servings: 4, recipeImage: url('old') })
})

describe('replacing a recipe photo', () => {
  it('deletes the old file and only that one', async () => {
    const res = await edit({ recipeImage: url('new') })
    expect(res.status).toBe(200)
    expect((await stored()).recipeImage).toBe(url('new'))
    expect(deleted()).toEqual([path('old')])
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

  it('a file another of the author\'s recipes uses', async () => {
    await seedRecipe({ _id: 'recipe-2', title: 'Twin', userId: UID, recipeImage: url('old') })
    expect((await edit({ recipeImage: url('new') })).status).toBe(200)
    expect(deleted()).toEqual([])
  })

  it('a file outside the author\'s own folder', async () => {
    const legacy = 'https://firebasestorage.googleapis.com/v0/b/test-bucket/o/recipeImages%2Fphoto.jpg?alt=media'
    await getDB().collection('recipes').updateOne({ _id: ID }, { $set: { recipeImage: legacy } })
    expect((await edit({ recipeImage: url('new') })).status).toBe(200)
    expect(deleted()).toEqual([])
  })
})

describe('an edit from a tab that still has the old photo', () => {
  it('saves the text and keeps the current photo when the old file is gone', async () => {
    // Another tab already replaced "older" with "old" and "older" was deleted.
    admin.__fileExists.mockImplementation(async p => [p !== path('older')])
    const res = await edit({ recipeImage: url('older'), title: 'Fixed typo' })
    expect(res.status).toBe(200)
    expect(res.body.recipeImage).toBe(url('old'))
    expect(await stored()).toMatchObject({ title: 'Fixed typo', recipeImage: url('old') })
    expect(deleted()).toEqual([])
    expect(moderateImage).toHaveBeenCalledWith(null, 'recipe.image')
  })

  it('takes a new photo at its word when Storage cannot answer', async () => {
    admin.__fileExists.mockRejectedValue(new Error('storage down'))
    expect((await edit({ recipeImage: url('new') })).status).toBe(200)
    expect((await stored()).recipeImage).toBe(url('new'))
  })

  it('is refused, not applied, when the photo is replaced while it is being checked', async () => {
    moderateText.mockImplementation(async () => {
      await getDB().collection('recipes').updateOne({ _id: ID }, { $set: { recipeImage: url('other') } })
      return CLEAN
    })
    const res = await edit({ recipeImage: url('old'), title: 'Late edit' })
    expect(res.status).toBe(409)
    expect(res.body.code).toBe('EDIT_CONFLICT')
    expect(await stored()).toMatchObject({ title: 'Skillet', recipeImage: url('other') })
    expect(deleted()).toEqual([])
  })

  it('still answers 404 when the recipe is deleted while it is being checked', async () => {
    moderateText.mockImplementation(async () => {
      await getDB().collection('recipes').deleteOne({ _id: ID })
      return CLEAN
    })
    expect((await edit({ recipeImage: url('new') })).status).toBe(404)
    expect(deleted()).toEqual([])
  })

  it('edits a recipe that never had a photo', async () => {
    await getDB().collection('recipes').updateOne({ _id: ID }, { $unset: { recipeImage: '' } })
    expect((await edit({ recipeImage: url('new') })).status).toBe(200)
    expect((await stored()).recipeImage).toBe(url('new'))
    expect(deleted()).toEqual([])
  })
})
