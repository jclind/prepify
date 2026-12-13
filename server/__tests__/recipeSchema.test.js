/**
 * Review fix 4d (AC-8, AC-P5): recipe create and edit and draft create and
 * update keep only the nested keys the client produces, check their types and
 * lengths, hold tags to the src/recipeData lists, and only take Spoonacular
 * ingredient images.
 */

jest.mock('../util/textModeration', () => ({ moderateText: jest.fn() }))
jest.mock('../util/imageModeration', () => ({ moderateImage: jest.fn() }))

const fs = require('fs')
const path = require('path')
const request = require('supertest')
const { ObjectId } = require('mongodb')
const app = require('../app')
const { getDB } = require('../db')
const { moderateText } = require('../util/textModeration')
const { moderateImage } = require('../util/imageModeration')
const { gatherRecipeText } = require('../util/automod')
const { CUISINES, MEAL_TYPES, DIET_LABELS } = require('../util/recipeTags')

const TEST_UID = 'test-uid'
const AUTH = { Authorization: 'Bearer fake-test-token' }
const CLEAN = { allowed: true, severity: 'clean', reason: null, category: null, source: 'openai' }
const OWN_IMAGE = `https://firebasestorage.googleapis.com/v0/b/test-bucket/o/${encodeURIComponent(
  `recipeImages/${TEST_UID}/abc-123`
)}?alt=media&token=t`

// One row as IngredientsContainer builds it: parseIngredientString's output,
// then routes/ingredients.js mapIngredientData's output once enrichment lands.
const parsedRow = (id, line, overrides = {}) => ({
  parsedIngredient: {
    quantity: 2.5, unit: 'cup', unitPlural: 'cups', symbol: 'c', ingredient: 'flour',
    originalIngredientString: line, minQty: 2.5, maxQty: 2.5, comment: 'sifted',
  },
  ingredientData: {
    name: 'flour',
    imagePath: 'https://img.spoonacular.com/ingredients_100x100/flour.png',
    totalPriceUSACents: 42.35,
    priceBasis: 'gram',
    priceConfidence: 'low',
    possibleUnits: ['g', 'oz', 'cup', 'serving'],
    category: 'Baking',
  },
  id,
  ...overrides,
})

const nutrient = (label, quantity, unit) => ({ label, quantity, unit })

// RecipeAPI.buildEditableRecipeFields plus addRecipe's authorUsername
// (src/api/recipes.ts), with nutritionData as the Edamam proxy returns it.
const clientPayload = () => ({
  title: 'Weeknight Flatbread',
  prepTime: 20,
  cookTime: 15,
  servings: 4,
  fridgeLife: 3,
  freezerLife: null,
  description: 'Quick dough, hot pan.',
  ingredients: [
    { label: 'Dough', id: '6f1c7c1e-1b7e-4c55-9d7e-0a1b2c3d4e5f' },
    parsedRow('a1b2c3d4-0000-4000-8000-000000000001', '2 1/2 cups flour, sifted'),
    // An author-priced row (IngredientItem savePrice).
    parsedRow('a1b2c3d4-0000-4000-8000-000000000002', '1 tsp salt', {
      ingredientData: { name: 'salt', imagePath: 'https://img.spoonacular.com/ingredients_100x100/salt.jpg', possibleUnits: ['g'], category: 'Spices and Seasonings', totalPriceUSACents: 25, priceBasis: 'author', priceConfidence: 'high' },
    }),
    // A lookup that failed and was kept (getIngredientData's error variant).
    {
      error: { message: 'Too many ingredient lookups — wait 60s and retry.', code: 'RATE_LIMITED', retryAt: 1765500000000 },
      parsedIngredient: { quantity: 0, unit: null, unitPlural: null, symbol: null, ingredient: 'water', originalIngredientString: 'water', minQty: 0, maxQty: 0, comment: '' },
      ingredientData: null,
      id: 'a1b2c3d4-0000-4000-8000-000000000003',
    },
  ],
  instructions: [
    { label: 'Make the dough', id: 'b1b2c3d4-0000-4000-8000-000000000001' },
    { content: 'Mix everything.', index: 1, id: 'b1b2c3d4-0000-4000-8000-000000000002' },
  ],
  cuisine: 'Middle Eastern',
  mealTypes: ['Dinner', 'Quick'],
  nutritionLabels: ['VEGAN', 'High-Fiber'],
  recipeImage: OWN_IMAGE,
  nutritionData: {
    uri: 'http://www.edamam.com/ontologies/edamam.owl#recipe_55675edf34e841f0a66ecf9b4f7ef',
    yield: 4,
    calories: 1200,
    totalCO2Emissions: 900,
    co2EmissionsClass: 'C',
    totalWeight: 700,
    dietLabels: ['BALANCED'],
    healthLabels: ['VEGAN', 'PEANUT_FREE'],
    cautions: ['SULFITES'],
    totalNutrients: { FAT: nutrient('Fat', 10, 'g'), 'CHOCDF.net': nutrient('Carbohydrates (net)', 200, 'g') },
    totalDaily: { FAT: nutrient('Fat', 15, '%') },
    ingredients: [{ text: '2 1/2 cups flour', parsed: [{ foodId: 'food_1', weight: 300 }] }],
    cuisineType: ['middle eastern'],
    mealType: ['lunch/dinner'],
    dishType: ['bread'],
    totalNutrientsKCal: { ENERC_KCAL: nutrient('Energy', 1200, 'kcal') },
  },
  servingPrice: 17,
  totalTime: 35,
  authorUsername: 'chef_test',
})

