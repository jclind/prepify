import { vi } from 'vitest'

// Mock firebase/storage so uploadRecipeImage doesn't reach the real SDK.
vi.mock('firebase/storage', () => ({
  getStorage: vi.fn(() => ({})),
  ref: vi.fn((_storage: unknown, path: string) => ({ path })),
  uploadBytes: vi.fn().mockResolvedValue(undefined),
  getDownloadURL: vi.fn().mockResolvedValue('https://fake.cdn/image.jpg'),
  deleteObject: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('src/api/auth', () => ({
  default: {
    getUID: vi.fn().mockReturnValue('test-uid'),
    getUsername: vi.fn().mockResolvedValue('testuser'),
  },
}))

const httpPost = vi.fn()
const httpPut = vi.fn()
const httpGet = vi.fn()
// Nutrition now goes through the server proxy (POST api/nutrition/details) on the
// shared `http` instance rather than a separate Edamam axios client. Keep the two
// concerns split in tests by routing that one URL to its own mock, so existing
// assertions on httpPost (e.g. calls[0] === 'api/addRecipe') stay accurate.
const nutritionPost = vi.fn()
vi.mock('src/api/http-common', () => ({
  http: {
    post: (url: string, ...rest: unknown[]) =>
      url === 'api/nutrition/details'
        ? nutritionPost(url, ...rest)
        : httpPost(url, ...rest),
    put: (...args: unknown[]) => httpPut(...args),
    get: (...args: unknown[]) => httpGet(...args),
  },
  isUnreachableError: (error: { isAxiosError?: boolean; response?: unknown }) =>
    !!error.isAxiosError && !error.response,
}))

// Import after mocks are in place.
import RecipeAPI, { OFFLINE_SAVE_MESSAGES } from 'src/api/recipes'
import AuthAPI from 'src/api/auth'
import { parseIngredientString, type ParsedIngredient } from '@jclind/ingredient-parser'
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import type {
  IngredientsType,
  RecipeEditFormType,
  RecipeFormType,
  RecipeType,
} from 'types'

const makeFormData = (): RecipeFormType => ({
  title: 'Soft-fail Test Recipe',
  prepTime: 10,
  cookTime: 20,
  servings: 4,
  fridgeLife: 0,
  freezerLife: 0,
  description: 'Recipe for asserting nutrition failure does not abort creation',
  ingredients: [
    {
      id: 'i1',
      parsedIngredient: {
        ingredient: 'Flour',
        quantity: 2,
        unit: 'cups',
        unitPlural: 'cups',
        symbol: null,
        minQty: 2,
        maxQty: 2,
        originalIngredientString: '2 cups flour',
        comment: '',
      },
      ingredientData: null,
    },
  ],
  instructions: [{ id: 'in1', content: 'Mix well', index: 1 }],
  recipeImage: new File([''], 'photo.jpg', { type: 'image/jpeg' }),
  cuisine: '',
  mealTypes: ['Dinner'],
  // Author-selected diet tags now come from the form, independent of Edamam.
  nutritionLabels: ['VEGAN'],
})

describe('RecipeAPI.addRecipe — nutrition soft-fail (High #4)', () => {
  beforeEach(() => {
    httpPost.mockReset()
    nutritionPost.mockReset()
  })

  it('still POSTs the recipe and returns the server _id when getRecipeNutrition rejects', async () => {
    // Simulate Edamam being unreachable
    nutritionPost.mockRejectedValue(new Error('Edamam unreachable'))
    // Server accepts and returns an _id
    httpPost.mockResolvedValue({ data: { _id: 'srv-1' } })

    const result = await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')

    expect(result).toEqual({
      status: 'success',
      id: 'srv-1',
      pendingReview: false,
      nutritionProblem: 'failed',
    })
    // The recipe POST fires even though nutrition failed
    expect(httpPost).toHaveBeenCalledTimes(1)
    expect(httpPost.mock.calls[0][0]).toBe('api/addRecipe')

    // The submitted payload carries null numeric nutrition (soft-fail
    // degradation), but the author-selected diet labels are unaffected by the
    // Edamam outage — they come straight from the form.
    const submittedRecipe = httpPost.mock.calls[0][1]
    expect(submittedRecipe.nutritionData).toBeNull()
    expect(submittedRecipe.nutritionLabels).toEqual(['VEGAN'])
  })
})

// DV-27: the server stamps the author's handle from the signed-in account and
// ignores any the client sends, so create neither looks it up nor sends it.
describe('RecipeAPI.addRecipe — author handle comes from the server (DV-27)', () => {
  beforeEach(() => {
    httpPost.mockReset()
    nutritionPost.mockReset()
    vi.mocked(AuthAPI.getUsername).mockClear()
    vi.mocked(deleteObject).mockClear()
    vi.stubEnv('VITE_CYPRESS', 'false')
    nutritionPost.mockResolvedValue({ data: null })
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('does not fetch the username or send authorUsername', async () => {
    httpPost.mockResolvedValue({ data: { _id: 'srv-1' } })

    const result = await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')

    expect(result.status).toBe('success')
    expect(AuthAPI.getUsername).not.toHaveBeenCalled()
    expect(httpPost.mock.calls[0][1]).not.toHaveProperty('authorUsername')
  })

  it('returns username-required on the USERNAME_REQUIRED code, and removes the upload', async () => {
    httpPost.mockRejectedValue(
      Object.assign(new Error('rejected'), {
        isAxiosError: true,
        response: {
          status: 400,
          data: {
            error: 'You must set a username before publishing a recipe',
            code: 'USERNAME_REQUIRED',
          },
        },
      })
    )

    const result = await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')

    expect(result).toEqual({ status: 'username-required' })
    expect(deleteObject).toHaveBeenCalledTimes(1)
  })

  // A server from before the code: the message still reaches the user.
  it("shows the server's message when the account has no username, and removes the upload", async () => {
    httpPost.mockRejectedValue(
      Object.assign(new Error('rejected'), {
        isAxiosError: true,
        response: {
          status: 400,
          data: { error: 'You must set a username before publishing a recipe' },
        },
      })
    )

    const result = await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')

    expect(result).toEqual({
      status: 'error',
      message: 'You must set a username before publishing a recipe',
    })
    expect(deleteObject).toHaveBeenCalledTimes(1)
  })
})

// The first try was saved but its answer never came back, and the author
// published again. The server answers with the recipe it already has.
describe('RecipeAPI.addRecipe when an earlier try was saved', () => {
  beforeEach(() => {
    httpPost.mockReset()
    httpPut.mockReset()
    nutritionPost.mockReset()
    nutritionPost.mockResolvedValue({ data: null })
    vi.mocked(deleteObject).mockClear()
    vi.stubEnv('VITE_CYPRESS', 'false')
    httpPost.mockResolvedValue({
      data: { _id: 'srv-1', pendingReview: false, alreadySaved: true },
    })
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('saves this try over it, and reports what that save says', async () => {
    httpPut.mockResolvedValue({ data: { _id: 'srv-1', status: 'pending_review' } })

    const result = await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')

    const { submitId, ...content } = httpPost.mock.calls[0][1]
    expect(submitId).toBe('submit-1')
    expect(content.title).toBe('Soft-fail Test Recipe')
    expect(httpPut).toHaveBeenCalledExactlyOnceWith(
      'api/editRecipe?recipeId=srv-1',
      content
    )
    expect(result).toMatchObject({ status: 'success', id: 'srv-1', pendingReview: true })
  })

  it("keeps the saved nutrition facts when this try's lookup fails", async () => {
    nutritionPost.mockRejectedValue(new Error('Edamam unreachable'))
    httpPost.mockResolvedValue({
      data: { _id: 'srv-1', alreadySaved: true, nutritionData: { calories: 200 } },
    })
    httpPut.mockResolvedValue({ data: { _id: 'srv-1' } })

    const result = await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')

    expect(httpPut.mock.calls[0][1].nutritionData).toEqual({ calories: 200, outdated: true })
    expect(result).toMatchObject({
      status: 'success',
      nutritionProblem: 'failed',
      keptNutrition: true,
    })
  })

  it("keeps this try's photo when that save gets no answer, since it may be in use", async () => {
    httpPut.mockRejectedValue(Object.assign(new Error('Network Error'), { isAxiosError: true }))

    const result = await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')

    expect(result.status).toBe('error')
    expect(deleteObject).not.toHaveBeenCalled()
  })

  it("shows the reason and removes this try's photo when that save is refused", async () => {
    httpPut.mockRejectedValue(
      Object.assign(new Error('rejected'), {
        isAxiosError: true,
        response: { status: 422, data: { error: 'Moderation block' } },
      })
    )

    const result = await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')

    expect(result).toEqual({ status: 'error', message: 'Moderation block' })
    expect(deleteObject).toHaveBeenCalledTimes(1)
  })
})

// Neon on #507: with no username lookup first, the image upload is the first
// network call, and Firebase retries a failed upload for 10 minutes by default.
describe('RecipeAPI save while offline', () => {
  beforeEach(() => {
    httpPost.mockReset()
    httpPut.mockReset()
    nutritionPost.mockReset()
    vi.mocked(uploadBytes).mockClear()
    vi.mocked(ref).mockClear()
    vi.stubEnv('VITE_CYPRESS', 'false')
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('stops a create before the upload when the browser is offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)

    const result = await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')

    expect(result).toEqual({ status: 'error', message: OFFLINE_SAVE_MESSAGES.add, unreachable: true })
    expect(uploadBytes).not.toHaveBeenCalled()
    expect(nutritionPost).not.toHaveBeenCalled()
    expect(httpPost).not.toHaveBeenCalled()
  })

  it('stops an edit before anything runs when the browser is offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)

    const result = await RecipeAPI.editRecipe(
      'recipe-1',
      { ...makeFormData(), recipeImage: undefined },
      { _id: 'recipe-1', recipeImage: 'https://cdn/x.jpg', ingredients: [] } as unknown as RecipeType,
      () => {}
    )

    expect(result).toEqual({ status: 'error', message: OFFLINE_SAVE_MESSAGES.edit, unreachable: true })
    expect(httpPut).not.toHaveBeenCalled()
  })

  it('caps upload and download-link retries at 30 seconds', async () => {
    nutritionPost.mockResolvedValue({ data: null })
    httpPost.mockResolvedValue({ data: { _id: 'srv-1' } })

    await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')

    const storage = vi.mocked(ref).mock.calls[0][0] as {
      maxUploadRetryTime?: number
      maxOperationRetryTime?: number
    }
    expect(storage.maxUploadRetryTime).toBe(30_000)
    expect(storage.maxOperationRetryTime).toBe(30_000)
  })
})

describe('RecipeAPI.addRecipe — orphaned-image cleanup (X3)', () => {
  beforeEach(() => {
    httpPost.mockReset()
    nutritionPost.mockReset()
    vi.mocked(deleteObject).mockClear()
    // Exercise the real (mocked-SDK) upload + cleanup path, not the Cypress stub.
    vi.stubEnv('VITE_CYPRESS', 'false')
    nutritionPost.mockResolvedValue({ data: null })
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('deletes the just-uploaded image when the server rejects the recipe', async () => {
    httpPost.mockRejectedValue(
      Object.assign(new Error('rejected'), {
        isAxiosError: true,
        response: { status: 422, data: { error: 'Moderation block' } },
      })
    )

    const result = await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')

    // The failure is still surfaced to the caller...
    expect(result).toEqual({ status: 'error', message: 'Moderation block' })
    // ...and the orphaned Storage object is removed (keyed by its download URL).
    expect(deleteObject).toHaveBeenCalledTimes(1)
    expect(vi.mocked(ref).mock.calls.at(-1)?.[1]).toBe('https://fake.cdn/image.jpg')
  })

  it('does NOT delete the image when creation succeeds', async () => {
    httpPost.mockResolvedValue({ data: { _id: 'srv-ok' } })

    const result = await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')

    expect(result.status).toBe('success')
    expect(deleteObject).not.toHaveBeenCalled()
  })

  it('still returns the server error even if the cleanup delete fails', async () => {
    httpPost.mockRejectedValue(
      Object.assign(new Error('rejected'), {
        isAxiosError: true,
        response: { status: 403, data: {} },
      })
    )
    vi.mocked(deleteObject).mockRejectedValueOnce(new Error('storage down'))

    const result = await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')

    // A cleanup failure must not throw or mask the original create error.
    expect(result).toEqual({
      status: 'error',
      message: 'Failed to create recipe. Please try again.',
    })
    expect(deleteObject).toHaveBeenCalledTimes(1)
  })

  // The server can write the recipe and then fail, or its answer can get lost.
  it.each([
    ['no answer', undefined],
    ['a 500', { status: 500, data: {} }],
    ['a 502 from the edge', { status: 502, data: {} }],
  ])('keeps the image after %s, since the recipe may be saved', async (_name, response) => {
    httpPost.mockRejectedValue(
      Object.assign(new Error('failed'), { isAxiosError: true, response })
    )

    const result = await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')

    expect(result.status).toBe('error')
    // With no answer from the server, the form's message replaces the shared
    // connection notice. The edge's 502 means the same thing.
    expect('unreachable' in result).toBe(response?.status !== 500)
    expect(deleteObject).not.toHaveBeenCalled()
  })

  it('deletes the image when the request never went out', async () => {
    httpPost.mockRejectedValue(new Error('token refresh failed'))

    await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')

    expect(deleteObject).toHaveBeenCalledTimes(1)
  })

  // Firebase keeps retrying the delete when the connection drops. The author's
  // error can't wait for that.
  it("doesn't wait for a cleanup that hangs", async () => {
    httpPost.mockRejectedValue(
      Object.assign(new Error('rejected'), { isAxiosError: true, response: { status: 422, data: {} } })
    )
    vi.mocked(deleteObject).mockReturnValueOnce(new Promise(() => {}))

    const result = await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')

    expect(result.status).toBe('error')
    expect(deleteObject).toHaveBeenCalledTimes(1)
  })
})

// addRecipe and editRecipe don't wait for the cleanup, so a test that reads its
// result does.
const cleanupSettled = () => new Promise(resolve => setTimeout(resolve, 0))

// The image function writes three resized copies beside each upload; a save the
// server refuses removes them with the upload.
describe('RecipeAPI.addRecipe — resized copies of a refused upload', () => {
  const STORED =
    'https://firebasestorage.googleapis.com/v0/b/b1/o/recipeImages%2Fu1%2Fabc?alt=media&token=t'
  const copy = (size: string) =>
    `https://firebasestorage.googleapis.com/v0/b/b1/o/recipeImages%2Fu1%2Fabc_${size}?alt=media`
  const refused = () =>
    httpPost.mockRejectedValue(
      Object.assign(new Error('rejected'), {
        isAxiosError: true,
        response: { status: 422, data: { error: 'Moderation block' } },
      })
    )
  const deletedUrls = () =>
    vi.mocked(deleteObject).mock.calls.map(([r]) => (r as unknown as { path: string }).path)

  beforeEach(() => {
    httpPost.mockReset()
    nutritionPost.mockReset()
    nutritionPost.mockResolvedValue({ data: null })
    vi.mocked(deleteObject).mockClear()
    vi.mocked(getDownloadURL).mockResolvedValueOnce(STORED)
    vi.stubEnv('VITE_CYPRESS', 'false')
  })
  const cleanupErrors = (spy: { mock: { calls: unknown[][] } }) =>
    spy.mock.calls.filter(([msg]) => msg === 'Failed to clean up orphaned recipe image:')
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    vi.mocked(deleteObject).mockReset()
    vi.mocked(deleteObject).mockResolvedValue(undefined)
  })

  it('deletes the upload and its three copies', async () => {
    refused()
    await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')
    expect(deletedUrls()).toEqual([STORED, copy('400x400'), copy('800x800'), copy('1600x1600')])
  })

  it("stays quiet about a copy the image function hasn't written", async () => {
    refused()
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(deleteObject)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValue(Object.assign(new Error('gone'), { code: 'storage/object-not-found' }))
    const result = await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')
    expect(result).toEqual({ status: 'error', message: 'Moderation block' })
    expect(deletedUrls()).toHaveLength(4)
    await cleanupSettled()
    expect(cleanupErrors(quiet)).toEqual([])
  })

  it('logs a copy that fails for any other reason', async () => {
    refused()
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(deleteObject)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(Object.assign(new Error('no'), { code: 'storage/unauthorized' }))
    await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')
    await cleanupSettled()
    expect(cleanupErrors(logged)).toHaveLength(1)
  })

  it('logs an upload that was already gone', async () => {
    refused()
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(deleteObject).mockRejectedValueOnce(
      Object.assign(new Error('gone'), { code: 'storage/object-not-found' })
    )
    await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')
    await cleanupSettled()
    expect(cleanupErrors(logged)).toHaveLength(1)
  })

  // Neon: a synchronous throw from ref() used to escape addRecipe's catch,
  // hiding the server's error and leaving the form busy.
  it("still returns the server's error when ref() throws", async () => {
    refused()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(ref).mockImplementation((_s: unknown, url?: string) => {
      if (typeof url === 'string' && url.includes('_400x400')) throw new Error('storage/invalid-url')
      return { path: url } as never
    })
    try {
      const result = await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')
      expect(result).toEqual({ status: 'error', message: 'Moderation block' })
      await cleanupSettled()
    } finally {
      vi.mocked(ref).mockImplementation(((_s: unknown, path: string) => ({ path })) as never)
    }
  })

  it('still deletes the copies when the upload delete fails, and logs it', async () => {
    refused()
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(deleteObject).mockRejectedValueOnce(new Error('storage down'))
    const result = await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')
    expect(result).toEqual({ status: 'error', message: 'Moderation block' })
    expect(deletedUrls()).toHaveLength(4)
    await cleanupSettled()
    expect(cleanupErrors(logged)).toHaveLength(1)
  })
})

// DV-20: the recipe still saves without nutrition, but the result says why, so
// the form can tell the author instead of publishing silently without it.
describe('RecipeAPI.addRecipe — why nutrition is missing (DV-20)', () => {
  beforeEach(() => {
    httpPost.mockReset()
    nutritionPost.mockReset()
    httpPost.mockResolvedValue({ data: { _id: 'srv-1' } })
  })

  it('reports the daily nutrition limit', async () => {
    nutritionPost.mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 429,
        data: { error: 'Daily limit reached.', code: 'DAILY_QUOTA_EXCEEDED' },
      },
    })
    const result = await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')
    expect(result).toMatchObject({ status: 'success', nutritionProblem: 'daily-limit' })
    expect(httpPost.mock.calls[0][1].nutritionData).toBeNull()
  })

  it.each([
    ['the per-minute limit', 429, 'RATE_LIMITED'],
    ['an Edamam failure', 502, 'UPSTREAM_FAILED'],
  ])('reports %s as failed, not the daily limit', async (_case, status, code) => {
    nutritionPost.mockRejectedValue({ isAxiosError: true, response: { status, data: { code } } })
    const result = await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')
    expect(result).toMatchObject({ status: 'success', nutritionProblem: 'failed' })
  })

  it("reports nothing when Edamam answers that it can't compute nutrition", async () => {
    nutritionPost.mockResolvedValue({ data: null })
    const result = await RecipeAPI.addRecipe(makeFormData(), () => {}, 'submit-1')
    expect(result).toEqual({ status: 'success', id: 'srv-1', pendingReview: false })
  })

  it('skips the lookup, and reports nothing, when no ingredient has a quantity', async () => {
    const form = makeFormData()
    form.ingredients = [
      {
        ...form.ingredients[0],
        parsedIngredient: {
          ...(form.ingredients[0] as { parsedIngredient: ParsedIngredient }).parsedIngredient,
          quantity: null,
          unit: null,
          originalIngredientString: 'Salt to taste',
        },
      },
    ]
    const result = await RecipeAPI.addRecipe(form, () => {}, 'submit-1')
    expect(nutritionPost).not.toHaveBeenCalled()
    expect(result).toEqual({ status: 'success', id: 'srv-1', pendingReview: false })
  })
})

describe('RecipeAPI.editRecipe', () => {
  const sharedIngredient = () => ({
    id: 'i1',
    parsedIngredient: {
      ingredient: 'Flour',
      quantity: 2,
      unit: 'cups',
      unitPlural: 'cups',
      symbol: null,
      minQty: 2,
      maxQty: 2,
      originalIngredientString: '2 cups flour',
      comment: '',
    },
    ingredientData: null,
  })

  const makeOriginal = (): RecipeType => ({
    _id: 'recipe-1',
    title: 'Original Title',
    prepTime: 10,
    cookTime: 20,
    servings: 4,
    fridgeLife: 0,
    freezerLife: 0,
    description: 'Original description',
    ingredients: [sharedIngredient()],
    instructions: [{ id: 'in1', content: 'Mix well', index: 1 }],
    recipeImage: 'https://cdn/original.jpg',
    nutritionData: { uri: 'orig' } as unknown as RecipeType['nutritionData'],
    totalTime: 30,
    authorUsername: 'testuser',
    rating: { rateCount: 5, rateValue: 4 },
    createdAt: '1000',
    editedAt: null,
    servingPrice: 100,
    cuisine: '',
    mealTypes: ['Dinner'],
    nutritionLabels: ['Vegan'],
    views: 10,
    numTimesSaved: 2,
    numTimesMade: 1,
  })

  const makeEditData = (
    overrides: Partial<RecipeEditFormType> = {}
  ): RecipeEditFormType => ({
    title: 'Edited Title',
    prepTime: 10,
    cookTime: 20,
    servings: 4,
    fridgeLife: 0,
    freezerLife: 0,
    description: 'Edited description',
    ingredients: [sharedIngredient()],
    instructions: [{ id: 'in1', content: 'Mix well', index: 1 }],
    recipeImage: undefined,
    cuisine: '',
    mealTypes: ['Dinner'],
    // Mirrors the edit form, which pre-fills from the recipe's existing labels.
    nutritionLabels: ['Vegan'],
    ...overrides,
  })

  beforeEach(() => {
    httpPut.mockReset()
    nutritionPost.mockReset()
  })
  // Restore env after every test so a stubbed VITE_CYPRESS (set by the X3 cases
  // below) can't leak into later tests if an assertion throws mid-test.
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('reuses the existing image and stored nutrition when ingredients are unchanged', async () => {
    httpPut.mockResolvedValue({ data: {} })
    await RecipeAPI.editRecipe('recipe-1', makeEditData(), makeOriginal(), () => {})

    // No new file picked + unchanged ingredients => no Edamam call.
    expect(nutritionPost).not.toHaveBeenCalled()
    const payload = httpPut.mock.calls[0][1]
    expect(payload.recipeImage).toBe('https://cdn/original.jpg')
    expect(payload.nutritionData).toEqual({ uri: 'orig' })
    expect(payload.nutritionLabels).toEqual(['Vegan'])
  })

  it('looks nutrition up again for a recipe that has none, even with the same ingredients', async () => {
    nutritionPost.mockResolvedValue({ data: { uri: 'fresh' } })
    httpPut.mockResolvedValue({ data: {} })
    const original = { ...makeOriginal(), nutritionData: null }
    const result = await RecipeAPI.editRecipe('recipe-1', makeEditData(), original, () => {})
    expect(nutritionPost).toHaveBeenCalledTimes(1)
    expect(httpPut.mock.calls[0][1].nutritionData).toEqual({ uri: 'fresh' })
    expect(result).not.toHaveProperty('nutritionProblem')
  })

  it('keeps the old nutrition and reports the daily limit when an ingredient edit hits it', async () => {
    nutritionPost.mockRejectedValue({
      isAxiosError: true,
      response: { status: 429, data: { code: 'DAILY_QUOTA_EXCEEDED' } },
    })
    httpPut.mockResolvedValue({ data: { _id: 'recipe-1' } })
    const changed = makeEditData({
      ingredients: [
        {
          ...sharedIngredient(),
          parsedIngredient: {
            ...sharedIngredient().parsedIngredient,
            ingredient: 'Sugar',
            originalIngredientString: '2 cups sugar',
          },
        },
      ],
    })
    const result = await RecipeAPI.editRecipe('recipe-1', changed, makeOriginal(), () => {})
    expect(httpPut.mock.calls[0][1].nutritionData).toEqual({ uri: 'orig', outdated: true })
    expect(result).toMatchObject({ status: 'success', nutritionProblem: 'daily-limit' })
  })

  it('looks nutrition up again for outdated facts, even with the same ingredients', async () => {
    nutritionPost.mockResolvedValue({ data: { uri: 'fresh' } })
    httpPut.mockResolvedValue({ data: {} })
    const original = {
      ...makeOriginal(),
      nutritionData: { uri: 'orig', outdated: true } as unknown as RecipeType['nutritionData'],
    }
    await RecipeAPI.editRecipe('recipe-1', makeEditData(), original, () => {})
    expect(nutritionPost).toHaveBeenCalledTimes(1)
    expect(httpPut.mock.calls[0][1].nutritionData).toEqual({ uri: 'fresh' })
  })

  it('keeps the outdated mark when the retry fails again', async () => {
    nutritionPost.mockRejectedValue({
      isAxiosError: true,
      response: { status: 429, data: { code: 'DAILY_QUOTA_EXCEEDED' } },
    })
    httpPut.mockResolvedValue({ data: {} })
    const original = {
      ...makeOriginal(),
      nutritionData: { uri: 'orig', outdated: true } as unknown as RecipeType['nutritionData'],
    }
    const result = await RecipeAPI.editRecipe('recipe-1', makeEditData(), original, () => {})
    expect(httpPut.mock.calls[0][1].nutritionData).toEqual({ uri: 'orig', outdated: true })
    expect(result).toMatchObject({ nutritionProblem: 'daily-limit' })
  })

  it('saves no facts when the edit leaves no measured ingredient', async () => {
    // The old facts describe ingredients that are gone, and there's nothing to
    // look up for the new ones.
    httpPut.mockResolvedValue({ data: {} })
    const changed = makeEditData({
      ingredients: [
        {
          ...sharedIngredient(),
          parsedIngredient: {
            ...sharedIngredient().parsedIngredient,
            ingredient: 'Salt',
            quantity: null,
            unit: null,
            originalIngredientString: 'Salt to taste',
          },
        },
      ],
    })
    const result = await RecipeAPI.editRecipe('recipe-1', changed, makeOriginal(), () => {})
    expect(nutritionPost).not.toHaveBeenCalled()
    expect(httpPut.mock.calls[0][1].nutritionData).toBeNull()
    expect(result).not.toHaveProperty('nutritionProblem')
  })

  it("clears the outdated mark when the retry gets Edamam's can't-compute answer", async () => {
    // Otherwise the mark stays and every later edit makes another paid lookup.
    nutritionPost.mockResolvedValue({ data: null })
    httpPut.mockResolvedValue({ data: {} })
    const original = {
      ...makeOriginal(),
      nutritionData: { uri: 'orig', outdated: true } as unknown as RecipeType['nutritionData'],
    }
    const result = await RecipeAPI.editRecipe('recipe-1', makeEditData(), original, () => {})
    expect(httpPut.mock.calls[0][1].nutritionData).toEqual({ uri: 'orig' })
    expect(result).not.toHaveProperty('nutritionProblem')
  })

  it("doesn't mark kept facts outdated when Edamam answers it can't compute the new ones", async () => {
    nutritionPost.mockResolvedValue({ data: null })
    httpPut.mockResolvedValue({ data: {} })
    const changed = makeEditData({
      ingredients: [
        {
          ...sharedIngredient(),
          parsedIngredient: {
            ...sharedIngredient().parsedIngredient,
            ingredient: 'Sugar',
            originalIngredientString: '2 cups sugar',
          },
        },
      ],
    })
    await RecipeAPI.editRecipe('recipe-1', changed, makeOriginal(), () => {})
    expect(httpPut.mock.calls[0][1].nutritionData).toEqual({ uri: 'orig' })
  })

  it('recomputes nutrition when the ingredients change', async () => {
    nutritionPost.mockResolvedValue({
      data: { uri: 'new', dietLabels: [], healthLabels: [] },
    })
    httpPut.mockResolvedValue({ data: {} })

    const changed = makeEditData({
      ingredients: [
        {
          ...sharedIngredient(),
          parsedIngredient: {
            ...sharedIngredient().parsedIngredient,
            ingredient: 'Sugar',
            quantity: 1,
            unit: 'cup',
            originalIngredientString: '1 cup sugar',
          },
        },
      ],
    })

    await RecipeAPI.editRecipe('recipe-1', changed, makeOriginal(), () => {})

    expect(nutritionPost).toHaveBeenCalledTimes(1)
    // The lookup is fed the exact 'quantity unit name' strings for the NEW set.
    expect(nutritionPost).toHaveBeenCalledWith('api/nutrition/details', {
      title: 'recipe 1',
      ingr: ['1 cup Sugar'],
    })
    const payload = httpPut.mock.calls[0][1]
    expect(payload.nutritionData).toEqual({
      uri: 'new',
      dietLabels: [],
      healthLabels: [],
    })
  })

  it('keeps the existing nutrition when an ingredient edit hits a failed Edamam lookup', async () => {
    // Edamam unreachable => getRecipeNutrition soft-fails to null.
    nutritionPost.mockRejectedValue(new Error('Edamam down'))
    httpPut.mockResolvedValue({ data: {} })

    const changed = makeEditData({
      ingredients: [
        {
          ...sharedIngredient(),
          parsedIngredient: {
            ...sharedIngredient().parsedIngredient,
            ingredient: 'Sugar',
            quantity: 1,
            unit: 'cup',
            originalIngredientString: '1 cup sugar',
          },
        },
      ],
    })

    await RecipeAPI.editRecipe('recipe-1', changed, makeOriginal(), () => {})

    expect(nutritionPost).toHaveBeenCalledTimes(1)
    expect(nutritionPost).toHaveBeenCalledWith('api/nutrition/details', {
      title: 'recipe 1',
      ingr: ['1 cup Sugar'],
    })
    const payload = httpPut.mock.calls[0][1]
    // The soft-fail must NOT erase the recipe's stored numeric nutrition; diet
    // labels are form-driven and pass through regardless. The kept facts are
    // marked outdated, since they're for the old ingredients.
    expect(payload.nutritionData).toEqual({ uri: 'orig', outdated: true })
    expect(payload.nutritionLabels).toEqual(['Vegan'])
  })

  it('returns auth-error on a 401', async () => {
    httpPut.mockRejectedValue(
      Object.assign(new Error('unauthorized'), {
        isAxiosError: true,
        response: { status: 401, data: {} },
      })
    )
    const result = await RecipeAPI.editRecipe(
      'recipe-1',
      makeEditData(),
      makeOriginal(),
      () => {}
    )
    expect(result).toEqual({ status: 'auth-error' })
  })

  it('deletes a newly uploaded image when the server refuses the edit (X3)', async () => {
    vi.mocked(deleteObject).mockClear()
    vi.stubEnv('VITE_CYPRESS', 'false')
    httpPut.mockRejectedValue(
      Object.assign(new Error('rejected'), {
        isAxiosError: true,
        response: { status: 409, data: {} },
      })
    )
    const withImage = makeEditData({
      recipeImage: new File([''], 'new.jpg', { type: 'image/jpeg' }),
    })

    await RecipeAPI.editRecipe('recipe-1', withImage, makeOriginal(), () => {})

    // The just-uploaded object (its download URL) is the one removed.
    expect(deleteObject).toHaveBeenCalledTimes(1)
    expect(vi.mocked(ref).mock.calls.at(-1)?.[1]).toBe('https://fake.cdn/image.jpg')
  })

  it("keeps a new image when the edit's answer is lost, since it may be saved", async () => {
    vi.mocked(deleteObject).mockClear()
    vi.stubEnv('VITE_CYPRESS', 'false')
    httpPut.mockRejectedValue(Object.assign(new Error('Network Error'), { isAxiosError: true }))
    const withImage = makeEditData({
      recipeImage: new File([''], 'new.jpg', { type: 'image/jpeg' }),
    })

    await RecipeAPI.editRecipe('recipe-1', withImage, makeOriginal(), () => {})

    expect(deleteObject).not.toHaveBeenCalled()
  })

  it("doesn't wait for a cleanup that hangs", async () => {
    vi.mocked(deleteObject).mockClear()
    vi.stubEnv('VITE_CYPRESS', 'false')
    httpPut.mockRejectedValue(
      Object.assign(new Error('rejected'), { isAxiosError: true, response: { status: 422, data: {} } })
    )
    vi.mocked(deleteObject).mockReturnValueOnce(new Promise(() => {}))
    const withImage = makeEditData({
      recipeImage: new File([''], 'new.jpg', { type: 'image/jpeg' }),
    })

    const result = await RecipeAPI.editRecipe('recipe-1', withImage, makeOriginal(), () => {})

    expect(result.status).toBe('error')
    expect(deleteObject).toHaveBeenCalledTimes(1)
  })

  it('does NOT delete the existing image when the edit reuses it and fails (X3)', async () => {
    vi.mocked(deleteObject).mockClear()
    vi.stubEnv('VITE_CYPRESS', 'false')
    httpPut.mockRejectedValue(
      Object.assign(new Error('rejected'), {
        isAxiosError: true,
        response: { status: 409, data: {} },
      })
    )

    // makeEditData() defaults recipeImage to undefined → the original stored image
    // is reused, so a failed edit must NOT delete the still-live original.
    await RecipeAPI.editRecipe('recipe-1', makeEditData(), makeOriginal(), () => {})

    expect(deleteObject).not.toHaveBeenCalled()
  })
})

describe('RecipeAPI.getIngredientData — RATE_LIMITED soft-fail (B3)', () => {
  beforeEach(() => {
    httpPost.mockReset()
  })

  it('returns an honest RATE_LIMITED error carrying retryAt from the Retry-After header', async () => {
    httpPost.mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 429,
        data: { error: 'Too many ingredient lookups — wait a minute and try again.', code: 'RATE_LIMITED' },
        headers: { 'retry-after': '45' },
      },
    })

    const before = Date.now()
    const result = await RecipeAPI.getIngredientData('2 cups flour')
    const after = Date.now()

    expect('error' in result).toBe(true)
    if ('error' in result && result.error) {
      expect(result.error.code).toBe('RATE_LIMITED')
      expect(result.error.message).toMatch(/45s/)
      expect(result.error.retryAt).toBeGreaterThanOrEqual(before + 45_000)
      expect(result.error.retryAt).toBeLessThanOrEqual(after + 45_000)
    }
    expect(result.ingredientData).toBeNull()
  })

  it('falls back to a 60s wait when Retry-After is missing', async () => {
    httpPost.mockRejectedValue({
      isAxiosError: true,
      response: { status: 429, data: { code: 'RATE_LIMITED' }, headers: {} },
    })

    const before = Date.now()
    const result = await RecipeAPI.getIngredientData('2 cups flour')

    if ('error' in result && result.error) {
      expect(result.error.code).toBe('RATE_LIMITED')
      expect(result.error.retryAt).toBeGreaterThanOrEqual(before + 60_000)
    } else {
      throw new Error('expected an error variant')
    }
  })

  it('tells the daily limit apart from the per-minute one', async () => {
    httpPost.mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 429,
        data: { error: 'Daily limit reached.', code: 'DAILY_QUOTA_EXCEEDED' },
        headers: { 'retry-after': '45' },
      },
    })

    const result = await RecipeAPI.getIngredientData('2 cups flour')

    expect(result).toMatchObject({
      error: { code: 'DAILY_QUOTA_EXCEEDED', message: expect.stringMatching(/tomorrow/) },
      ingredientData: null,
    })
    expect(result).not.toHaveProperty('error.retryAt')
  })

  it('does not mistake a plain 500 for a rate limit (no code = generic error, no retryAt)', async () => {
    httpPost.mockRejectedValue({
      isAxiosError: true,
      response: { status: 500, data: { error: 'proxy exploded' }, headers: {} },
    })

    const result = await RecipeAPI.getIngredientData('2 cups flour')

    if ('error' in result && result.error) {
      expect(result.error.code).toBeUndefined()
      expect(result.error.retryAt).toBeUndefined()
    } else {
      throw new Error('expected an error variant')
    }
  })
})

