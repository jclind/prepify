import axios, { type AxiosResponse } from 'axios'
import { calculateServingPrice } from 'src/util/calculateServingPrice'
import {
  RECIPE_IMAGE_VARIANT_WIDTHS,
  recipeImageVariantUrl,
} from 'src/util/recipeImageVariants'
import {
  AccountTabCounts,
  IngredientsType,
  LabelType,
  NewReviewType,
  NutritionDataType,
  CreatedRecipeCardType,
  OptionalReviewType,
  OwnReviewStatus,
  RecipeCardType,
  RecipeDBResponseType,
  RecipeEditFormType,
  RecipeFormType,
  RecipeSearchResponseType,
  RecipeType,
  ReviewType,
  SavedRecipeCardType,
} from 'types'
import AuthAPI from 'src/api/auth'
import { fetchIngredientEnrichment } from 'src/api/ingredientParserApi'
import { http, isUnreachableError } from 'src/api/http-common'
import {
  FACETS_PATH,
  recipePath,
  recipesPath,
  takeEarly,
  trendingPath,
  type GetAllRecipesParams,
} from 'src/api/recipeReads'
import { loadIngredientParser, loadStorage } from 'src/util/saveCode'
import { v4 as uuidv4 } from 'uuid'

const STORAGE_RETRY_LIMIT_MS = 30_000

export const OFFLINE_SAVE_MESSAGES = {
  add: "You appear to be offline, so the recipe wasn't published. Reconnect and try again.",
  edit: "You appear to be offline, so your changes weren't saved. Reconnect and try again.",
} as const

// The answer can get lost after the save, so these don't say it failed. Trying
// again is safe: a repeated create finds the recipe the first one saved.
const UNREACHABLE_SAVE_MESSAGES = {
  add: "The connection dropped, so your recipe might not be published. Check your connection and try again. It won't post twice.",
  edit: 'The connection dropped, so your changes might not be saved. Check your connection and try again.',
} as const

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false

// Whether a failed save means the recipe can't be in the database: the server
// refused it, or the request never went out. A 5xx or a lost answer can come
// after the write.
const wasNotSaved = (error: unknown) =>
  !axios.isAxiosError(error) || (!!error.response && error.response.status < 500)

// The live site's calls go through its own domain, and api-proxy.ts answers 502
// when it loses the server, which can also be after the write.
const gotNoAnswer = (error: unknown) =>
  isUnreachableError(error) ||
  (axios.isAxiosError(error) && [502, 504].includes(error.response?.status ?? 0))

export const ADD_RECIPE_AUTH_ERROR = 'AUTH_ERROR'

// Matches the code server/middleware/writeLimiter.js's makeUserLimiter carries
// on a 429 body ({ error, code: 'RATE_LIMITED' }) — the ingredient-parse
// limiter (server/routes/ingredients.js) is built from that same factory.
export const INGREDIENT_RATE_LIMIT_CODE = 'RATE_LIMITED'
// The other 429: server/util/paidQuota.js, when lookups are used up for the day.
// A minute's wait doesn't help with that one.
export const INGREDIENT_DAILY_LIMIT_CODE = 'DAILY_QUOTA_EXCEEDED'

// POST /api/addRecipe from an account with no username.
export const USERNAME_REQUIRED_CODE = 'USERNAME_REQUIRED'
// Fallback wait when the server didn't send a usable Retry-After header
// (shouldn't happen — express-rate-limit sets it whenever standardHeaders is
// on — but a stale proxy/CDN could strip it).
const DEFAULT_RATE_LIMIT_RETRY_SEC = 60

// Legacy ratings docs (pre-D1) store `rating` as a stringified number; new
// writes are floats and review-only docs are null. Normalize at the API
// boundary so the typed contract (`rating: number | null`) holds regardless
// of doc age.
const coerceRating = (r: unknown): number | null => {
  if (r == null || r === '') return null
  const n = Number(r)
  return Number.isNaN(n) ? null : n
}

// Why a save went through without fresh nutrition facts (DV-20). 'daily-limit'
// is the nutrition proxy's DAILY_QUOTA_EXCEEDED 429, and 'failed' is anything
// else that kept the lookup from answering. There's no value for Edamam
// answering that it can't compute nutrition for these ingredients: the server
// sends that as a 200 with null, and trying again won't change it.
export type NutritionProblem = 'daily-limit' | 'failed'
type NutritionLookup = {
  nutritionData: NutritionDataType | null
  problem?: NutritionProblem
}

