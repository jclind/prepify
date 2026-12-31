/**
 * Core recipe routes (server/routes/recipes.js).
 * firebase-admin is auto-mocked to resolve verifyIdToken to { uid: 'test-uid' }.
 */

const request = require('supertest')
const { ObjectId } = require('mongodb')
const admin = require('firebase-admin') // auto-mocked
const app = require('../app')
const { getDB } = require('../db')
const {
  seedRecipe,
  seedRecipes,
  seedUserRecipeData,
  seedRating,
} = require('./helpers/seed')

const TEST_UID = 'test-uid'
const AUTH_HEADER = { Authorization: 'Bearer fake-test-token' }
const RECIPE_ID = 'recipe-001'

let server
beforeAll(() => {
  server = app.listen(0)
})
afterAll((done) => {
  server.close(done)
})

const BASE_RECIPE = {
  _id: RECIPE_ID,
  title: 'Tuscan Chicken Skillet',
  cuisine: 'Italian',
  mealTypes: ['dinner'],
  nutritionLabels: ['low-carb'],
  numTimesSaved: 0,
  numTimesMade: 0,
  views: 0,
  rating: { rateCount: 0, rateValue: 0 },
  createdAt: '1000000',
  description: 'A great dish',
  ingredients: [{ id: 'i1', name: 'chicken' }],
  instructions: [{ step: 'Cook the chicken' }],
  recipeImage:
    'https://firebasestorage.googleapis.com/v0/b/test-bucket/o/recipeImages%2Ftest-uid%2Ftuscan.jpg?alt=media&token=abc',
}

beforeEach(async () => {
  await getDB().collection('usernames').updateOne(
    { _id: TEST_UID },
    { $set: { username: 'testuser', username_lower: 'testuser' } },
    { upsert: true }
  )
})

afterEach(async () => {
  const db = getDB()
  await Promise.all([
    db.collection('recipes').deleteMany({}),
    db.collection('userRecipeData').deleteMany({}),
    db.collection('stats').deleteMany({}),
    db.collection('ratings').deleteMany({}),
    db.collection('usernames').deleteMany({}),
    db.collection('userProfiles').deleteMany({}),
  ])
})

// ─── GET /recipes ─────────────────────────────────────────────────────────────

describe('GET /recipes', () => {
  beforeEach(async () => {
    await getDB().collection('recipes').insertMany([
      { ...BASE_RECIPE },
      { ...BASE_RECIPE, _id: 'recipe-002', title: 'Beef Tacos', cuisine: 'Mexican', mealTypes: ['lunch'], nutritionLabels: [] },
      { ...BASE_RECIPE, _id: 'recipe-003', title: 'Pasta Primavera', cuisine: 'Italian', mealTypes: ['lunch'], nutritionLabels: [] },
    ])
  })

  it('returns { recipeList, total_results } and paginates', async () => {
    const res = await request(server).get('/api/recipes?page=0&recipesPerPage=2')
    expect(res.status).toBe(200)
    expect(res.body.recipeList).toHaveLength(2)
    expect(res.body.total_results).toBe(3)
  })

  it('filters results by search query (q)', async () => {
    const res = await request(server).get('/api/recipes?q=chicken')
    expect(res.status).toBe(200)
    expect(res.body.recipeList).toHaveLength(1)
    expect(res.body.recipeList[0].title).toBe('Tuscan Chicken Skillet')
    expect(res.body.total_results).toBe(1)
  })

  it('caps recipesPerPage at 50 even when a larger page is requested', async () => {
    await getDB().collection('recipes').insertMany(
      Array.from({ length: 52 }, (_, i) => ({
        ...BASE_RECIPE,
        _id: `cap-recipe-${i}`,
        title: `Cap Recipe ${i}`,
      }))
    )

    const res = await request(server).get('/api/recipes?page=0&recipesPerPage=500')
    expect(res.status).toBe(200)
    expect(res.body.recipeList).toHaveLength(50)
    expect(res.body.total_results).toBe(55)
  })
})

describe('GET /recipes sorting & filters', () => {
  beforeEach(async () => {
    await getDB().collection('recipes').insertMany([
      { ...BASE_RECIPE, _id: 's-a', title: 'Alpha', mealTypes: ['breakfast'], nutritionLabels: ['vegan', 'gluten-free'], servingPrice: 100, totalTime: 10, createdAt: '3000', numTimesSaved: 5 },
      { ...BASE_RECIPE, _id: 's-b', title: 'Bravo', mealTypes: ['dinner'], nutritionLabels: ['gluten-free'], servingPrice: 300, totalTime: 50, createdAt: '1000', numTimesSaved: 1 },
      { ...BASE_RECIPE, _id: 's-c', title: 'Charlie', mealTypes: ['lunch', 'dinner'], nutritionLabels: ['vegan'], servingPrice: 200, totalTime: 30, createdAt: '2000', numTimesSaved: 9 },
    ])
  })

  it('cheapest sorts lowest servingPrice first', async () => {
    const res = await request(server).get('/api/recipes?order=cheapest')
    expect(res.status).toBe(200)
    expect(res.body.recipeList[0]._id).toBe('s-a')
  })

  it('popular sorts most-saved first', async () => {
    const res = await request(server).get('/api/recipes?order=popular')
    expect(res.status).toBe(200)
    expect(res.body.recipeList[0]._id).toBe('s-c')
  })

  it('filters by mealTypes and combines with tags (diet)', async () => {
    const meals = await request(server).get('/api/recipes?mealTypes=dinner')
    expect(meals.status).toBe(200)
    expect(meals.body.recipeList.map((r) => r._id).sort()).toEqual(['s-b', 's-c'])

    const combined = await request(server).get('/api/recipes?mealTypes=dinner&tags=vegan')
    expect(combined.status).toBe(200)
    expect(combined.body.recipeList.map((r) => r._id)).toEqual(['s-c'])
  })

  it('multiple diets require ALL labels (AND, not OR)', async () => {
    const res = await request(server).get('/api/recipes?diets=vegan,gluten-free')
    expect(res.status).toBe(200)
    expect(res.body.recipeList.map((r) => r._id)).toEqual(['s-a'])
  })

  it('priceUnder keeps recipes under that many cents, not at it, and drops unpriced ones', async () => {
    await getDB().collection('recipes').insertOne({ ...BASE_RECIPE, _id: 's-unpriced', servingPrice: 0 })
    const res = await request(server).get('/api/recipes?priceUnder=300')
    expect(res.status).toBe(200)
    expect(res.body.recipeList.map((r) => r._id).sort()).toEqual(['s-a', 's-c'])
    expect(res.body.total_results).toBe(2)
  })

  it('maxTime keeps recipes at or under that many minutes, and combines with the rest', async () => {
    const quick = await request(server).get('/api/recipes?maxTime=30')
    expect(quick.body.recipeList.map((r) => r._id).sort()).toEqual(['s-a', 's-c'])

    const both = await request(server).get('/api/recipes?maxTime=30&priceUnder=200&diets=vegan')
    expect(both.body.recipeList.map((r) => r._id)).toEqual(['s-a'])
  })

  it.each(['abc', '-5', '0', '', 'Infinity', 'NaN'])('ignores a limit of "%s"', async (value) => {
    const res = await request(server).get(`/api/recipes?priceUnder=${value}&maxTime=${value}`)
    expect(res.status).toBe(200)
    expect(res.body.recipeList).toHaveLength(3)
  })

  it('survives a repeated or bracketed limit', async () => {
    const twice = await request(server).get('/api/recipes?priceUnder=201&priceUnder=300')
    expect(twice.body.recipeList).toHaveLength(2)
    const operator = await request(server).get('/api/recipes?priceUnder[$gt]=0')
    expect(operator.status).toBe(200)
    expect(operator.body.recipeList).toHaveLength(3)
  })

  it('ignores a prototype-polluting order value (no 500)', async () => {
    const res = await request(server).get('/api/recipes?order=constructor')
    expect(res.status).toBe(200)
    expect(Array.isArray(res.body.recipeList)).toBe(true)
  })
})

