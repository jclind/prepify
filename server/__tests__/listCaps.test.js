/**
 * D5 of the 2026-11-06 review fix plan (AC-7): a user's saved and made lists
 * stop at 2,000 entries each, and removing a saved recipe is always allowed.
 *
 * The cap sits inside each route's atomic write, so two requests at once can't
 * both slip past it. Three writes add to these lists: POST /recipes/:id/save,
 * PATCH /recipes/:id/collections (which auto-saves), and POST /madeRecipe.
 */

const request = require('supertest')
const app = require('../app')
const { getDB } = require('../db')
const { seedRecipe, seedUserRecipeData } = require('./helpers/seed')
const { MAX_SAVED_RECIPES, MAX_MADE_RECIPES } = require('../util/listLimits')

const TEST_UID = 'test-uid'
const AUTH = { Authorization: 'Bearer fake-test-token' }
const NEW_ID = 'cap-new'

const saved = (n) =>
  Array.from({ length: n }, (_, i) => ({ recipeId: `s-${i}`, dateSaved: '1000' }))
const made = (n) => Array.from({ length: n }, (_, i) => ({ recipeId: `m-${i}` }))

const userData = () => getDB().collection('userRecipeData').findOne({ _id: TEST_UID })
const recipe = () => getDB().collection('recipes').findOne({ _id: NEW_ID })

const save = (id = NEW_ID) => request(app).post(`/api/recipes/${id}/save`).set(AUTH)
const unsave = (id) => request(app).delete(`/api/recipes/${id}/save`).set(AUTH)
const markMade = (id = NEW_ID) => request(app).post(`/api/madeRecipe?recipeId=${id}`).set(AUTH)
const setCollections = (id = NEW_ID, collectionIds = []) =>
  request(app).patch(`/api/recipes/${id}/collections`).set(AUTH).send({ collectionIds })

const expectFull = (res) => {
  expect(res.status).toBe(409)
  expect(res.body.code).toBe('LIST_FULL')
}

beforeEach(async () => {
  await seedRecipe({ _id: NEW_ID, title: 'New', numTimesSaved: 0, numTimesMade: 0 })
})

afterEach(async () => {
  const db = getDB()
  await Promise.all([
    db.collection('userRecipeData').deleteMany({}),
    db.collection('recipes').deleteMany({}),
  ])
})

describe('saved list cap', () => {
  it('is 2,000', () => {
    expect(MAX_SAVED_RECIPES).toBe(2000)
  })

  it('saves the 2,000th recipe', async () => {
    await seedUserRecipeData(TEST_UID, { savedRecipes: saved(MAX_SAVED_RECIPES - 1) })
    expect((await save()).status).toBe(200)
    expect((await userData()).savedRecipes).toHaveLength(MAX_SAVED_RECIPES)
    expect((await recipe()).numTimesSaved).toBe(1)
  })

  it('refuses a save past the cap and counts nothing', async () => {
    await seedUserRecipeData(TEST_UID, { savedRecipes: saved(MAX_SAVED_RECIPES) })
    expectFull(await save())
    expect((await userData()).savedRecipes).toHaveLength(MAX_SAVED_RECIPES)
    expect((await recipe()).numTimesSaved).toBe(0)
  })

  it('still says "already saved" for a recipe in a full list', async () => {
    await seedUserRecipeData(TEST_UID, { savedRecipes: saved(MAX_SAVED_RECIPES) })
    const res = await save('s-5')
    expect(res.status).toBe(409)
    expect(res.body.code).toBeUndefined()
  })

  it('always allows a remove, which makes room for a save', async () => {
    await seedUserRecipeData(TEST_UID, { savedRecipes: saved(MAX_SAVED_RECIPES) })
    expect((await unsave('s-0')).status).toBe(200)
    expect((await save()).status).toBe(200)
    expect((await userData()).savedRecipes).toHaveLength(MAX_SAVED_RECIPES)
  })

  it('refuses an auto-save through collections past the cap', async () => {
    await seedUserRecipeData(TEST_UID, { savedRecipes: saved(MAX_SAVED_RECIPES), collections: [] })
    expectFull(await setCollections())
    const data = await userData()
    expect(data.savedRecipes).toHaveLength(MAX_SAVED_RECIPES)
    expect(data.savedRecipes.some((e) => e.recipeId === NEW_ID)).toBe(false)
    expect((await recipe()).numTimesSaved).toBe(0)
  })

  it('still files an already-saved recipe in a full list', async () => {
    await seedUserRecipeData(TEST_UID, {
      savedRecipes: saved(MAX_SAVED_RECIPES),
      collections: [{ id: 'c1', name: 'Dinners' }],
    })
    const res = await setCollections('s-3', ['c1'])
    expect(res.status).toBe(200)
    const entry = (await userData()).savedRecipes.find((e) => e.recipeId === 's-3')
    expect(entry.collectionIds).toEqual(['c1'])
  })
})

// The count cap alone doesn't bound the document: 2,000 entries with
// 6,000-character ids would pass Mongo's 16 MB limit. Real recipe ids are 24
// characters, so anything past 64 is refused before it's stored.
describe('recipe id length', () => {
  const longId = 'x'.repeat(65)

  it('refuses a save with an overlong id', async () => {
    const res = await save(longId)
    expect(res.status).toBe(400)
    expect(await userData()).toBeNull()
  })

  it('refuses a made mark with an overlong id', async () => {
    const res = await markMade(longId)
    expect(res.status).toBe(400)
    expect(await userData()).toBeNull()
  })

  it('refuses filing an overlong id into collections', async () => {
    await seedUserRecipeData(TEST_UID, { savedRecipes: [], collections: [] })
    const res = await setCollections(longId)
    expect(res.status).toBe(400)
    expect((await userData()).savedRecipes).toEqual([])
  })

  it('still accepts a 64-character id', async () => {
    expect((await save('y'.repeat(64))).status).toBe(200)
  })
})

describe('made list cap', () => {
  it('is 2,000', () => {
    expect(MAX_MADE_RECIPES).toBe(2000)
  })

  it('marks the 2,000th recipe made', async () => {
    await seedUserRecipeData(TEST_UID, { madeRecipes: made(MAX_MADE_RECIPES - 1) })
    expect((await markMade()).status).toBe(200)
    expect((await userData()).madeRecipes).toHaveLength(MAX_MADE_RECIPES)
    expect((await recipe()).numTimesMade).toBe(1)
  })

  it('refuses a mark past the cap and counts nothing', async () => {
    await seedUserRecipeData(TEST_UID, { madeRecipes: made(MAX_MADE_RECIPES) })
    expectFull(await markMade())
    expect((await userData()).madeRecipes).toHaveLength(MAX_MADE_RECIPES)
    expect((await recipe()).numTimesMade).toBe(0)
  })

  it('still answers made for a recipe already in a full list', async () => {
    await seedUserRecipeData(TEST_UID, { madeRecipes: made(MAX_MADE_RECIPES) })
    const res = await markMade('m-7')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ made: true })
  })

  it('still creates the list on a first-ever mark', async () => {
    expect((await markMade()).status).toBe(200)
    expect((await userData()).madeRecipes).toEqual([{ recipeId: NEW_ID }])
  })
})