type EditRecipeResult =
  | { status: 'success'; recipe: RecipeType; nutritionProblem?: NutritionProblem }
  | { status: 'auth-error' }
  // `unreachable`: no answer from the server, or offline and never sent.
  | { status: 'error'; message: string; unreachable?: true }

// addRecipe mirrors EditRecipeResult so the create path can surface the same
// things an edit can: a server moderation block (status: 'error', message) and a
// medium-confidence hold (status: 'success', pendingReview: true) where the recipe
// saved but is withheld from public reads until an admin clears it.
export type AddRecipeResult =
  | {
      status: 'success'
      id: string
      pendingReview: boolean
      nutritionProblem?: NutritionProblem
      // The lookup failed, but an earlier try's facts are on the recipe.
      keptNutrition?: true
    }
  | { status: 'auth-error' }
  | { status: 'username-required' }
  | { status: 'error'; message: string; unreachable?: true }

/** Distinct filter values that actually exist in the catalog. */
type RecipeFacets = {
  cuisines: string[]
  diets: string[]
  mealTypes: string[]
}

// A size that opens an ingredient's note, like "5-pound" or "10- to 12-inch".
const NOTED_SIZE_RE =
  /^\d[\d\s./]*(?:-? ?(?:to|or) [\d\s./]+|-[\d\s./]+)?-(?:oz|ounces?|lbs?|pounds?|g|grams?|kg|inch(?:es)?|cm)\b/i

const readPublic = async <T>(path: string): Promise<T> =>
  (await takeEarly<T>(path)) ?? (await http.get<T>(path, { publicRead: true })).data