describe('GET /recipes/facets', () => {
  beforeEach(async () => {
    await getDB().collection('recipes').insertMany([
      { ...BASE_RECIPE, _id: 'f-1', cuisine: 'Italian', mealTypes: ['dinner'], nutritionLabels: ['vegan'] },
      { ...BASE_RECIPE, _id: 'f-2', cuisine: 'Mexican', mealTypes: ['lunch'], nutritionLabels: ['gluten-free'] },
      { ...BASE_RECIPE, _id: 'f-3', cuisine: '', mealTypes: [], nutritionLabels: [] },
    ])
  })

  it('returns distinct non-empty values present in the catalog', async () => {
    const res = await request(server).get('/api/recipes/facets')
    expect(res.status).toBe(200)
    expect(res.body.cuisines.sort()).toEqual(['Italian', 'Mexican'])
    expect(res.body.diets.sort()).toEqual(['gluten-free', 'vegan'])
    expect(res.body.mealTypes.sort()).toEqual(['dinner', 'lunch'])
    expect(res.body.cuisines).not.toContain('')
  })

  it('invalidates the cache when addRecipe introduces a new cuisine/diet', async () => {
    const before = await request(server).get('/api/recipes/facets')
    expect(before.body.cuisines).not.toContain('Thai')

    const add = await request(server)
      .post('/api/addRecipe')
      .set(AUTH_HEADER)
      .send({
        title: 'Pad See Ew',
        description: 'Thai noodles',
        ingredients: [{ id: 'i1', label: 'noodles' }],
        instructions: [{ content: 'Stir fry' }],
        cuisine: 'Thai',
        mealTypes: ['Dinner'],
        nutritionLabels: ['VEGETARIAN'],
      })
    expect(add.status).toBe(201)

    const after = await request(server).get('/api/recipes/facets')
    expect(after.body.cuisines).toContain('Thai')
    expect(after.body.diets).toContain('VEGETARIAN')
  })
})

// ─── GET /getRecipe & card projection ─────────────────────────────────────────

