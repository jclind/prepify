/**
 * Recipe & draft schema validation (AC-8, AC-P5):
 * - Accepts full client payloads and drops unknown nested keys
 * - Rejects security/schema violations before moderation runs
 * - Confirms the shared validator is wired into addRecipe, editRecipe, and drafts
 */

jest.mock('../util/textModeration', () => ({ moderateText: jest.fn() }))
jest.mock('../util/imageModeration', () => ({ moderateImage: jest.fn() }))

const request = require('supertest')
const { ObjectId } = require('mongodb')
const app = require('../app')
const { getDB } = require('../db')
const { moderateText } = require('../util/textModeration')
const { moderateImage } = require('../util/imageModeration')

const TEST_UID = 'test-uid'
const AUTH = { Authorization: 'Bearer fake-test-token' }
const CLEAN = { allowed: true, severity: 'clean', reason: null, category: null, source: 'openai' }
const OWN_IMAGE = `https://firebasestorage.googleapis.com/v0/b/test-bucket/o/${encodeURIComponent(
  `recipeImages/${TEST_UID}/abc-123`
)}?alt=media&token=t`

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
    parsedRow('a1b2c3d4-0000-4000-8000-000000000002', '1 tsp salt', {
      ingredientData: { name: 'salt', imagePath: 'https://img.spoonacular.com/ingredients_100x100/salt.jpg', possibleUnits: ['g'], category: 'Spices and Seasonings', totalPriceUSACents: 25, priceBasis: 'author', priceConfidence: 'high' },
    }),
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