// useRecipeForm's draftContent: the form fields without image or computed ones.
const draftPayload = () => {
  const { recipeImage, nutritionData, servingPrice, totalTime, authorUsername, ...content } = clientPayload()
  return content
}

let server
beforeAll(() => {
  server = app.listen(0)
})
afterAll((done) => {
  server.close(done)
})

beforeEach(async () => {
  moderateText.mockReset()
  moderateText.mockResolvedValue(CLEAN)
  moderateImage.mockReset()
  moderateImage.mockResolvedValue({ ...CLEAN, source: 'vision' })
  await getDB().collection('usernames').updateOne(
    { _id: TEST_UID },
    { $set: { username: 'chef_test', username_lower: 'chef_test' } },
    { upsert: true }
  )
})

afterEach(async () => {
  const db = getDB()
  await Promise.all(
    ['recipes', 'recipeDrafts', 'userRecipeData', 'usernames'].map((c) => db.collection(c).deleteMany({}))
  )
})

const create = (body) => request(server).post('/api/addRecipe').set(AUTH).send(body)
const createDraft = (body) => request(server).post('/api/drafts').set(AUTH).send(body)

// Each case changes one field of the client payload to something the form
// can't produce.
const withIngredient = (row) => (p) => { p.ingredients.push(row); return p }
const REJECTED = {
  'a cuisine off the list': [(p) => ({ ...p, cuisine: 'SLURWORD' }), /Cuisine must be one of/],
  'a meal type off the list': [(p) => ({ ...p, mealTypes: ['Dinner', 'dinner'] }), /Meal types must be one of/],
  'a repeated meal type': [(p) => ({ ...p, mealTypes: ['Dinner', 'Dinner'] }), /cannot repeat/],
  'a diet label off the list': [(p) => ({ ...p, nutritionLabels: ['<b>x</b>'] }), /Diet labels must be one of/],
  'a non-text title': [(p) => ({ ...p, title: { $gt: '' } }), /Title must be text/],
  'an ingredient image on another host': [
    withIngredient(parsedRow('x', '1 egg', { ingredientData: { name: 'egg', imagePath: 'https://attacker.example/x.jpg' } })),
    /Spoonacular image URL/,
  ],
  'an ingredient image on a lookalike host': [
    withIngredient(parsedRow('x', '1 egg', { ingredientData: { name: 'egg', imagePath: 'https://img.spoonacular.com.evil.example/ingredients_100x100/x.jpg' } })),
    /Spoonacular image URL/,
  ],
  'a long unit': [
    withIngredient(parsedRow('x', '1 egg', { parsedIngredient: { originalIngredientString: '1 egg', unit: 'u'.repeat(51) } })),
    /An ingredient unit cannot exceed 50/,
  ],
  'a long section label': [withIngredient({ label: 'L'.repeat(1001), id: 'x' }), /A section label cannot exceed 1000/],
  'a row that is neither a line nor a label': [withIngredient({ id: 'x', name: 'salt' }), /ingredient line or a section label/],
  'an unknown price basis': [
    withIngredient(parsedRow('x', '1 egg', { ingredientData: { name: 'egg', priceBasis: 'free!' } })),
    /price basis must be one of/,
  ],
  'a step that is neither a step nor a label': [(p) => ({ ...p, instructions: [{ step: 'Stir' }] }), /step or a section label/],
  'a nutrient quantity that is not a number': [
    (p) => ({ ...p, nutritionData: { ...p.nutritionData, totalNutrients: { FAT: nutrient('Fat', '10', 'g') } } }),
    /Nutrients must be a number/,
  ],
  'a nutrient key with an operator': [
    (p) => ({ ...p, nutritionData: { ...p.nutritionData, totalNutrients: { $where: nutrient('Fat', 1, 'g') } } }),
    /invalid key/,
  ],
}