describe('GET /getRecipe', () => {
  const STAMPS = ['moderatedBy', 'moderatedAt', 'featuredBy', 'featuredAt', 'publishUpdatedBy', 'publishUpdatedAt']

  const seedStamped = (over = {}) =>
    seedRecipe({
      ...BASE_RECIPE,
      _id: 'r-stamped',
      userId: TEST_UID,
      status: 'published',
      featured: true,
      views: 4,
      moderatedBy: 'admin-uid-AAA',
      moderatedAt: new Date().toISOString(),
      featuredBy: 'admin-uid-BBB',
      featuredAt: new Date().toISOString(),
      publishUpdatedBy: 'admin-uid-CCC',
      publishUpdatedAt: new Date().toISOString(),
      ...over,
    })

  afterEach(() => admin.__resetClaims())

  it('strips internal moderation stamps on anonymous read, keeps display fields, and increments views', async () => {
    await seedStamped()
    const res = await request(server).get('/api/getRecipe?id=r-stamped')
    expect(res.status).toBe(200)
    for (const k of STAMPS) expect(res.body).not.toHaveProperty(k)
    expect(res.body).toMatchObject({
      _id: 'r-stamped',
      title: BASE_RECIPE.title,
      userId: TEST_UID,
      status: 'published',
      featured: true,
      views: 5,
    })
  })

  it('answers a prefetch without counting a view, and still hides what is hidden', async () => {
    await seedStamped()
    const res = await request(server).get('/api/getRecipe?id=r-stamped&prefetch=1')
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ _id: 'r-stamped', views: 4 })
    for (const k of STAMPS) expect(res.body).not.toHaveProperty(k)
    expect((await getDB().collection('recipes').findOne({ _id: 'r-stamped' })).views).toBe(4)

    await getDB().collection('recipes').updateOne({ _id: 'r-stamped' }, { $set: { status: 'hidden' } })
    const hidden = await request(server).get('/api/getRecipe?id=r-stamped&prefetch=1')
    expect(hidden.status).toBe(404)
  })

  it("leaves out an older recipe's per-ingredient nutrition breakdown", async () => {
    await seedStamped({ nutritionData: { calories: 500, ingredients: [{ text: '1 egg' }] } })
    const res = await request(server).get('/api/getRecipe?id=r-stamped')
    expect(res.body.nutritionData).toEqual({ calories: 500 })
  })

  it('admin read sees the full doc with moderation stamps intact', async () => {
    await seedStamped()
    admin.__setClaims({ admin: true })
    const res = await request(server).get('/api/getRecipe?id=r-stamped').set(AUTH_HEADER)
    expect(res.status).toBe(200)
    for (const k of STAMPS) expect(res.body).toHaveProperty(k)
    expect(res.body.moderatedBy).toBe('admin-uid-AAA')
  })

  it('owner previewing their own pending_review recipe sees status without admin stamps', async () => {
    await seedStamped({ _id: 'r-stamped-held', status: 'pending_review' })
    const res = await request(server).get('/api/getRecipe?id=r-stamped-held').set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('pending_review')
    for (const k of STAMPS) expect(res.body).not.toHaveProperty(k)
  })

  it('authorUsername (D7): shows current handle after a rename', async () => {
    await seedRecipe({ ...BASE_RECIPE, _id: 'renamed', userId: 'author-r', authorUsername: 'oldname' })
    await getDB().collection('usernames').insertOne({ _id: 'author-r', username: 'NewName', username_lower: 'newname' })
    const res = await request(server).get('/api/getRecipe?id=renamed')
    expect(res.status).toBe(200)
    expect(res.body.authorUsername).toBe('NewName')
  })

  it('authorUsername (D7): falls back to saved handle when author has no record', async () => {
    await seedRecipe({ ...BASE_RECIPE, _id: 'no-handle', userId: 'legacy-uid', authorUsername: 'legacy' })
    const res = await request(server).get('/api/getRecipe?id=no-handle')
    expect(res.status).toBe(200)
    expect(res.body.authorUsername).toBe('legacy')
  })

  it('authorPhotoURL: attaches the author’s current approved photo', async () => {
    await seedRecipe({ ...BASE_RECIPE, _id: 'with-photo', userId: 'author-1' })
    await getDB().collection('userProfiles').insertOne({ _id: 'author-1', publicPhotoURL: 'https://img.example/me.jpg' })
    const res = await request(server).get('/api/getRecipe?id=with-photo')
    expect(res.status).toBe(200)
    expect(res.body.authorPhotoURL).toBe('https://img.example/me.jpg')
  })

  it('authorPhotoURL: hides private author photo from public but shows to owner', async () => {
    await seedRecipe({ ...BASE_RECIPE, _id: 'private-author', userId: TEST_UID })
    await getDB().collection('userProfiles').insertOne({
      _id: TEST_UID,
      publicPhotoURL: 'https://img.example/private.jpg',
      isPublic: false,
    })

    const pub = await request(server).get('/api/getRecipe?id=private-author')
    expect(pub.status).toBe(200)
    expect(pub.body.authorPhotoURL).toBeNull()

    const owner = await request(server).get('/api/getRecipe?id=private-author').set(AUTH_HEADER)
    expect(owner.status).toBe(200)
    expect(owner.body.authorPhotoURL).toBe('https://img.example/private.jpg')
  })

  it('optionalAuth treats a rejected token as anonymous (denies owner pending_review preview)', async () => {
    await seedRecipe({ ...BASE_RECIPE, _id: 'pending-opt', userId: TEST_UID, status: 'pending_review' })
    admin.__verifyIdToken.mockRejectedValueOnce(new Error('invalid signature'))

    const res = await request(server).get('/api/getRecipe?id=pending-opt').set(AUTH_HEADER)
    expect(res.status).toBe(404)
  })
})

describe('public list endpoints — card projection', () => {
  const CARD_INTERNAL = [
    'userId',
    'status',
    'moderatedBy',
    'moderatedAt',
    'featuredBy',
    'featuredAt',
    'publishUpdatedBy',
    'publishUpdatedAt',
  ]

  it('GET /recipes and GET /getTrendingRecipes cards omit author uid and internal stamps', async () => {
    await seedRecipe({
      ...BASE_RECIPE,
      _id: 'card-stamped',
      userId: TEST_UID,
      status: 'published',
      featured: true,
      moderatedBy: 'admin-uid-AAA',
      featuredBy: 'admin-uid-BBB',
      publishUpdatedBy: 'admin-uid-CCC',
    })

    const browse = await request(server).get('/api/recipes')
    const browseCard = browse.body.recipeList.find((r) => r._id === 'card-stamped')
    expect(browseCard).toMatchObject({ title: BASE_RECIPE.title, cuisine: 'Italian' })
    for (const k of CARD_INTERNAL) expect(browseCard).not.toHaveProperty(k)

    const trending = await request(server).get('/api/getTrendingRecipes')
    const trendingCard = trending.body.find((r) => r._id === 'card-stamped')
    expect(trendingCard).toMatchObject({ title: BASE_RECIPE.title })
    for (const k of CARD_INTERNAL) expect(trendingCard).not.toHaveProperty(k)
  })
})

// ─── POST /addRecipe ──────────────────────────────────────────────────────────