describe('client payloads accepted and sanitized', () => {
  it('POST /addRecipe stores the form submit, minus unused nutrition fields', async () => {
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

  it('POST/PUT /drafts and PUT /editRecipe accept client payloads', async () => {
    const created = await createDraft(draftPayload())
    expect(created.status).toBe(201)
    expect(created.body.ingredients).toEqual(draftPayload().ingredients)
    const updatedDraft = await request(server)
      .put(`/api/drafts/${created.body._id}`)
      .set(AUTH)
      .send({ ...draftPayload(), cuisine: '', mealTypes: [], updatedAt: created.body.updatedAt })
    expect(updatedDraft.status).toBe(200)
    expect(updatedDraft.body.cuisine).toBe('')

    const stored = { ...clientPayload(), _id: 'r1', userId: TEST_UID, rating: { rateCount: 0, rateValue: 0 } }
    await getDB().collection('recipes').insertOne(stored)
    const { _id, userId, rating, authorUsername, ...editBody } = stored
    const edited = await request(server).put('/api/editRecipe?recipeId=r1').set(AUTH).send({ ...editBody, title: 'Renamed' })
    expect(edited.status).toBe(200)
    expect(edited.body.title).toBe('Renamed')
    expect(edited.body.nutritionData).not.toHaveProperty('ingredients')
  })

  it('refuses nutrition numbers no recipe has', async () => {
    await create(clientPayload())
    const { nutritionData } = clientPayload()
    for (const bad of [{ calories: -5 }, { calories: 1e200 }, { lines: 1000 }, { counted: 1.5 }, { source: '<b>x</b>' }]) {
      const res = await create({ ...clientPayload(), nutritionData: { ...nutritionData, ...bad } })
      expect(res.status).toBe(400)
    }
    const fine = { source: 'USDA', lines: 3, counted: 2 }
    expect((await create({ ...clientPayload(), nutritionData: { ...nutritionData, ...fine } })).status).toBe(201)
  })

  // DV-20: an ingredient edit whose nutrition lookup failed keeps the old facts
  // marked outdated, so the next edit looks them up again.
  it('keeps nutritionData.outdated when it is true, and refuses any other value', async () => {
    const stored = { ...clientPayload(), _id: 'r1', userId: TEST_UID, rating: { rateCount: 0, rateValue: 0 } }
    await getDB().collection('recipes').insertOne(stored)
    const { _id, userId, rating, authorUsername, ...editBody } = stored
    const edit = (nutritionData) =>
      request(server).put('/api/editRecipe?recipeId=r1').set(AUTH).send({ ...editBody, nutritionData })
    const marked = await edit({ ...editBody.nutritionData, outdated: true })
    expect(marked.status).toBe(200)
    expect(marked.body.nutritionData.outdated).toBe(true)
    for (const outdated of ['yes', false, null]) {
      const bad = await edit({ ...editBody.nutritionData, outdated })
      expect(bad.status).toBe(400)
      expect(bad.body.error).toMatch(/outdated/i)
    }
  })

  // The parser's price an author typed over, so the form can put it back.
  it('keeps ingredientData.estimate beside an author price, through create, edit and drafts', async () => {
    const estimate = { totalPriceUSACents: 0, priceBasis: 'free', priceConfidence: 'high' }
    const typed = { name: 'flour', totalPriceUSACents: 400, priceBasis: 'author', priceConfidence: 'high', estimate }
    const sent = clientPayload()
    sent.ingredients = [parsedRow('x', '1 cup flour', { ingredientData: typed })]

    const res = await create(sent)
    expect(res.status).toBe(201)
    const recipes = getDB().collection('recipes')
    const stored = await recipes.findOne({ _id: new ObjectId(res.body._id) })
    expect(stored.ingredients).toEqual(sent.ingredients)
    // 400 cents over 4 servings: the estimate adds nothing.
    expect(stored.servingPrice).toBe(100)

    const older = { totalPriceUSACents: 42.35 } // a row priced before priceBasis existed
    const edited = await request(server)
      .put(`/api/editRecipe?recipeId=${res.body._id}`)
      .set(AUTH)
      .send({ ...sent, ingredients: [parsedRow('x', '1 cup flour', { ingredientData: { ...typed, estimate: older } })] })
    expect(edited.status).toBe(200)
    expect(edited.body.ingredients[0].ingredientData.estimate).toEqual(older)

    const draft = await createDraft({ ...draftPayload(), ingredients: sent.ingredients })
    expect(draft.status).toBe(201)
    expect(draft.body.ingredients).toEqual(sent.ingredients)
  })

  it('drops an estimate that has no author price beside it, no price in it, or unknown keys', async () => {
    const estimate = { totalPriceUSACents: 42, priceBasis: 'gram', priceConfidence: 'low' }
    const typed = { name: 'flour', totalPriceUSACents: 400, priceBasis: 'author', priceConfidence: 'high' }
    const row = (ingredientData) => parsedRow('x', '1 cup flour', { ingredientData })
    const draft = await createDraft({
      ...draftPayload(),
      ingredients: [
        row({ ...typed, priceBasis: 'gram', estimate }),
        row({ ...typed, totalPriceUSACents: null, estimate }),
        row({ ...typed, estimate: { priceBasis: 'gram' } }),
        row({ ...typed, estimate: { ...estimate, note: 'x' } }),
      ],
    })
    expect(draft.status).toBe(201)
    expect(draft.body.ingredients.map((r) => r.ingredientData)).toEqual([
      { ...typed, priceBasis: 'gram' },
      { ...typed, totalPriceUSACents: null },
      typed,
      { ...typed, estimate },
    ])
  })

  it('drops unknown nested keys on create', async () => {
    const p = clientPayload()
    p.ingredients[1] = {
      ...p.ingredients[1],
      extra: 'x',
      parsedIngredient: { ...p.ingredients[1].parsedIngredient, extra: 'x' },
      ingredientData: { ...p.ingredients[1].ingredientData, aisle: 'x' },
    }
    p.instructions[1] = { ...p.instructions[1], html: '<img>' }
    const res = await create(p)
    expect(res.status).toBe(201)
    const stored = await getDB().collection('recipes').findOne({ _id: new ObjectId(res.body._id) })
    expect(stored.ingredients[1]).toEqual(clientPayload().ingredients[1])
    expect(stored.instructions[1]).toEqual(clientPayload().instructions[1])
  })
})

describe('high-signal schema & security rejections', () => {
  it('rejects Spoonacular lookalike ingredient image URL before moderation', async () => {
    const p = clientPayload()
    p.ingredients.push(
      parsedRow('x', '1 egg', {
        ingredientData: { name: 'egg', imagePath: 'https://img.spoonacular.com.evil.example/ingredients_100x100/x.jpg' },
      })
    )
    const res = await create(p)
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/Spoonacular image URL/)
    expect(moderateText).not.toHaveBeenCalled()
    expect(await getDB().collection('recipes').countDocuments()).toBe(0)
  })

  it('rejects Mongo $gt / $where operator injection in title or nutritionData', async () => {
    const badTitle = await create({ ...clientPayload(), title: { $gt: '' } })
    expect(badTitle.status).toBe(400)
    expect(badTitle.body.error).toMatch(/Title must be text/)

    const p = clientPayload()
    p.nutritionData.totalNutrients = { $where: nutrient('Fat', 1, 'g') }
    const badNutrient = await create(p)
    expect(badNutrient.status).toBe(400)
    expect(badNutrient.body.error).toMatch(/invalid key/)
    expect(moderateText).not.toHaveBeenCalled()
  })

  it('rejects off-list cuisine, meal type, and diet label tags', async () => {
    const badCuisine = await create({ ...clientPayload(), cuisine: 'SLURWORD' })
    expect(badCuisine.status).toBe(400)
    expect(badCuisine.body.error).toMatch(/Cuisine must be one of/)

    const badDiet = await create({ ...clientPayload(), nutritionLabels: ['<b>x</b>'] })
    expect(badDiet.status).toBe(400)
    expect(badDiet.body.error).toMatch(/Diet labels must be one of/)
    expect(moderateText).not.toHaveBeenCalled()
  })

  it('rejects malformed ingredient rows and instruction steps', async () => {
    const p1 = clientPayload()
    p1.ingredients.push({ id: 'x', name: 'salt' })
    const badIng = await create(p1)
    expect(badIng.status).toBe(400)
    expect(badIng.body.error).toMatch(/ingredient line or a section label/)

    const badStep = await create({ ...clientPayload(), instructions: [{ step: 'Stir' }] })
    expect(badStep.status).toBe(400)
    expect(badStep.body.error).toMatch(/step or a section label/)
    expect(moderateText).not.toHaveBeenCalled()
  })

  it('rejects a malformed price estimate', async () => {
    const cases = [
      ['42', /estimate must be an object/],
      [null, /estimate must be an object/],
      [{ totalPriceUSACents: -1 }, /estimate must be a number of \$0 or more/],
      [{ totalPriceUSACents: '42' }, /estimate must be a number of \$0 or more/],
      [{ totalPriceUSACents: 42, priceBasis: 'author' }, /estimate basis must be one of/],
    ]
    for (const [estimate, pattern] of cases) {
      const res = await createDraft({
        ...draftPayload(),
        ingredients: [
          parsedRow('x', '1 cup flour', {
            ingredientData: { name: 'flour', totalPriceUSACents: 400, priceBasis: 'author', priceConfidence: 'high', estimate },
          }),
        ],
      })
      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(pattern)
    }
  })

  it('wires the same validator into PUT /editRecipe and POST/PUT /drafts', async () => {
    await getDB().collection('recipes').insertOne({ ...clientPayload(), _id: 'r1', userId: TEST_UID })
    const editRes = await request(server)
      .put('/api/editRecipe?recipeId=r1')
      .set(AUTH)
      .send({ ...clientPayload(), cuisine: 'SLURWORD' })
    expect(editRes.status).toBe(400)
    expect(editRes.body.error).toMatch(/Cuisine must be one of/)

    const badDraft = { ...draftPayload(), cuisine: 'SLURWORD' }
    const postDraft = await createDraft(badDraft)
    expect(postDraft.status).toBe(400)
    expect(postDraft.body.error).toMatch(/Cuisine must be one of/)

    const okDraft = await createDraft(draftPayload())
    const putDraft = await request(server)
      .put(`/api/drafts/${okDraft.body._id}`)
      .set(AUTH)
      .send({ ...badDraft, updatedAt: okDraft.body.updatedAt })
    expect(putDraft.status).toBe(400)
    expect(putDraft.body.error).toMatch(/Cuisine must be one of/)
  })
})