describe('RecipeAPI.getReviews — legacy rating normalization (coerceRating)', () => {
  beforeEach(() => {
    httpGet.mockReset()
  })

  it("coerces '4.5'→4.5 and ''/'abc'→null at the API boundary", async () => {
    httpGet.mockResolvedValue({
      data: {
        totalCount: 3,
        reviews: [
          { reviewText: 'stringified float', rating: '4.5' },
          { reviewText: 'rating-less legacy doc', rating: '' },
          { reviewText: 'corrupt value', rating: 'abc' },
        ],
      },
    })

    const result = await RecipeAPI.getReviews('recipe-1', 'new', 0)

    expect(result.reviews.map(r => r.rating)).toEqual([4.5, null, null])
  })
})

describe('RecipeAPI.getRecipeNutrition — ingr payload rules', () => {
  const parsed = (overrides: Partial<ParsedIngredient> = {}): ParsedIngredient => ({
    ingredient: 'Flour',
    quantity: 2,
    unit: 'cups',
    unitPlural: 'cups',
    symbol: null,
    minQty: 2,
    maxQty: 2,
    originalIngredientString: '2 cups flour',
    comment: '',
    ...overrides,
  })

  beforeEach(() => {
    nutritionPost.mockReset()
    nutritionPost.mockResolvedValue({ data: null })
  })

  it('sends "quantity unit name" rows, dropping labels and quantity-less rows', async () => {
    const ingredients: IngredientsType[] = [
      { id: 'i1', parsedIngredient: parsed(), ingredientData: null },
      // Section label — no parsedIngredient, must not reach Edamam.
      { id: 'lbl', label: 'For the sauce' },
      // No quantity — unparseable by the lookup, dropped.
      {
        id: 'i2',
        parsedIngredient: parsed({
          ingredient: 'Salt',
          quantity: null,
          unit: null,
          originalIngredientString: 'Salt to taste',
        }),
        ingredientData: null,
      },
      // No unit — padded with '' (double space preserved by the template).
      {
        id: 'i3',
        parsedIngredient: parsed({
          ingredient: 'Eggs',
          quantity: 3,
          unit: null,
          originalIngredientString: '3 eggs',
        }),
        ingredientData: null,
      },
    ]

    await RecipeAPI.getRecipeNutrition(ingredients)

    expect(nutritionPost).toHaveBeenCalledWith('api/nutrition/details', {
      title: 'recipe 1',
      ingr: ['2 cups Flour', '3  Eggs'],
    })
  })

  it('sends the weight on the label for a can, but not for a row saved as ounces', async () => {
    httpPost.mockReset()
    nutritionPost.mockReset()
    nutritionPost.mockResolvedValue({ data: {} })
    const row = (line: string) => ({
      id: line,
      parsedIngredient: parseIngredientString(line),
      ingredientData: null,
    })
    const savedBefore25 = row('15 oz can beans')
    Object.assign(savedBefore25.parsedIngredient, {
      quantity: 15,
      unit: 'ounce',
      ingredient: 'can beans',
    })

    await RecipeAPI.getRecipeNutrition([
      row('2 14.5-oz cans tomatoes'),
      row('15 oz can beans'),
      row('1 can corn'),
      savedBefore25,
      row('1 5- to 6-pound chicken (see note)'),
      row('1 pound beef, 4-ounce'),
      row('8 2-ounce pieces veal'),
    ])

    expect(nutritionPost.mock.calls[0][1].ingr).toEqual([
      '29 ounce tomatoes',
      '15 ounce beans',
      '1 can corn',
      '15 ounce can beans',
      '1 5- to 6-pound  chicken',
      '1 pound beef',
      '8 2-ounce piece veal',
    ])
  })
})