describe('the client payload is accepted', () => {
  it('POST /addRecipe stores the form submit, minus the unused Edamam fields', async () => {
    const sent = clientPayload()
    const res = await create(sent)
    expect(res.status).toBe(201)
    const stored = await getDB().collection('recipes').findOne({ _id: new ObjectId(res.body._id) })
    expect(stored.ingredients).toEqual(sent.ingredients)
    expect(stored.instructions).toEqual(sent.instructions)
    expect(stored.cuisine).toBe('Middle Eastern')
    const { ingredients, totalCO2Emissions, co2EmissionsClass, cuisineType, mealType, dishType, ...kept } = sent.nutritionData
    expect(stored.nutritionData).toEqual(kept)
  })

  it('POST and PUT /drafts store the autosave content', async () => {
    const created = await createDraft(draftPayload())
    expect(created.status).toBe(201)
    expect(created.body.ingredients).toEqual(draftPayload().ingredients)
    const updated = await request(server)
      .put(`/api/drafts/${created.body._id}`)
      .set(AUTH)
      .send({ ...draftPayload(), cuisine: '', mealTypes: [], updatedAt: created.body.updatedAt })
    expect(updated.status).toBe(200)
    expect(updated.body.cuisine).toBe('')
  })

  it('an edit that sends back a stored recipe unchanged is accepted', async () => {
    // A recipe shaped like the 18 seeded from production, which still carry
    // the full Edamam response.
    const stored = { ...clientPayload(), _id: 'r1', userId: TEST_UID, rating: { rateCount: 0, rateValue: 0 } }
    await getDB().collection('recipes').insertOne(stored)
    const { _id, userId, rating, authorUsername, ...editBody } = stored
    const res = await request(server).put('/api/editRecipe?recipeId=r1').set(AUTH).send({ ...editBody, title: 'Renamed' })
    expect(res.status).toBe(200)
    expect(res.body.title).toBe('Renamed')
    expect(res.body.ingredients).toEqual(stored.ingredients)
    expect(res.body.nutritionData).not.toHaveProperty('ingredients')
  })
})

describe('unknown nested keys are dropped', () => {
  it('on create', async () => {
    const p = clientPayload()
    p.ingredients[1] = { ...p.ingredients[1], extra: 'x', parsedIngredient: { ...p.ingredients[1].parsedIngredient, extra: 'x' }, ingredientData: { ...p.ingredients[1].ingredientData, aisle: 'x' } }
    p.instructions[1] = { ...p.instructions[1], html: '<img>' }
    const res = await create(p)
    expect(res.status).toBe(201)
    const stored = await getDB().collection('recipes').findOne({ _id: new ObjectId(res.body._id) })
    expect(stored.ingredients[1]).toEqual(clientPayload().ingredients[1])
    expect(stored.instructions[1]).toEqual(clientPayload().instructions[1])
  })
})

describe.each(Object.entries(REJECTED))('rejects %s', (_name, [mutate, message]) => {
  it('on POST /addRecipe, before any moderation call', async () => {
    const res = await create(mutate(clientPayload()))
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(message)
    expect(moderateText).not.toHaveBeenCalled()
    expect(await getDB().collection('recipes').countDocuments()).toBe(0)
  })

  it('on PUT /editRecipe', async () => {
    await getDB().collection('recipes').insertOne({ ...clientPayload(), _id: 'r1', userId: TEST_UID })
    const res = await request(server).put('/api/editRecipe?recipeId=r1').set(AUTH).send(mutate(clientPayload()))
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(message)
  })

  // Drafts don't store nutritionData, so they don't check it either.
  if (_name.startsWith('a nutrient')) return
  it('on POST and PUT /drafts', async () => {
    const draft = mutate(draftPayload())
    const res = await createDraft(draft)
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(message)
    const ok = await createDraft(draftPayload())
    const put = await request(server)
      .put(`/api/drafts/${ok.body._id}`)
      .set(AUTH)
      .send({ ...draft, updatedAt: ok.body.updatedAt })
    expect(put.status).toBe(400)
    expect(put.body.error).toMatch(message)
  })
})

describe('server tag lists match src/recipeData', () => {
  const readList = (file, name) => {
    const src = fs.readFileSync(path.join(__dirname, '../../src/recipeData', file), 'utf8')
    const body = src.match(new RegExp(`const ${name}: string\\[\\] = \\[([\\s\\S]*?)\\]`))[1]
    return [...body.matchAll(/'([^']*)'/g)].map((m) => m[1])
  }
  it.each([
    ['cuisinesList.ts', 'cuisinesList', CUISINES],
    ['mealTypesList.ts', 'mealTypesList', MEAL_TYPES],
    ['dietLabels.ts', 'dietLabels', DIET_LABELS],
  ])('%s', (file, name, serverList) => {
    expect(serverList).toEqual(readList(file, name))
  })
})

describe('gatherRecipeText', () => {
  it('scans the parsed unit, which the recipe page shows', () => {
    const row = parsedRow('x', '1 cup flour', { parsedIngredient: { originalIngredientString: '1 cup flour', unit: 'SLURWORD' } })
    expect(gatherRecipeText({ title: 'T', ingredients: [row], instructions: [] })).toContain('SLURWORD')
  })
})