describe('POST /addRecipe', () => {
  const validBody = () => ({
    title: 'Test Recipe',
    description: 'A test recipe',
    ingredients: [{ id: 'i1', label: 'salt' }],
    instructions: [{ content: 'Add salt', index: 1, id: 's1' }],
    mealTypes: ['Dinner'],
  })

  it('rejects request with no auth token (401)', async () => {
    const res = await request(server).post('/api/addRecipe').send({})
    expect(res.status).toBe(401)
  })

  it('generates _id server-side and enforces safe defaults & verified userId', async () => {
    const res = await request(server)
      .post('/api/addRecipe')
      .set(AUTH_HEADER)
      .send({
        ...validBody(),
        _id: 'client-supplied-id',
        numTimesSaved: 99,
        numTimesMade: 10,
        views: 500,
      })

    expect(res.status).toBe(201)
    expect(res.body._id).toMatch(/^[a-f0-9]{24}$/)
    expect(res.body._id).not.toBe('client-supplied-id')

    const stored = await getDB().collection('recipes').findOne({ _id: new ObjectId(res.body._id) })
    expect(stored).toMatchObject({ numTimesSaved: 0, numTimesMade: 0, views: 0, userId: TEST_UID })
  })

  it('derives authorUsername from caller uid (anti-impersonation) and rejects callers with no username', async () => {
    const res = await request(server)
      .post('/api/addRecipe')
      .set(AUTH_HEADER)
      .send({ ...validBody(), authorUsername: 'famous_chef' })
    expect(res.status).toBe(201)
    const stored = await getDB().collection('recipes').findOne({ _id: new ObjectId(res.body._id) })
    expect(stored.authorUsername).toBe('testuser')

    await getDB().collection('usernames').deleteOne({ _id: TEST_UID })
    const noHandle = await request(server).post('/api/addRecipe').set(AUTH_HEADER).send(validBody())
    expect(noHandle.status).toBe(400)
    expect(noHandle.body.error).toMatch(/set a username/i)
    // The form sends the user to pick one on this code (DV-P3).
    expect(noHandle.body.code).toBe('USERNAME_REQUIRED')
  })

  it('ignores client-forged status, featured, rating, createdAt, and editedAt', async () => {
    const before = Date.now()
    const res = await request(server)
      .post('/api/addRecipe')
      .set(AUTH_HEADER)
      .send({
        ...validBody(),
        status: 'active',
        featured: true,
        rating: { rateCount: 99, rateValue: 5 },
        createdAt: '9999999999999',
        editedAt: '5000',
      })

    expect(res.status).toBe(201)
    const stored = await getDB().collection('recipes').findOne({ _id: new ObjectId(res.body._id) })
    expect(stored.status).toBeUndefined()
    expect(stored.featured).toBeUndefined()
    expect(stored.rating).toEqual({
      rateCount: 0,
      rateValue: 0,
      breakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    })
    expect(Number(stored.createdAt)).toBeGreaterThanOrEqual(before)
    expect(stored.editedAt).toBeNull()
  })

  it('enforces text and array input bounds (400)', async () => {
    const cases = [
      [{ title: 'A'.repeat(51) }, /Title cannot exceed/],
      [{ description: 'A'.repeat(2001) }, /Description cannot exceed/],
      [{ ingredients: Array.from({ length: 51 }, (_, i) => ({ id: `i${i}`, label: 'x' })) }, /more than 50 ingredients/],
      [{ instructions: Array.from({ length: 51 }, (_, i) => ({ id: `s${i}`, content: 'x', index: i + 1 })) }, /more than 50 instructions/],
      [{ instructions: [{ id: 's1', content: 'x'.repeat(1001), index: 1 }] }, /cannot exceed 1000 characters/],
      [{ servings: 0 }, /Servings must be between/],
      [{ servings: 2.5 }, /Servings must be a whole number/],
      [{ servings: '4' }, /Servings must be a number/],
      [{ prepTime: -5 }, /Prep time must be between/],
    ]
    for (const [override, pattern] of cases) {
      const res = await request(server)
        .post('/api/addRecipe')
        .set(AUTH_HEADER)
        .send({ ...validBody(), ...override })
      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(pattern)
    }
  })

  it('rejects non-object ingredient rows with 400, not 500 (CR-21)', async () => {
    for (const badRow of ['eggs', null, ['eggs']]) {
      const res = await request(server)
        .post('/api/addRecipe')
        .set(AUTH_HEADER)
        .send({ ...validBody(), servings: 2, ingredients: [{ id: 'i1', label: 'salt' }, badRow] })
      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(/Each ingredient must be an object/)
    }
  })

  it('rejects negative ingredient price, author price over $500, and over-cap recomputed servingPrice', async () => {
    const row = (id, cents, extra = {}) => ({
      id,
      parsedIngredient: { originalIngredientString: `1 ${id}` },
      ingredientData: { name: id, totalPriceUSACents: cents, ...extra },
    })

    const neg = await request(server)
      .post('/api/addRecipe')
      .set(AUTH_HEADER)
      .send({ ...validBody(), servings: 1, ingredients: [row('gold', 10_000), row('rebate', -500)] })
    expect(neg.status).toBe(400)
    expect(neg.body.error).toMatch(/ingredient price must be a number of \$0 or more/)

    const overAuthor = await request(server)
      .post('/api/addRecipe')
      .set(AUTH_HEADER)
      .send({ ...validBody(), servings: 1, ingredients: [row('saffron', 50_001, { priceBasis: 'author' })] })
    expect(overAuthor.status).toBe(400)
    expect(overAuthor.body.error).toMatch(/can't be more than \$500/)

    const overCap = await request(server)
      .post('/api/addRecipe')
      .set(AUTH_HEADER)
      .send({ ...validBody(), servings: 1, servingPrice: 100, ingredients: [row('diamond', 2_000_000)] })
    expect(overCap.status).toBe(400)
    expect(overCap.body.error).toMatch(/Serving price must be between/)
  })

  it('server-recomputes servingPrice (V1), ignoring lowball client value and null ingredientData rows', async () => {
    const res = await request(server)
      .post('/api/addRecipe')
      .set(AUTH_HEADER)
      .send({
        ...validBody(),
        servings: 4,
        servingPrice: 1,
        ingredients: [
          { id: 'i1', parsedIngredient: { originalIngredientString: 'i1' }, ingredientData: { name: 'i1', totalPriceUSACents: 1000 } },
          { id: 'i2', parsedIngredient: { originalIngredientString: 'i2' }, ingredientData: null, error: { message: 'lookup failed' } },
        ],
      })

    expect(res.status).toBe(201)
    const stored = await getDB().collection('recipes').findOne({ _id: new ObjectId(res.body._id) })
    expect(stored.servingPrice).toBe(250)
  })
})

// ─── PUT /editRecipe ──────────────────────────────────────────────────────────

describe('PUT /editRecipe', () => {
  const OWNED_RECIPE = {
    ...BASE_RECIPE,
    userId: TEST_UID,
    rating: { rateCount: 12, rateValue: 4.5 },
    numTimesSaved: 7,
    numTimesMade: 3,
    views: 99,
    editedAt: null,
  }

  const validEdit = () => ({
    title: 'Updated Title',
    description: 'An updated description',
    ingredients: [{ id: 'i1', label: 'chicken' }],
    instructions: [{ content: 'Cook it well', index: 1, id: 's1' }],
    mealTypes: ['Dinner'],
  })

  const priced = (id, cents) => ({
    id,
    parsedIngredient: { originalIngredientString: `${id} ingredient` },
    ingredientData: { name: id, totalPriceUSACents: cents },
  })

  beforeEach(async () => {
    await seedRecipe({ ...OWNED_RECIPE })
  })

  it('rejects request with no auth token (401)', async () => {
    const res = await request(server).put(`/api/editRecipe?recipeId=${RECIPE_ID}`).send(validEdit())
    expect(res.status).toBe(401)
  })

  it('rejects an edit by a non-owner (403) and leaves the recipe unchanged', async () => {
    const db = getDB()
    await db.collection('recipes').deleteOne({ _id: RECIPE_ID })
    await seedRecipe({ ...OWNED_RECIPE, userId: 'someone-else' })

    const res = await request(server).put(`/api/editRecipe?recipeId=${RECIPE_ID}`).set(AUTH_HEADER).send(validEdit())
    expect(res.status).toBe(403)
    const stored = await db.collection('recipes').findOne({ _id: RECIPE_ID })
    expect(stored.title).toBe(OWNED_RECIPE.title)
    expect(stored.editedAt).toBeNull()
  })

  it('updates editable fields and stamps editedAt', async () => {
    const res = await request(server).put(`/api/editRecipe?recipeId=${RECIPE_ID}`).set(AUTH_HEADER).send(validEdit())
    expect(res.status).toBe(200)

    const stored = await getDB().collection('recipes').findOne({ _id: RECIPE_ID })
    expect(stored.title).toBe('Updated Title')
    expect(stored.description).toBe('An updated description')
    expect(typeof stored.editedAt).toBe('string')
  })

  it('preserves protected fields even if client tries to overwrite them', async () => {
    const res = await request(server)
      .put(`/api/editRecipe?recipeId=${RECIPE_ID}`)
      .set(AUTH_HEADER)
      .send({
        ...validEdit(),
        rating: { rateCount: 9999, rateValue: 1 },
        numTimesSaved: 0,
        numTimesMade: 0,
        views: 0,
        userId: 'someone-else',
        _id: 'hijacked-id',
        createdAt: '1',
      })

    expect(res.status).toBe(200)
    const stored = await getDB().collection('recipes').findOne({ _id: RECIPE_ID })
    expect(stored).toMatchObject({
      _id: RECIPE_ID,
      userId: TEST_UID,
      rating: { rateCount: 12, rateValue: 4.5 },
      numTimesSaved: 7,
      numTimesMade: 3,
      views: 99,
      createdAt: OWNED_RECIPE.createdAt,
    })
  })

  it('recomputes servingPrice ignoring a lowball client value on edit', async () => {
    const res = await request(server)
      .put(`/api/editRecipe?recipeId=${RECIPE_ID}`)
      .set(AUTH_HEADER)
      .send({ ...validEdit(), ingredients: [priced('i1', 1000)], servings: 4, servingPrice: 1 })
    expect(res.status).toBe(200)
    const stored = await getDB().collection('recipes').findOne({ _id: RECIPE_ID })
    expect(stored.servingPrice).toBe(250)
  })

  it('falls back to existing stored servings when edit payload omits servings', async () => {
    const db = getDB()
    await db.collection('recipes').updateOne({ _id: RECIPE_ID }, { $set: { servings: 5 } })

    const res = await request(server)
      .put(`/api/editRecipe?recipeId=${RECIPE_ID}`)
      .set(AUTH_HEADER)
      .send({ ...validEdit(), ingredients: [priced('i1', 1000)] })

    expect(res.status).toBe(200)
    const stored = await db.collection('recipes').findOne({ _id: RECIPE_ID })
    expect(stored.servingPrice).toBe(200)
    expect(stored.servings).toBe(5)
  })
})

// ─── Save / Unsave / Saved IDs ────────────────────────────────────────────────

describe('POST/DELETE /recipes/:id/save & GET /getSavedRecipeIds', () => {
  beforeEach(async () => {
    await getDB().collection('recipes').insertOne({ ...BASE_RECIPE, numTimesSaved: 0 })
  })

  it('saves a recipe, increments numTimesSaved, and returns 409 on duplicate', async () => {
    const first = await request(server).post(`/api/recipes/${RECIPE_ID}/save`).set(AUTH_HEADER)
    expect(first.status).toBe(200)
    expect(first.body).toEqual({ saved: true })
    expect((await getDB().collection('recipes').findOne({ _id: RECIPE_ID })).numTimesSaved).toBe(1)

    const dup = await request(server).post(`/api/recipes/${RECIPE_ID}/save`).set(AUTH_HEADER)
    expect(dup.status).toBe(409)
  })

  it('does not double-count numTimesSaved under concurrent saves (TOCTOU)', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(server).post(`/api/recipes/${RECIPE_ID}/save`).set(AUTH_HEADER)
      )
    )
    expect(results.filter((r) => r.status === 200)).toHaveLength(1)
    expect(results.filter((r) => r.status === 409)).toHaveLength(4)

    const db = getDB()
    expect((await db.collection('recipes').findOne({ _id: RECIPE_ID })).numTimesSaved).toBe(1)
    expect((await db.collection('userRecipeData').findOne({ _id: TEST_UID })).savedRecipes).toHaveLength(1)
  })

  // One account's userRecipeData is a single document, so an unbounded list can
  // grow past Mongo's 16 MB limit and break that account.
  it('refuses saves, auto-saves and made marks past the 2,000 cap', async () => {
    const full = Array.from({ length: 2000 }, (_, i) => ({ recipeId: `full-${i}` }))
    await getDB()
      .collection('userRecipeData')
      .insertOne({ _id: TEST_UID, savedRecipes: full, madeRecipes: full })

    const refused = await Promise.all([
      request(server).post(`/api/recipes/${RECIPE_ID}/save`).set(AUTH_HEADER),
      request(server).patch(`/api/recipes/${RECIPE_ID}/collections`).set(AUTH_HEADER).send({ collectionIds: [] }),
      request(server).post(`/api/madeRecipe?recipeId=${RECIPE_ID}`).set(AUTH_HEADER),
    ])
    expect(refused.map((r) => [r.status, r.body.code])).toEqual(Array(3).fill([409, 'LIST_FULL']))

    const doc = await getDB().collection('userRecipeData').findOne({ _id: TEST_UID })
    expect([doc.savedRecipes.length, doc.madeRecipes.length]).toEqual([2000, 2000])
  })

  // 2,000 long ids would pass 16 MB even under the count cap.
  it('refuses saves, auto-saves and made marks with an overlong id (400)', async () => {
    const longId = 'x'.repeat(65)
    const refused = await Promise.all([
      request(server).post(`/api/recipes/${longId}/save`).set(AUTH_HEADER),
      request(server).patch(`/api/recipes/${longId}/collections`).set(AUTH_HEADER).send({ collectionIds: [] }),
      request(server).post(`/api/madeRecipe?recipeId=${longId}`).set(AUTH_HEADER),
    ])
    expect(refused.map((r) => [r.status, r.body.error])).toEqual(Array(3).fill([400, 'recipeId is too long']))
  })

  it('unsaves a saved recipe, decrements numTimesSaved, and 404s when not saved', async () => {
    const notSaved = await request(server).delete('/api/recipes/not-saved/save').set(AUTH_HEADER)
    expect(notSaved.status).toBe(404)

    await request(server).post(`/api/recipes/${RECIPE_ID}/save`).set(AUTH_HEADER)
    const unsaved = await request(server).delete(`/api/recipes/${RECIPE_ID}/save`).set(AUTH_HEADER)
    expect(unsaved.status).toBe(200)
    expect(unsaved.body).toEqual({ unsaved: true })
    expect((await getDB().collection('recipes').findOne({ _id: RECIPE_ID })).numTimesSaved).toBe(0)
  })

  it('does not decrement numTimesSaved below 0', async () => {
    const db = getDB()
    await db.collection('userRecipeData').insertOne({
      _id: TEST_UID,
      savedRecipes: [{ recipeId: RECIPE_ID, dateSaved: '12345' }],
    })
    const res = await request(server).delete(`/api/recipes/${RECIPE_ID}/save`).set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect((await db.collection('recipes').findOne({ _id: RECIPE_ID })).numTimesSaved).toBe(0)
  })

  it('GET /getSavedRecipeIds requires auth and round-trips save/unsave', async () => {
    expect((await request(server).get('/api/getSavedRecipeIds')).status).toBe(401)
    expect((await request(server).get('/api/getSavedRecipeIds').set(AUTH_HEADER)).body).toEqual([])

    await request(server).post(`/api/recipes/${RECIPE_ID}/save`).set(AUTH_HEADER)
    expect((await request(server).get('/api/getSavedRecipeIds').set(AUTH_HEADER)).body).toEqual([RECIPE_ID])

    await request(server).delete(`/api/recipes/${RECIPE_ID}/save`).set(AUTH_HEADER)
    expect((await request(server).get('/api/getSavedRecipeIds').set(AUTH_HEADER)).body).toEqual([])
  })
})