describe('RecipeAPI.uploadRecipeImage — uid-keyed Storage path (I2)', () => {
  beforeEach(() => {
    // Order-independence: earlier suites now also exercise the mocked upload path,
    // so clear the shared SDK mocks before each assertion on call counts here.
    vi.mocked(ref).mockClear()
    vi.mocked(uploadBytes).mockClear()
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.mocked(ref).mockClear()
    vi.mocked(uploadBytes).mockClear()
    vi.mocked(AuthAPI.getUID).mockReturnValue('test-uid')
  })

  it('keys the upload at recipeImages/{uid}/{uuid}, never the raw filename', async () => {
    // The suite runs with VITE_CYPRESS='true' (the fake-URL short-circuit); stub it
    // off so the real, mocked-SDK upload path runs and we can inspect the ref path.
    vi.stubEnv('VITE_CYPRESS', 'false')
    const file = new File([''], 'photo.jpg', { type: 'image/jpeg' })

    const url = await RecipeAPI.uploadRecipeImage(file, () => {})

    // getDownloadURL mock => the stored original URL is returned unchanged.
    expect(url).toBe('https://fake.cdn/image.jpg')
    // ref(storage, path): the object path is scoped to the owner uid + a uuid, so
    // two users' "photo.jpg" can't collide and storage.rules can scope by uid.
    const objectPath = vi.mocked(ref).mock.calls[0][1]
    expect(objectPath).toMatch(
      /^recipeImages\/test-uid\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
    )
    expect(objectPath).not.toContain('photo.jpg')
    // toHaveBeenCalledTimes(1) over toHaveBeenCalledOnce: semantically identical,
    // but the latter doesn't resolve on `expect(fn)`'s type under tsc 6.0.3.
    expect(uploadBytes).toHaveBeenCalledTimes(1)
  })

  it('fails closed (throws, no upload) when there is no authenticated uid', async () => {
    vi.stubEnv('VITE_CYPRESS', 'false')
    vi.mocked(AuthAPI.getUID).mockReturnValueOnce(null)
    const file = new File([''], 'photo.jpg', { type: 'image/jpeg' })

    await expect(RecipeAPI.uploadRecipeImage(file, () => {})).rejects.toThrow(
      /signed in/i
    )
    // Never reaches the SDK — no unscoped/uid-less object is written.
    expect(ref).not.toHaveBeenCalled()
  })
})