class RecipeAPIClass {
  async getAllRecipes(params?: GetAllRecipesParams): Promise<RecipeDBResponseType> {
    return readPublic(recipesPath(params))
  }
  async searchAutoCompleteRecipes(
    title = ''
  ): Promise<RecipeSearchResponseType[]> {
    // Encode the term so special characters (&, %, #, +, …) survive the
    // round-trip — mirrors getAllRecipes' URLSearchParams encoding above.
    const result = await http.get(
      `api/searchAutoCompleteRecipes?title=${encodeURIComponent(title)}`,
      { publicRead: true }
    )
    return result.data
  }
  async getTrendingRecipes(limit = 4): Promise<RecipeCardType[]> {
    return readPublic(trendingPath(limit))
  }
  // Personalized home row. Requires auth (token attached by the http
  // interceptor); returns [] when the user has too little signal to personalize.
  async getForYouRecipes(limit = 8): Promise<RecipeCardType[]> {
    const result = await http.get(`api/getForYouRecipes?limit=${limit}`)
    return result.data
  }
  // One random recipe for the "What should I cook?" button. Taste-aware when
  // signed in (token attached by the interceptor); a uniform random pick
  // otherwise. `excludeId` re-rolls without repeating the current pick. Resolves
  // null when the catalog is empty (404) so the caller can show a soft message.
  async getRandomRecipe(excludeId?: string): Promise<RecipeCardType | null> {
    const params = excludeId ? `?exclude=${encodeURIComponent(excludeId)}` : ''
    try {
      const result = await http.get(`api/recipes/random${params}`)
      return result.data
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 404) return null
      throw err
    }
  }
  async getRecipe(id: string): Promise<RecipeType> {
    const path = recipePath(id)
    return (await takeEarly<RecipeType>(path)) ?? (await http.get(path)).data
  }
  // The same answer, without counting a view (src/util/recipePrefetch.ts).
  async prefetchRecipe(id: string): Promise<RecipeType> {
    return (await http.get(`${recipePath(id)}&prefetch=1`)).data
  }
  async deleteRecipe(recipeId: string): Promise<unknown> {
    const result = await http.delete(`api/deleteRecipe?recipeId=${recipeId}`)
    return result.data
  }

  async saveRecipe(recipeId = ''): Promise<AxiosResponse> {
    return await http.post(`api/recipes/${recipeId}/save`)
  }
  async getSavedRecipe(
    recipeId = ''
  ): Promise<{
    recipeId: string
    dateSaved: string
    collectionIds?: string[]
  } | null> {
    const result = await http.get(`api/getSavedRecipe?recipeId=${recipeId}`)
    return result.data
  }
  // The current user's saved recipe ids — one request the whole grid can share.
  async getSavedRecipeIds(): Promise<string[]> {
    const result = await http.get('api/getSavedRecipeIds')
    return result.data
  }
  async getRecipeFacets(): Promise<RecipeFacets> {
    return readPublic(FACETS_PATH)
  }
  async unsaveRecipe(recipeId = ''): Promise<AxiosResponse> {
    return await http.delete(`api/recipes/${recipeId}/save`)
  }
  async madeRecipe(recipeId: string): Promise<unknown> {
    if (!AuthAPI.getUID()) return

    const result = await http.post(`api/madeRecipe?recipeId=${recipeId}`)
    return result.data
  }
  async checkMadeRecipe(
    recipeId: string
  ): Promise<{ made: boolean } | undefined> {
    if (!AuthAPI.getUID()) return

    const result = await http.get(`api/checkMadeRecipe?recipeId=${recipeId}`)
    return result.data
  }

  private storageSdk?: Awaited<ReturnType<typeof loadStorage>>

  uploadRecipeImage = async (
    imageFile: File,
    setProgress: (val: number) => void
  ): Promise<string> => {
    if (imageFile) {
      // Cypress bridge: skip the real Firebase Storage SDK during E2E runs so
      // tests don't need to intercept multipart/preflight upload protocol.
      // VITE_CYPRESS is inlined at build time, so production bundles tree-shake
      // this branch entirely (the condition becomes `'false' === 'true'`).
      if (import.meta.env.VITE_CYPRESS === 'true') {
        setProgress(40)
        setProgress(50)
        setProgress(70)
        return 'https://cypress.test/fake-recipe-image.jpg'
      }
      // Key the object by owner uid + a random uuid: `recipeImages/{uid}/{uuid}`
      // (BACKLOG I2). The old `recipeImages/{imageFile.name}` key let two users'
      // `photo.jpg` collide and — because the path carried no uid — meant
      // storage.rules could only auth-gate writes, not scope them to the owner.
      // The uid prefix lets the rule enforce `request.auth.uid == uid` (mirroring
      // profilePhotos/{uid}); the uuid makes the object collision-proof so we no
      // longer need the original filename. No extension is needed — Firebase sets
      // the content type from the File, and the I1 variant helper derives the
      // srcset stem from the object path regardless of extension.
      const uid = AuthAPI.getUID()
      if (!uid) {
        // Defensive: both addRecipe/editRecipe run behind auth, and the tightened
        // storage.rules would reject a uid-less write anyway — fail closed rather
        // than fall back to an unscoped path.
        throw new Error('Must be signed in to upload a recipe image')
      }
      const { getDownloadURL, getStorage, ref, uploadBytes } = (this.storageSdk =
        await loadStorage())
      const storage = getStorage()
      // Firebase retries a failed upload for up to 10 minutes by default, with
      // the whole form locked. Stop retrying after 30 seconds. This only ends
      // the retries: an upload that's still sending on a slow connection
      // finishes.
      storage.maxUploadRetryTime = STORAGE_RETRY_LIMIT_MS
      // The same for getDownloadURL below, which has its own limit of 2 minutes.
      storage.maxOperationRetryTime = STORAGE_RETRY_LIMIT_MS

      const recipeImagesRef = ref(storage, `recipeImages/${uid}/${uuidv4()}`)
      setProgress(40)
      await uploadBytes(recipeImagesRef, imageFile)
      setProgress(50)
      const fileUrl = await getDownloadURL(recipeImagesRef)
      setProgress(70)
      return fileUrl
    } else {
      return ''
    }
  }

  // Best-effort cleanup for a recipe image we just uploaded to Storage, after a
  // save that didn't go through left it with no recipe pointing at it. Call this
  // only with a URL for an image uploaded in the *current* submit (never an existing
  // recipe's stored image, which the edit path may reuse unchanged), and only when
  // wasNotSaved: a saved recipe whose answer got lost still needs its photo, and a
  // leftover file is the smaller problem.
  // Don't await it: Firebase keeps retrying a delete when the connection drops,
  // and the form would stay locked that long. It never rejects.
  private deleteRecipeImage = async (imageUrl: string): Promise<void> => {
    if (!imageUrl) return
    // Cypress E2E short-circuits uploadRecipeImage (no real object is written) and
    // hands back a fake URL that isn't a valid Storage ref — nothing to delete.
    if (import.meta.env.VITE_CYPRESS === 'true') return
    // The image function may already have written its resized copies beside
    // the upload, and storage.rules leaves anything there readable to anyone,
    // so they go too. A copy it hasn't written (or skipped) isn't an error.
    const copies = RECIPE_IMAGE_VARIANT_WIDTHS.map(w =>
      recipeImageVariantUrl(imageUrl, w)
    ).filter((url): url is string => url !== null)
    // Set by the upload this cleans up after.
    if (!this.storageSdk) return
    const { deleteObject, getStorage, ref } = this.storageSdk
    // ref(storage, url) resolves the object from its download URL, so we don't
    // need to thread the original StorageReference through the submit flow.
    // The async callback turns a synchronous throw from getStorage or ref (an
    // unrecognized URL) into a rejection, so it can't escape the caller's catch
    // and hide the server's error.
    const results = await Promise.allSettled(
      [imageUrl, ...copies].map(async url => deleteObject(ref(getStorage(), url)))
    )
    results.forEach((result, i) => {
      if (result.status === 'fulfilled') return
      const notFound =
        (result.reason as { code?: string } | null)?.code === 'storage/object-not-found'
      if (i > 0 && notFound) return
      // The recipe submit already failed and its error is what the user needs to
      // see; a leftover image is a minor storage leak, so swallow this rather than
      // mask the real failure.
      console.error('Failed to clean up orphaned recipe image:', result.reason)
    })
  }

  // The editable subset of a recipe document, assembled from the form data plus
  // the values computed at submit time. addRecipe and editRecipe both send it
  // as-is; the server stamps the author, rating, counters and timestamps. Single
  // source for the field list so the two paths can't drift.
  private buildEditableRecipeFields(
    data: RecipeFormType | RecipeEditFormType,
    computed: {
      recipeImage: string
      nutritionData: NutritionDataType | null
      servingPrice: number
      totalTime: number
    }
  ) {
    return {
      title: data.title,
      prepTime: data.prepTime,
      cookTime: data.cookTime,
      servings: data.servings,
      fridgeLife: data.fridgeLife,
      freezerLife: data.freezerLife,
      description: data.description,
      ingredients: data.ingredients,
      instructions: data.instructions,
      cuisine: data.cuisine,
      mealTypes: data.mealTypes,
      // Author-selected diet tags. Unlike nutritionData (still computed from
      // Edamam), these come straight from the form.
      nutritionLabels: data.nutritionLabels,
      recipeImage: computed.recipeImage,
      nutritionData: computed.nutritionData,
      servingPrice: computed.servingPrice,
      totalTime: computed.totalTime,
    }
  }

  // `submitId` is the same on every try until one is confirmed. If an earlier try
  // was saved and only its answer got lost, the server says so instead of saving a
  // second recipe.
  async addRecipe(
    recipeData: RecipeFormType,
    setProgress: (val: number) => void,
    submitId: string
  ): Promise<AddRecipeResult> {
    // Track the image uploaded in this submit so we can delete it if the server
    // rejects the recipe after the upload (create always uploads a fresh object).
    let uploadedImageUrl = ''
    // The image upload is the first network call, and Firebase retries it
    // instead of failing, so say so up front when the browser knows it's offline.
    if (isOffline()) {
      return { status: 'error', message: OFFLINE_SAVE_MESSAGES.add, unreachable: true }
    }
    try {
      setProgress(10)
      const recipeImage: string = await this.uploadRecipeImage(
        recipeData.recipeImage,
        setProgress
      )
      uploadedImageUrl = recipeImage
      const servingPrice: number = calculateServingPrice(
        recipeData.ingredients,
        recipeData.servings
      )
      setProgress(80)
      const totalTime: number = recipeData.prepTime + (recipeData.cookTime ?? 0)
      // Diet labels now come from the form (recipeData.nutritionLabels); Edamam
      // only supplies the numeric nutrition facts.
      const { nutritionData, problem: nutritionProblem } = await this.getRecipeNutrition(
        recipeData.ingredients
      )
      // The create body carries only what the server reads on create
      // (CREATABLE_RECIPE_FIELDS, the editable content). The server stamps the
      // rest and ignores any of it the client sends: _id, authorUsername (from
      // the caller's own account, and a 400 if it has none), the createdAt and
      // editedAt timestamps (a client clock must not set the "Newest" order),
      // the zeroed rating, and the view, save and made counters.
      const returnRecipeData: Omit<
        RecipeType,
        | '_id'
        | 'createdAt'
        | 'editedAt'
        | 'rating'
        | 'views'
        | 'numTimesSaved'
        | 'numTimesMade'
        | 'authorUsername'
      > = this.buildEditableRecipeFields(recipeData, {
        recipeImage,
        nutritionData,
        servingPrice,
        totalTime,
      })
      setProgress(90)
      const { data } = await http.post<{
        _id: string
        pendingReview?: boolean
        alreadySaved?: boolean
        nutritionData?: NutritionDataType | null
      }>('api/addRecipe', { ...returnRecipeData, submitId })
      let pendingReview = !!data.pendingReview
      let keptNutrition = false
      if (data.alreadySaved) {
        // The saved copy is from the earlier try. Save this one over it, since the
        // form may have changed and this try uploaded the photo again. If only
        // that try got nutrition facts, keep them, marked for the next edit to retry.
        keptNutrition = !!nutritionProblem && !!data.nutritionData
        const edited = await http.put<RecipeType>(
          `api/editRecipe?recipeId=${data._id}`,
          keptNutrition
            ? { ...returnRecipeData, nutritionData: { ...data.nutritionData, outdated: true } }
            : returnRecipeData
        )
        pendingReview = edited.data.status === 'pending_review'
      }
      return {
        status: 'success',
        id: data._id,
        pendingReview,
        ...(nutritionProblem && { nutritionProblem }),
        ...(keptNutrition && { keptNutrition }),
      }
    } catch (error: unknown) {
      console.error('addRecipe failed:', error)
      if (wasNotSaved(error)) void this.deleteRecipeImage(uploadedImageUrl)
      if (gotNoAnswer(error)) {
        return { status: 'error', message: UNREACHABLE_SAVE_MESSAGES.add, unreachable: true }
      }
      if (axios.isAxiosError(error)) {
        if (error.response?.status === 401) return { status: 'auth-error' }
        if (error.response?.data?.code === USERNAME_REQUIRED_CODE) {
          return { status: 'username-required' }
        }
        // Surface the server's reason (e.g. a 422 moderation block) so the user
        // sees why the recipe was rejected instead of a generic "try again".
        const message =
          error.response?.data?.error ??
          'Failed to create recipe. Please try again.'
        return { status: 'error', message }
      }
      return { status: 'error', message: 'Failed to create recipe. Please try again.' }
    }
  }

  async editRecipe(
    recipeId: string,
    recipeData: RecipeEditFormType,
    originalRecipe: RecipeType,
    setProgress: (val: number) => void
  ): Promise<EditRecipeResult> {
    // Only a *newly* uploaded image is eligible for cleanup on failure — never the
    // recipe's existing stored image, which stays live when the edit is reused.
    let uploadedImageUrl = ''
    if (isOffline()) {
      return { status: 'error', message: OFFLINE_SAVE_MESSAGES.edit, unreachable: true }
    }
    try {
      setProgress(10)
      // Image: only upload when the user picked a new file. Otherwise the recipe
      // keeps its existing stored image URL.
      let recipeImage = originalRecipe.recipeImage
      if (recipeData.recipeImage) {
        recipeImage = await this.uploadRecipeImage(
          recipeData.recipeImage,
          setProgress
        )
        uploadedImageUrl = recipeImage
      }
      setProgress(80)
      // Serving price is a local calculation (no API cost), so always recompute —
      // it depends on both ingredients and servings.
      const servingPrice: number = calculateServingPrice(
        recipeData.ingredients,
        recipeData.servings
      )
      const totalTime: number = recipeData.prepTime + (recipeData.cookTime ?? 0)

      // Numeric nutrition is a paid Edamam call, so only re-run it when the
      // ingredient set actually changed; minor edits (title, instructions, times)
      // reuse the stored nutrition data. Diet labels are author-supplied via the
      // form, so they're not part of this check. Compare the exact strings the
      // lookup would send, element-wise.
      const newIngredients = await this.buildNutritionIngredients(recipeData.ingredients)
      const oldIngredients = await this.buildNutritionIngredients(originalRecipe.ingredients)
      const ingredientsChanged =
        newIngredients.length !== oldIngredients.length ||
        newIngredients.some((ingr, i) => ingr !== oldIngredients[i])

      let nutritionData = originalRecipe.nutritionData
      let nutritionProblem: NutritionProblem | undefined
      // No measured ingredient is left, so there's nothing to look up, and the
      // old facts describe ingredients that are gone. Otherwise a recipe with
      // missing or outdated facts also looks them up again, so an author told
      // the lookup failed can fix it with a plain edit.
      if (ingredientsChanged && newIngredients.length === 0) {
        nutritionData = null
      } else if (
        ingredientsChanged ||
        !originalRecipe.nutritionData ||
        originalRecipe.nutritionData.outdated
      ) {
        // getRecipeNutrition soft-fails to null when Edamam is unreachable. Only
        // overwrite when it actually returned data — otherwise a transient lookup
        // failure during an ingredient edit would erase the recipe's existing
        // nutrition facts for all viewers. Facts kept that way describe the old
        // ingredients, so they're marked outdated for the next edit to retry.
        const fresh = await this.getRecipeNutrition(recipeData.ingredients)
        if (fresh.nutritionData) {
          nutritionData = fresh.nutritionData
        } else if (fresh.problem && nutritionData) {
          nutritionData = { ...nutritionData, outdated: true }
        } else if (nutritionData?.outdated) {
          // Edamam answered that it can't compute these ingredients. Another try
          // would get the same answer, so stop retrying (and paying) on each edit.
          const { outdated: _dropped, ...rest } = nutritionData
          nutritionData = rest
        }
        nutritionProblem = fresh.problem
      }
      setProgress(90)
      // Only the editable fields are sent; the server whitelists these and never
      // lets ratings/saves/counters be overwritten.
      const payload = this.buildEditableRecipeFields(recipeData, {
        recipeImage,
        nutritionData,
        servingPrice,
        totalTime,
      })
      const res = await http.put<RecipeType>(
        `api/editRecipe?recipeId=${recipeId}`,
        payload
      )
      return {
        status: 'success',
        recipe: res.data,
        ...(nutritionProblem && { nutritionProblem }),
      }
    } catch (error: unknown) {
      console.error('editRecipe failed:', error)
      // uploadedImageUrl is empty when the edit reused the existing image, so that
      // stays untouched.
      if (wasNotSaved(error)) void this.deleteRecipeImage(uploadedImageUrl)
      if (gotNoAnswer(error)) {
        return { status: 'error', message: UNREACHABLE_SAVE_MESSAGES.edit, unreachable: true }
      }
      if (axios.isAxiosError(error)) {
        if (error.response?.status === 401) return { status: 'auth-error' }
        // Surface the server's reason (e.g. 403 Forbidden, 404 Not found) so a
        // stale edit page doesn't show a misleading "try again" for an error a
        // retry can't fix.
        const message =
          error.response?.data?.error ??
          'Failed to update recipe. Please try again.'
        return { status: 'error', message }
      }
      return { status: 'error', message: 'Failed to update recipe. Please try again.' }
    }
  }
  // The exact ingredient strings sent to Edamam for nutrition lookup. Shared by
  // getRecipeNutrition and editRecipe so the "did the ingredients change?" check
  // compares the same representation that actually drives the nutrition result.
  async buildNutritionIngredients(ingrArr: IngredientsType[]): Promise<string[]> {
    const { CONTAINER_UNITS, parse, UNITS } = await loadIngredientParser()
    const ingr: string[] = []
    ingrArr.forEach(ing => {
      if ('parsedIngredient' in ing) {
        const { quantity, unit, ingredient, comment, originalIngredientString } =
          ing.parsedIngredient
        // "2 15-oz cans beans" is saved as 2 cans. Send the label's weight, since
        // a can alone could be any size.
        const size =
          unit && CONTAINER_UNITS.has(unit)
            ? parse(originalIngredientString ?? '').containerSize
            : null
        // Likewise "1 5-pound chicken" is saved as 1 chicken, noted "5-pound".
        const measured = UNITS.some(u => u.name === unit && /mass|volume/.test(u.type))
        const noted = measured ? null : comment?.match(NOTED_SIZE_RE)?.[0]
        if (quantity && size) {
          ingr.push(`${quantity * size.value} ${size.unit.name} ${ingredient}`)
        } else if (quantity) {
          ingr.push(`${quantity} ${noted ? `${noted} ` : ''}${unit || ''} ${ingredient}`)
        }
      }
    })
    return ingr
  }
  // Fetches the numeric nutrition facts (calories, macros…) for the given
  // ingredients via the server proxy (POST /api/nutrition/details), which holds
  // the Edamam app id/key server-side — they no longer ship in the client bundle.
  // Diet/health labels are no longer derived here — authors set those manually on
  // the form. Soft-fails to null so a lookup outage never blocks recipe
  // creation/editing, and says why in `problem` so the form can tell the author.
  // The daily-limit code is the same one the ingredient lookup gets, from the
  // shared paidQuota.js.
  async getRecipeNutrition(ingrArr: IngredientsType[]): Promise<NutritionLookup> {
    const ingr = await this.buildNutritionIngredients(ingrArr)
    // No row has a quantity, so there's nothing to look up. The server would
    // refuse an empty list with a 400, which isn't a problem worth telling the
    // author about.
    if (ingr.length === 0) return { nutritionData: null }
    try {
      const nutritionResultRes = await http.post('api/nutrition/details', {
        title: 'recipe 1',
        ingr,
      })
      const nutritionResult: NutritionDataType | null = nutritionResultRes.data
      return { nutritionData: nutritionResult ?? null }
    } catch (error: unknown) {
      console.error('getRecipeNutrition failed:', error)
      const dailyLimit =
        axios.isAxiosError(error) &&
        error.response?.status === 429 &&
        error.response.data?.code === INGREDIENT_DAILY_LIMIT_CODE
      return { nutritionData: null, problem: dailyLimit ? 'daily-limit' : 'failed' }
    }
  }

  // Ratings / Reviews
  async addRating(recipeId: string, rating: number): Promise<AxiosResponse | null> {
    if (!AuthAPI.getUID()) return null
    return await http.post(`api/addRating?recipeId=${recipeId}&rating=${rating}`)
  }

  async newReview(recipeId: string, text: string): Promise<ReviewType | null> {
    if (!AuthAPI.getUID()) return null

    const data: NewReviewType = {
      recipeId,
      reviewText: text,
    }
    const result = await http.post(`api/newReview`, data)
    return result.data
  }
  async checkIfReviewed(recipeId: string): Promise<OwnReviewStatus | null> {
    if (!AuthAPI.getUID()) return null

    const result = await http.get(`api/checkIfReviewed?recipeId=${recipeId}`)
    const data = result.data
    return data ? { ...data, rating: coerceRating(data.rating) } : data
  }
  async editReview(recipeId: string, text: string): Promise<AxiosResponse | null> {
    if (!AuthAPI.getUID()) return null
    // recipeId/text go in the JSON body (the axios instance defaults
    // Content-Type: application/json) — the server reads the body first,
    // falling back to query params for older clients.
    return await http.post('api/editReview', { recipeId, text })
  }
  async deleteReview(recipeId: string): Promise<AxiosResponse | null> {
    if (!AuthAPI.getUID()) return null
    return await http.delete(`api/deleteReview?recipeId=${recipeId}`)
  }
  // Removes only the user's star rating (keeps any written review).
  async removeRating(recipeId: string): Promise<AxiosResponse | null> {
    if (!AuthAPI.getUID()) return null
    return await http.delete(`api/removeRating?recipeId=${recipeId}`)
  }
  async getReviews(
    recipeId: string,
    filter = 'new',
    page: number,
    reviewsPerPage = 5
  ): Promise<{ reviews: ReviewType[]; totalCount: number }> {
    // Build via URLSearchParams (matches getAllRecipes) so a reserved char in
    // `filter` can't corrupt the query string.
    const params = new URLSearchParams({
      recipeId,
      page: String(page),
      reviewsPerPage: String(reviewsPerPage),
      filter,
    })
    const result = await http.get(`api/getReviews?${params.toString()}`)
    const data = result.data
    return data
      ? {
          ...data,
          reviews: (data.reviews ?? []).map((r: ReviewType) => ({
            ...r,
            rating: coerceRating(r.rating),
          })),
        }
      : data
  }
  async getSingleUserReviews(
    page = 0,
    reviewsPerPage = 5,
    filter = 'new',
    returnRecipeData = false
  ): Promise<{ reviews: OptionalReviewType[]; totalCount: number } | null> {
    const username = await AuthAPI.getUsername()
    if (!username) return null
    // Build via URLSearchParams (matches getAllRecipes) so a reserved char in
    // `username`/`filter` can't corrupt the query string.
    const params = new URLSearchParams({
      username,
      page: String(page),
      reviewsPerPage: String(reviewsPerPage),
      filter,
      returnRecipeData: String(returnRecipeData),
    })
    const reviewResult = await http.get(`api/getSingleUserReviews?${params.toString()}`)
    const data = reviewResult.data
    return data
      ? {
          ...data,
          reviews: (data.reviews ?? []).map((r: OptionalReviewType) => ({
            ...r,
            rating: coerceRating(r.rating),
          })),
        }
      : data
  }

  // Ingredients
  // Return type excludes LabelType: this always produces a parsed-ingredient
  // shape (enriched or error-degraded), never a group label — so callers can
  // read `ingredientData`/`error` without first narrowing away the label arm.
  async getIngredientData(
    val: string
  ): Promise<Exclude<IngredientsType, LabelType>> {
    const { parseIngredientString } = await loadIngredientParser()
    const parsedIngredient = parseIngredientString(val)
    // Phase A: enrichment is soft-fail. A thrown network error (server down, timeout,
    // 5xx surfaced as axios rejection) must not bubble up — callers stick on the
    // loading state and the ingredient never appears. Wrap and degrade to the
    // parsed-only IngredientsType so the ingredient is still added to the recipe.
    try {
      const enrichment = await fetchIngredientEnrichment(parsedIngredient)

      // A clean lookup miss returns `data: null` (the server soft-fails to that;
      // a real proxy/network failure throws and is caught below). Surface it as
      // the row's error state so the UI shows its Retry affordance.
      if (!enrichment.data) {
        return {
          error: { message: 'No ingredient data returned' },
          parsedIngredient,
          ingredientData: null,
          id: uuidv4(),
        }
      }

      return {
        parsedIngredient,
        ingredientData: enrichment.data,
        id: uuidv4(),
      }
    } catch (err: unknown) {
      // A 429 from the parse limiter (server/routes/ingredients.js) is a
      // distinct, expected failure mode — not a generic outage — so it gets
      // its own honest message + a retryAt the caller can use to hold off the
      // retry affordance instead of immediately re-429ing.
      if (
        axios.isAxiosError(err) &&
        err.response?.status === 429 &&
        (err.response.data as { code?: string } | undefined)?.code ===
          INGREDIENT_RATE_LIMIT_CODE
      ) {
        const retryAfterHeader = Number(err.response.headers?.['retry-after'])
        const retryAfterSec =
          Number.isFinite(retryAfterHeader) && retryAfterHeader > 0
            ? retryAfterHeader
            : DEFAULT_RATE_LIMIT_RETRY_SEC
        return {
          error: {
            message: `Too many ingredient lookups — wait ${retryAfterSec}s and retry.`,
            code: INGREDIENT_RATE_LIMIT_CODE,
            retryAt: Date.now() + retryAfterSec * 1000,
          },
          parsedIngredient,
          ingredientData: null,
          id: uuidv4(),
        }
      }
      if (
        axios.isAxiosError(err) &&
        err.response?.status === 429 &&
        (err.response.data as { code?: string } | undefined)?.code ===
          INGREDIENT_DAILY_LIMIT_CODE
      ) {
        return {
          error: {
            message:
              'Ingredient lookups have reached today’s limit. You can keep adding ingredients without prices and retry them tomorrow.',
            code: INGREDIENT_DAILY_LIMIT_CODE,
          },
          parsedIngredient,
          ingredientData: null,
          id: uuidv4(),
        }
      }
      const message =
        err instanceof Error ? err.message : 'Ingredient enrichment request failed'
      return {
        error: { message },
        parsedIngredient,
        ingredientData: null,
        id: uuidv4(),
      }
    }
  }

  // User
  async getSavedRecipes(
    page: number,
    recipesPerPage: number,
    order: string,
    collectionId?: string,
    q?: string
  ): Promise<{ recipes: SavedRecipeCardType[]; totalCount: number } | null> {
    if (!AuthAPI.getUID()) return null
    const params = new URLSearchParams({
      page: String(page),
      recipesPerPage: String(recipesPerPage),
      order,
    })
    if (collectionId) params.set('collectionId', collectionId)
    if (q && q.trim()) params.set('q', q.trim())
    const result = await http.get(`api/getSavedRecipes?${params.toString()}`)
    return result.data
  }
  async getCreatedRecipes(
    page: number,
    recipesPerPage: number,
    order: string
  ): Promise<{ recipes: CreatedRecipeCardType[]; totalCount: number } | null> {
    if (!AuthAPI.getUID()) return null
    const result = await http.get(
      `api/getCreatedRecipes?page=${page}&recipesPerPage=${recipesPerPage}&order=${order}`
    )
    return result.data
  }
  // Aggregate counts for the account-page tabs in a single request. Skipped
  // (returns null) when nobody is signed in, like the other account queries.
  async getAccountCounts(): Promise<AccountTabCounts | null> {
    if (!AuthAPI.getUID()) return null
    const result = await http.get('api/getAccountCounts')
    return result.data
  }
}

const RecipeAPI = new RecipeAPIClass()

export default RecipeAPI