// ─── POST /madeRecipe ─────────────────────────────────────────────────────────

describe('POST /madeRecipe', () => {
  beforeEach(async () => {
    await getDB().collection('recipes').insertOne({ ...BASE_RECIPE, numTimesMade: 0 })
  })

  it('requires auth and increments numTimesMade on first call', async () => {
    expect((await request(server).post(`/api/madeRecipe?recipeId=${RECIPE_ID}`)).status).toBe(401)

    const res = await request(server).post(`/api/madeRecipe?recipeId=${RECIPE_ID}`).set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ made: true })
    expect((await getDB().collection('recipes').findOne({ _id: RECIPE_ID })).numTimesMade).toBe(1)
    expect((await getDB().collection('userRecipeData').findOne({ _id: TEST_UID })).madeRecipes).toEqual([
      { recipeId: RECIPE_ID },
    ])
  })

  it('is idempotent and does not inflate numTimesMade on repeated calls', async () => {
    for (let i = 0; i < 3; i++) {
      await request(server).post(`/api/madeRecipe?recipeId=${RECIPE_ID}`).set(AUTH_HEADER)
    }
    expect((await getDB().collection('recipes').findOne({ _id: RECIPE_ID })).numTimesMade).toBe(1)
    expect((await getDB().collection('userRecipeData').findOne({ _id: TEST_UID })).madeRecipes).toHaveLength(1)
  })
})

// ─── DELETE /deleteRecipe ─────────────────────────────────────────────────────

describe('DELETE /deleteRecipe', () => {
  const OTHER_UID = 'other-user'
  const KEEP_ID = 'recipe-keep'

  beforeEach(async () => {
    admin.__deleteFile.mockClear()
    await seedRecipe({ ...BASE_RECIPE, userId: TEST_UID })
    await seedUserRecipeData(TEST_UID, {
      userRecipes: [{ recipeId: RECIPE_ID }],
      savedRecipes: [{ recipeId: RECIPE_ID, dateSaved: '1000' }],
      madeRecipes: [{ recipeId: RECIPE_ID }],
    })
    await seedUserRecipeData(OTHER_UID, {
      savedRecipes: [
        { recipeId: RECIPE_ID, dateSaved: '2000' },
        { recipeId: KEEP_ID, dateSaved: '3000' },
      ],
      madeRecipes: [{ recipeId: RECIPE_ID }],
    })
    await seedRating({ username: 'someone', recipeId: RECIPE_ID, rating: 5, reviewText: 'Great' })
    await seedRating({ username: 'someone', recipeId: KEEP_ID, rating: 3 })
  })

  it('rejects request with no auth token (401)', async () => {
    const res = await request(server).delete(`/api/deleteRecipe?recipeId=${RECIPE_ID}`)
    expect(res.status).toBe(401)
  })

  it('rejects deletion attempt by non-owner (403) without cleanup or storage delete', async () => {
    const db = getDB()
    await db.collection('recipes').deleteOne({ _id: RECIPE_ID })
    await seedRecipe({ ...BASE_RECIPE, userId: 'someone-else' })

    const res = await request(server).delete(`/api/deleteRecipe?recipeId=${RECIPE_ID}`).set(AUTH_HEADER)
    expect(res.status).toBe(403)
    expect(await db.collection('recipes').findOne({ _id: RECIPE_ID })).not.toBeNull()
    expect(await db.collection('ratings').countDocuments({ recipeId: RECIPE_ID })).toBe(1)
    expect(admin.__deleteFile).not.toHaveBeenCalled()
  })

  it('cascades cleanup across owner/other lists, ratings, and storage image without touching unrelated data', async () => {
    const res = await request(server).delete(`/api/deleteRecipe?recipeId=${RECIPE_ID}`).set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ deleted: true })

    const db = getDB()
    expect(await db.collection('recipes').findOne({ _id: RECIPE_ID })).toBeNull()
    expect(await db.collection('ratings').countDocuments({ recipeId: RECIPE_ID })).toBe(0)
    expect(await db.collection('ratings').countDocuments({ recipeId: KEEP_ID })).toBe(1)

    const owner = await db.collection('userRecipeData').findOne({ _id: TEST_UID })
    expect(owner.userRecipes).toHaveLength(0)
    expect(owner.savedRecipes).toHaveLength(0)
    expect(owner.madeRecipes).toHaveLength(0)

    const other = await db.collection('userRecipeData').findOne({ _id: OTHER_UID })
    expect(other.savedRecipes).toEqual([{ recipeId: KEEP_ID, dateSaved: '3000' }])
    expect(other.madeRecipes).toHaveLength(0)
    // The photo and the image function's three resized copies.
    expect(admin.__deleteFile).toHaveBeenCalledTimes(4)
  })

  it('does not delete a Storage file outside the owner’s prefix (Storage prefix IDOR)', async () => {
    const db = getDB()
    await db.collection('recipes').updateOne(
      { _id: RECIPE_ID },
      { $set: { recipeImage: 'https://firebasestorage.googleapis.com/v0/b/test-bucket/o/profilePhotos%2Fvictim-uid?alt=media&token=abc' } }
    )

    const res = await request(server).delete(`/api/deleteRecipe?recipeId=${RECIPE_ID}`).set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(await db.collection('recipes').findOne({ _id: RECIPE_ID })).toBeNull()
    expect(admin.__deleteFile).not.toHaveBeenCalled()
  })

  it.each([
    ['the same photo', BASE_RECIPE.recipeImage],
    ['one of its resized copies', 'https://firebasestorage.googleapis.com/v0/b/test-bucket/o/recipeImages%2Ftest-uid%2Ftuscan_400x400.webp?alt=media'],
  ])('keeps the photo while another of the author’s recipes uses %s', async (_label, recipeImage) => {
    await seedRecipe({ ...BASE_RECIPE, _id: 'recipe-twin', userId: TEST_UID, recipeImage })
    const res = await request(server).delete(`/api/deleteRecipe?recipeId=${RECIPE_ID}`).set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(admin.__deleteFile).not.toHaveBeenCalled()
  })

  it('succeeds (200) even if storage image deletion fails', async () => {
    admin.__deleteFile.mockRejectedValueOnce(new Error('storage down'))
    const res = await request(server).delete(`/api/deleteRecipe?recipeId=${RECIPE_ID}`).set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(await getDB().collection('recipes').findOne({ _id: RECIPE_ID })).toBeNull()
  })
})

// ─── Autocomplete / Trending / For-You / Random ───────────────────────────────

describe('GET /searchAutoCompleteRecipes', () => {
  beforeEach(async () => {
    await seedRecipes([
      { _id: 'ac-1', title: 'Apple Pie', recipeImage: 'apple.jpg' },
      { _id: 'ac-2', title: 'Apple Crumble', recipeImage: 'crumble.jpg' },
      { _id: 'ac-3', title: 'Banana Bread', recipeImage: 'banana.jpg' },
    ])
  })

  it('returns matching recipes and caps at 8', async () => {
    await seedRecipes(Array.from({ length: 10 }, (_, i) => ({ _id: `extra-${i}`, title: `apple-extra-${i}` })))
    const res = await request(server).get('/api/searchAutoCompleteRecipes?title=apple')
    expect(res.status).toBe(200)
    expect(res.body.length).toBeLessThanOrEqual(8)
    expect(res.body.map((r) => r.title)).not.toContain('Banana Bread')
  })

  it('surfaces near-misses for a typo via the fuzzy fallback', async () => {
    const res = await request(server).get('/api/searchAutoCompleteRecipes?title=aple')
    expect(res.status).toBe(200)
    const titles = res.body.map((r) => r.title)
    expect(titles).toContain('Apple Pie')
    expect(titles).toContain('Apple Crumble')
    expect(titles).not.toContain('Banana Bread')
  })

  it('surfaces a stemmed word match via the $text tier', async () => {
    await seedRecipes([{ _id: 'ac-grill', title: 'Grilled Salmon' }])
    const res = await request(server).get('/api/searchAutoCompleteRecipes?title=grilling')
    expect(res.status).toBe(200)
    expect(res.body.map((r) => r.title)).toContain('Grilled Salmon')
  })
})

describe('GET /getTrendingRecipes', () => {
  it('returns recipes sorted by views descending and caps limit at 20', async () => {
    await seedRecipes(
      Array.from({ length: 25 }, (_, i) => ({ _id: `tr-${i}`, title: `Recipe ${i}`, views: i * 10 }))
    )
    const res = await request(server).get('/api/getTrendingRecipes?limit=100')
    expect(res.status).toBe(200)
    expect(res.body).toHaveLength(20)
    expect(res.body[0]._id).toBe('tr-24')
    expect(res.body[1]._id).toBe('tr-23')
  })
})

describe('GET /getForYouRecipes', () => {
  it('rejects request with no auth token (401)', async () => {
    const res = await request(server).get('/api/getForYouRecipes')
    expect(res.status).toBe(401)
  })

  it('returns [] when the user has too little signal (< MIN_SIGNAL)', async () => {
    await seedRecipes([
      { ...BASE_RECIPE, _id: 'fy-a', cuisine: 'Italian' },
      { ...BASE_RECIPE, _id: 'fy-b', cuisine: 'Italian' },
    ])
    await seedUserRecipeData(TEST_UID, {
      savedRecipes: [
        { recipeId: 'fy-a', dateSaved: '1' },
        { recipeId: 'fy-b', dateSaved: '2' },
      ],
    })
    const res = await request(server).get('/api/getForYouRecipes').set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body).toEqual([])
  })

  it('recommends unseen on-taste recipes excluding seen, own, hidden, and off-taste popular', async () => {
    await seedRecipes([
      { ...BASE_RECIPE, _id: 'fy-s1', cuisine: 'Italian', mealTypes: ['dinner'] },
      { ...BASE_RECIPE, _id: 'fy-s2', cuisine: 'Italian', mealTypes: ['dinner'] },
      { ...BASE_RECIPE, _id: 'fy-s3', cuisine: 'Italian', mealTypes: ['dinner'] },
      { ...BASE_RECIPE, _id: 'fy-c1', cuisine: 'Italian', mealTypes: ['dinner'] },
      { ...BASE_RECIPE, _id: 'fy-own', cuisine: 'Italian', mealTypes: ['dinner'], userId: TEST_UID },
      { ...BASE_RECIPE, _id: 'fy-hidden', cuisine: 'Italian', mealTypes: ['dinner'], status: 'hidden' },
      {
        ...BASE_RECIPE,
        _id: 'fy-popular',
        cuisine: 'French',
        mealTypes: ['breakfast'],
        nutritionLabels: [],
        rating: { rateCount: 200, rateValue: 5 },
        numTimesSaved: 500,
      },
    ])
    await seedUserRecipeData(TEST_UID, {
      savedRecipes: [
        { recipeId: 'fy-s1', dateSaved: '1' },
        { recipeId: 'fy-s2', dateSaved: '2' },
        { recipeId: 'fy-s3', dateSaved: '3' },
      ],
    })

    const res = await request(server).get('/api/getForYouRecipes').set(AUTH_HEADER)
    expect(res.status).toBe(200)
    expect(res.body.map((r) => r._id)).toEqual(['fy-c1'])
  })
})

describe('GET /recipes/random', () => {
  it('returns visible-only recipes honoring exclude and 404s when empty or only hidden', async () => {
    expect((await request(server).get('/api/recipes/random')).status).toBe(404)

    await seedRecipes([{ ...BASE_RECIPE, _id: 'rnd-hidden', status: 'hidden' }])
    expect((await request(server).get('/api/recipes/random')).status).toBe(404)

    await seedRecipes([
      { ...BASE_RECIPE, _id: 'rnd-a', title: 'A' },
      { ...BASE_RECIPE, _id: 'rnd-b', title: 'B' },
    ])
    for (let i = 0; i < 4; i++) {
      const res = await request(server).get('/api/recipes/random?exclude=rnd-a')
      expect(res.status).toBe(200)
      expect(res.body._id).toBe('rnd-b')
    }
  })

  it('gives a signal user a weighted on-taste pick and falls back to random visible when none exist', async () => {
    await seedRecipes([
      { ...BASE_RECIPE, _id: 'rnd-s1', cuisine: 'Italian', mealTypes: ['dinner'] },
      { ...BASE_RECIPE, _id: 'rnd-s2', cuisine: 'Italian', mealTypes: ['dinner'] },
      { ...BASE_RECIPE, _id: 'rnd-s3', cuisine: 'Italian', mealTypes: ['dinner'] },
      { ...BASE_RECIPE, _id: 'rnd-on', cuisine: 'Italian', mealTypes: ['dinner'] },
      { ...BASE_RECIPE, _id: 'rnd-own', cuisine: 'Italian', mealTypes: ['dinner'], userId: TEST_UID },
      { ...BASE_RECIPE, _id: 'rnd-off', cuisine: 'Thai', mealTypes: ['breakfast'], nutritionLabels: [] },
    ])
    await seedUserRecipeData(TEST_UID, {
      savedRecipes: [
        { recipeId: 'rnd-s1', dateSaved: '1' },
        { recipeId: 'rnd-s2', dateSaved: '2' },
        { recipeId: 'rnd-s3', dateSaved: '3' },
      ],
    })

    for (let i = 0; i < 4; i++) {
      const res = await request(server).get('/api/recipes/random').set(AUTH_HEADER)
      expect(res.status).toBe(200)
      expect(res.body._id).toBe('rnd-on')
    }

    // Remove on-taste candidate → falls back to remaining visible unseen off-taste recipe.
    await getDB().collection('recipes').deleteOne({ _id: 'rnd-on' })
    const fallback = await request(server).get('/api/recipes/random').set(AUTH_HEADER)
    expect(fallback.status).toBe(200)
    expect(fallback.body._id).toBe('rnd-off')
  })
})

// ─── Phase 5-D _id coercion regression tests ─────────────────────────────────

describe('Phase 5-D — recipeIdQuery coercion', () => {
  it('GET /getRecipe finds a recipe stored with a native ObjectId _id', async () => {
    const oid = new ObjectId()
    const hex = oid.toHexString()
    await seedRecipe({ ...BASE_RECIPE, _id: oid, views: 5 })

    const res = await request(server).get(`/api/getRecipe?id=${hex}`)
    expect(res.status).toBe(200)
    expect(res.body._id).toBe(hex)
    expect(res.body.views).toBe(6)
  })

  it('GET /getSavedRecipes returns recipes saved as both string and ObjectId _ids', async () => {
    const stringId = 'legacy-recipe-001'
    const oid = new ObjectId()
    const oidHex = oid.toHexString()

    await seedRecipe({ ...BASE_RECIPE, _id: stringId, title: 'Legacy' })
    await seedRecipe({ ...BASE_RECIPE, _id: oid, title: 'New' })
    await seedUserRecipeData(TEST_UID, {
      savedRecipes: [
        { recipeId: stringId, dateSaved: '1000' },
        { recipeId: oidHex, dateSaved: '2000' },
      ],
    })

    const res = await request(server)
      .get('/api/getSavedRecipes?page=0&recipesPerPage=10&order=new')
      .set(AUTH_HEADER)

    expect(res.status).toBe(200)
    expect(res.body.totalCount).toBe(2)
    expect(res.body.recipes.map((r) => r.title).sort()).toEqual(['Legacy', 'New'])
  })
})
