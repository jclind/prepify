const { Router } = require('express')
const { asyncHandler } = require('../util/asyncHandler')
const { ObjectId } = require('mongodb')
const { getDB, getClient } = require('../db')
const { verifyToken, optionalAuth, requireAdmin, requireActive } = require('../middleware/auth')
const { recipeWriteLimiter } = require('../middleware/writeLimiter')
const { chargePaidQuota, VISION_QUOTA } = require('../util/paidQuota')
const { recipeIdQuery, recipeIdInQuery } = require('../util/recipeIdQuery')
const { MIN_SIGNAL, selectForYou, tasteScore, weightedSample } = require('../util/forYou')
const { loadInteractions, buildSeenProfile } = require('../util/tasteContext')
const { RECIPE_VISIBLE, RECIPE_OWNER_VISIBLE } = require('../util/moderation')
const { fuzzyRankTitles, toTextSearch } = require('../util/recipeTitleMatch')
const { recordAudit } = require('../util/auditLog')
const { resolveAuthorIdentities, withTimeout, IDENTITY_LOOKUP_TIMEOUT_MS } = require('../util/authorIdentity')
const { notifyInBackground, notifyRecipeHidden } = require('../util/email')
const { validateRequiredRecipeFields, normalizeRecipeInput, validateRecipeBounds, TITLE_MAX_LENGTH } = require('../util/recipeLimits')
const { validateRecipeShape } = require('../util/recipeSchema')
const { upsertWithDupRetry } = require('../util/upsertWithDupRetry')
const { MAX_SAVED_RECIPES, MAX_MADE_RECIPES, belowCap, listFullBody, recipeIdError } = require('../util/listLimits')
const { moderateText } = require('../util/textModeration')
const { moderateImage } = require('../util/imageModeration')
const { gatherRecipeText, holdRecipeForReview, respondBlocked, worstVerdict, openAutomodReportQuery, restoreHeldRecipe, TAKEDOWN_STATUSES } = require('../util/automod')
const { EDITABLE_RECIPE_FIELDS, CREATABLE_RECIPE_FIELDS, pickFields, publicRecipeProjection, publicRecipeCardProjection } = require('../util/recipeFields')
const { calculateServingPrice } = require('../util/calculateServingPrice')
const {
  deleteRecipeImage,
  recipeImageUrlError,
  storageObjectKey,
  recipeImageCopyPaths,
} = require('../util/firebaseStorage')
const { teardownRecipeDocs } = require('../util/teardownRecipe')
const { facetsCache } = require('../util/facetsCache')

const router = Router()

// Hard ceiling on client-requested page sizes so a single request can never
// dump a whole collection (audit §4.5). Shared by every paginated route here.
const MAX_PER_PAGE = 50

// The id-shape variants (string + ObjectId) for a list of recipe ids, ready to
// drop into an `_id: { $nin: [...] }` clause. Thin wrapper over recipeIdInQuery
// so callers don't reach into its `{ _id: { $in } }` return shape. Skips falsy
// ids (e.g. a missing `exclude` query param).
function idVariants(ids) {
  return recipeIdInQuery(ids.filter(Boolean))._id.$in
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// GET /recipes — browse/filter with pagination
// No auth required for browse; individual write routes below need auth.
router.get('/recipes', asyncHandler(async (req, res) => {
  const db = getDB()
  const {
    q,
    page = 0,
    recipesPerPage = 5,
    order,
    cuisine,
    tags,
    mealTypes,
    diets,
    priceUnder,
    maxTime,
  } = req.query
  // Page-size cap (audit §4.5): a single request can never dump the whole
  // collection. The 'simple' query parser (app.js) guarantees every value is
  // a string or string[] — never a `{$ne:…}` operator object — so the helpers
  // below only have to coerce those two shapes.
  // Floor at 1 so a negative ?recipesPerPage can't sneak past the Math.min
  // cap above and make `limit` negative — that in turn made `skip` negative
  // for page > 0 (MongoDB rejects a negative skip/limit as a 500).
  const limit = Math.min(Math.max(parseInt(recipesPerPage) || 5, 1), MAX_PER_PAGE)
  // Floor at 0 so a negative ?page never produces a negative .skip() (which
  // MongoDB rejects, surfacing as a 500 instead of a clean first page).
  const skip = Math.max(0, parseInt(page) || 0) * limit

  // Soft-hidden recipes never surface in public browse.
  const filter = { ...RECIPE_VISIBLE }

  // Query params can arrive as arrays (?x=a&x=b) — coerce so string ops below
  // can't throw on malformed/repeated params.
  const asText = (v) => (Array.isArray(v) ? v[0] : v) ?? ''
  const parseList = (v) =>
    (Array.isArray(v) ? v : String(v).split(','))
      .map((s) => s.trim())
      .filter(Boolean)

  const qText = asText(q)
  if (qText) {
    filter.title = { $regex: escapeRegex(qText), $options: 'i' }
  }

  const cuisineText = asText(cuisine).trim()
  if (cuisineText) {
    filter.cuisine = { $regex: `^${escapeRegex(cuisineText)}$`, $options: 'i' }
  }

  if (tags) {
    const tagList = parseList(tags)
    if (tagList.length > 0) {
      filter.$or = [
        { mealTypes: { $in: tagList } },
        { nutritionLabels: { $in: tagList } },
      ]
    }
  }

  // Separate meal-type filter (AND'd with the rest): recipes matching any of
  // the selected meal types.
  if (mealTypes) {
    const mealList = parseList(mealTypes)
    if (mealList.length > 0) {
      filter.mealTypes = { $in: mealList }
    }
  }

  // Dietary filter — conjunctive ($all): a recipe must carry EVERY selected
  // diet label (e.g. Vegan AND Gluten-Free), since these are restrictions.
  // (The shared `tags`/$or above stays OR-based for the Home meal lookup.)
  if (diets) {
    const dietList = parseList(diets)
    if (dietList.length > 0) {
      filter.nutritionLabels = { $all: dietList }
    }
  }

  // What a serving must cost less than, in cents, and the most minutes a recipe
  // may take. Anything but a positive number is ignored, like the other filters. A
  // price of 0 means nobody could price it, not that it's free.
  const asLimit = (v) => {
    const n = Number(asText(v))
    return Number.isFinite(n) && n > 0 ? n : null
  }
  const priceLimit = asLimit(priceUnder)
  if (priceLimit) filter.servingPrice = { $gt: 0, $lt: priceLimit }
  const timeLimit = asLimit(maxTime)
  if (timeLimit) filter.totalTime = { $lte: timeLimit }

  // Sort options exposed by the browse UI. `createdAt` is a millisecond-epoch
  // string of fixed (13-digit) width, so a lexicographic sort matches
  // chronological order. `_id` is a final tiebreak so pagination is stable
  // when the primary key ties (e.g. many recipes with 0 saves / same price).
  const SORTS = {
    popular: { numTimesSaved: -1, views: -1, _id: -1 },
    new: { createdAt: -1, _id: -1 },
    old: { createdAt: 1, _id: 1 },
    // Price/time sorts assume every recipe has servingPrice/totalTime (all
    // current docs do). If null/missing values ever appear, Mongo sorts them
    // first in ascending order, so "cheapest"/"quickest" would lead with
    // unpriced/untimed recipes — switch to an aggregation with $ifNull→Infinity
    // (nulls-last) at that point rather than papering over it here.
    cheapest: { servingPrice: 1, _id: 1 },
    expensive: { servingPrice: -1, _id: -1 },
    shortest: { totalTime: 1, _id: 1 },
    longest: { totalTime: -1, _id: -1 },
    // Retained for any non-UI callers.
    top: { 'rating.rateValue': -1, _id: -1 },
    trending: { views: -1, _id: -1 },
  }
  // Own-property lookup only — `order` is client-controlled, so a bare
  // `SORTS[order]` would resolve inherited members (`constructor`, `__proto__`)
  // to a function/object and break the Mongo sort.
  const sort = Object.prototype.hasOwnProperty.call(SORTS, order)
    ? SORTS[order]
    : SORTS.popular

  const collection = db.collection('recipes')
  const [recipes, totalCount] = await Promise.all([
    // Card projection: browse renders recipe cards only, so ship the card shape
    // (no author uid / internal moderation stamps) — see util/recipeFields.
    collection
      .find(filter, { projection: publicRecipeCardProjection })
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .toArray(),
    collection.countDocuments(filter),
  ])

  res.json({ recipeList: recipes, total_results: totalCount })
}))

// GET /recipes/facets — distinct filter values that actually exist in the
// catalog, so the browse UI can hide filters with zero recipes (e.g. don't
// offer "Jamaican" when nothing is tagged Jamaican). `distinct` returns raw
// stored values including null/'' — drop the empties; the client maps the rest
// back to its curated label lists.
//
// Served from a short-TTL in-process cache (util/facetsCache): each distinct()
// is an unavoidable full COLLSCAN, and this route is hit on every /recipes load,
// so caching collapses three catalog scans per load to one refresh per TTL
// window. Recipe writes (add/edit/delete) bust the cache so new values surface
// on the next load; see facetsCache for the invalidation reasoning.
router.get('/recipes/facets', asyncHandler(async (req, res) => {
  const facets = await facetsCache.get(async () => {
    const collection = getDB().collection('recipes')
    const clean = (arr) =>
      arr.filter((v) => typeof v === 'string' && v.trim() !== '')
    const [cuisines, diets, mealTypes] = await Promise.all([
      collection.distinct('cuisine'),
      collection.distinct('nutritionLabels'),
      collection.distinct('mealTypes'),
    ])
    return {
      cuisines: clean(cuisines),
      diets: clean(diets),
      mealTypes: clean(mealTypes),
    }
  })
  res.json(facets)
}))

// GET /searchAutoCompleteRecipes — quick title search for autocomplete.
//
// Three tiers fill up to AUTOCOMPLETE_LIMIT slots, best-behaviour first, each
// deduped against the ones before it:
//   1. Exact-ish substring — a literal case-insensitive `$regex` match (fast,
//      precise, preserves the original ordering/behaviour for the common case).
//   2. `$text` word/stem match — index-backed via the `{ title: 'text' }` index,
//      so it scales to any catalog size (no capped in-memory scan) and matches
//      the query words in any order/position, e.g. "soup chicken" surfaces
//      "Chicken Noodle Soup" which the adjacent-substring pass above misses.
//   3. Fuzzy Levenshtein fallback — ranks a capped candidate scan so a typo like
//      "chikcen" still surfaces "...Chicken...". `$text` is word/stem-tokenised
//      and can't match misspellings, so this tier catches what tiers 1-2 can't;
//      it now only runs when they leave slots open (typically just typo queries),
//      keeping the correctly-spelled hot path off the capped scan entirely.
// Scoped to this endpoint only — the main /recipes grid search is unchanged.
const AUTOCOMPLETE_LIMIT = 8
const AUTOCOMPLETE_PROJECTION = {
  _id: 1,
  title: 1,
  recipeImage: 1,
  totalTime: 1,
  servings: 1,
  rating: 1,
  nutritionLabels: 1,
  servingPrice: 1,
}
// Bound the fuzzy candidate scan so the fallback stays cheap even as the catalog
// grows; titles are tiny, so this is a small read.
const FUZZY_CANDIDATE_CAP = 1000

router.get('/searchAutoCompleteRecipes', asyncHandler(async (req, res) => {
  const db = getDB()
  const title = typeof req.query.title === 'string' ? req.query.title.trim() : ''
  if (!title) return res.json([])
  // No title is longer than TITLE_MAX_LENGTH, so a longer query can't match one.
  // Refuse it before the three tiers below, the last of which runs Levenshtein
  // over up to FUZZY_CANDIDATE_CAP titles at a cost that grows with its length.
  if (title.length > TITLE_MAX_LENGTH) {
    return res.status(400).json({ error: `Search text cannot exceed ${TITLE_MAX_LENGTH} characters` })
  }

  // Accumulate up to AUTOCOMPLETE_LIMIT unique results across the tiers below,
  // preserving insertion order (tier 1 first) and skipping any _id already added.
  const results = []
  const seen = new Set()
  const addUnique = (docs) => {
    for (const doc of docs) {
      if (results.length >= AUTOCOMPLETE_LIMIT) break
      const id = String(doc._id)
      if (seen.has(id)) continue
      seen.add(id)
      results.push(doc)
    }
  }

  // Tier 1 — exact-ish substring match (original behaviour: precise, ordered).
  const exact = await db
    .collection('recipes')
    .find(
      { title: { $regex: escapeRegex(title), $options: 'i' }, ...RECIPE_VISIBLE },
      { projection: AUTOCOMPLETE_PROJECTION }
    )
    .limit(AUTOCOMPLETE_LIMIT)
    .toArray()
  addUnique(exact)
  if (results.length >= AUTOCOMPLETE_LIMIT) return res.json(results)

  // Tier 2 — index-backed `$text` word/stem match. Fills remaining slots ordered
  // by relevance (textScore). Guarded: if the text index isn't there yet (build
  // deferred/failed at startup — see ensureIndexes) a `$text` query throws, so we
  // log and fall through to the fuzzy tier rather than 500 the endpoint.
  const textSearch = toTextSearch(title)
  if (textSearch) {
    try {
      const textDocs = await db
        .collection('recipes')
        .find(
          { $text: { $search: textSearch }, ...RECIPE_VISIBLE },
          {
            projection: {
              ...AUTOCOMPLETE_PROJECTION,
              _score: { $meta: 'textScore' },
            },
          }
        )
        .sort({ _score: { $meta: 'textScore' } })
        .limit(AUTOCOMPLETE_LIMIT)
        .toArray()
      // Drop the internal _score before it reaches the client.
      addUnique(textDocs.map(({ _score, ...doc }) => doc))
    } catch (err) {
      console.error('[autocomplete] $text search unavailable:', err.message)
    }
  }
  if (results.length >= AUTOCOMPLETE_LIMIT) return res.json(results)

  // Tier 3 — fuzzy Levenshtein fallback for misspellings. Pull a capped set of
  // lightweight {_id, title} candidates, rank them, then hydrate only the winners
  // with the full projection (preserving the ranked order).
  const candidates = await db
    .collection('recipes')
    .find({ ...RECIPE_VISIBLE }, { projection: { _id: 1, title: 1 } })
    .limit(FUZZY_CANDIDATE_CAP)
    .toArray()

  const ranked = fuzzyRankTitles(
    title,
    candidates.filter((c) => !seen.has(String(c._id))),
    { limit: AUTOCOMPLETE_LIMIT - results.length }
  )
  if (ranked.length) {
    const fuzzyDocs = await db
      .collection('recipes')
      .find(
        { _id: { $in: ranked.map((r) => r._id) }, ...RECIPE_VISIBLE },
        { projection: AUTOCOMPLETE_PROJECTION }
      )
      .toArray()
    const byId = new Map(fuzzyDocs.map((d) => [String(d._id), d]))
    addUnique(ranked.map((r) => byId.get(String(r._id))).filter(Boolean))
  }

  res.json(results)
}))

// GET /getTrendingRecipes
router.get('/getTrendingRecipes', asyncHandler(async (req, res) => {
  const db = getDB()
  // Clamp both ends: Mongo reads a negative limit as "one batch of |n|", so
  // ?limit=-1000 used to return up to 1000 recipes.
  const limit = Math.min(Math.max(parseInt(req.query.limit) || 4, 1), 20)
  // Admin-curated `featured` picks are pinned to the front of the row, then
  // the usual most-viewed ordering fills the rest.
  const recipes = await db
    .collection('recipes')
    // Card projection: the trending row renders cards. This row sorts featured
    // recipes to the front, so it's the read most likely to surface `featuredBy`
    // (an admin uid) — project it out with the rest of the internal stamps.
    .find({ ...RECIPE_VISIBLE }, { projection: publicRecipeCardProjection })
    .sort({ featured: -1, views: -1 })
    .limit(limit)
    .toArray()
  res.json(recipes)
}))

// GET /getForYouRecipes — personalized home row, logged-in only.
// Content-based: infer a taste profile from the user's saves/makes/ratings, then
// score unseen visible recipes by feature overlap (see util/forYou.js). Returns
// [] (frontend hides the row) when the user has too little signal. verifyToken,
// not optionalAuth: the client only calls this when authed, so 401-on-anonymous
// is the correct, simpler contract.
router.get('/getForYouRecipes', verifyToken, asyncHandler(async (req, res) => {
  const db = getDB()
  const uid = req.uid
  const limit = Math.max(1, Math.min(parseInt(req.query.limit, 10) || 8, 20))

  // 1. Gather the user's interactions (cheap, indexed reads). Below the signal
  // threshold the row is hidden, so bail before the costlier profile lookup.
  const interactions = await loadInteractions(db, uid)
  if (interactions.signalIds.size < MIN_SIGNAL) {
    return res.json([])
  }
  const seenIds = interactions.seenIds

  // 2-3. Build the taste profile from the seen recipes' feature tags.
  const profile = await buildSeenProfile(db, interactions)

  // 4. Candidate pool: every visible recipe except ones the user has already
  // seen or authored. Project only what scoring + the card need.
  const excludeVariants = idVariants([...seenIds])
  const candidates = await db
    .collection('recipes')
    .find(
      { ...RECIPE_VISIBLE, userId: { $ne: uid }, _id: { $nin: excludeVariants } },
      { projection: publicRecipeCardProjection }
    )
    .toArray()

  // 5. Score, diversify, shuffle the top tier (fresh each visit), slice.
  const numTimesSavedMax = candidates.reduce(
    (max, r) => Math.max(max, r.numTimesSaved || 0),
    0
  )
  const recipes = selectForYou(candidates, profile, { limit, numTimesSavedMax })
  res.json(recipes)
}))

// GET /recipes/random — one recipe for the "What should I cook?" button.
// optionalAuth so it works logged-out. A signed-in user with >= MIN_SIGNAL
// interactions gets a weighted-random ON-TASTE pick (reusing the For You taste
// profile); everyone else (anonymous, below threshold, or no on-taste match)
// gets a uniform random visible recipe via $sample. `exclude` lets the client
// re-roll ("Try another") without immediately repeating the current pick.
router.get('/recipes/random', optionalAuth, asyncHandler(async (req, res) => {
  const db = getDB()
  const uid = req.uid || null
  const exclude = typeof req.query.exclude === 'string' ? req.query.exclude : null
  const excludeVariants = idVariants([exclude])

  // Recipes the user has already engaged with — preferred OUT of suggestions so
  // we surface something fresh. Loaded once (cheap, indexed) and reused by both
  // the taste path and the fallback below. Empty for anonymous users.
  let seenVariants = []

  // 1. Taste-aware path: signed-in user with enough signal to personalize.
  if (uid) {
    const interactions = await loadInteractions(db, uid)
    seenVariants = idVariants([...interactions.seenIds])
    if (interactions.signalIds.size >= MIN_SIGNAL) {
      const profile = await buildSeenProfile(db, interactions)
      const candidates = await db
        .collection('recipes')
        .find(
          {
            ...RECIPE_VISIBLE,
            userId: { $ne: uid },
            _id: { $nin: [...seenVariants, ...excludeVariants] },
          },
          { projection: publicRecipeCardProjection }
        )
        .toArray()

      // Keep only recipes the user has positive affinity for, then pick one
      // weighted by that affinity (stronger match = likelier, but still varied).
      const scored = candidates
        .map((recipe) => ({ recipe, weight: tasteScore(recipe, profile) }))
        .filter((s) => s.weight > 0)
      const pick = weightedSample(scored)
      if (pick) return res.json(pick.recipe)
      // No on-taste candidate (rare) → fall through to a uniform random pick.
    }
  }

  // 2. Fallback: uniform random over visible recipes (never own). Prefer one the
  // user hasn't seen yet (and isn't the just-shown pick); only if excluding seen
  // leaves nothing — e.g. they've already seen the whole catalog — do we relax
  // that so the button still returns a recipe instead of a dead end.
  const baseMatch = { ...RECIPE_VISIBLE }
  if (uid) baseMatch.userId = { $ne: uid }

  const sampleOne = async (notIds) => {
    const match = notIds.length ? { ...baseMatch, _id: { $nin: notIds } } : baseMatch
    const [doc] = await db
      .collection('recipes')
      .aggregate([{ $match: match }, { $sample: { size: 1 } }, { $project: publicRecipeCardProjection }])
      .toArray()
    return doc
  }

  let random = await sampleOne([...seenVariants, ...excludeVariants])
  // Nothing unseen left → relax the "unseen" constraint (still skip the just-shown
  // pick when possible) so an active user keeps getting suggestions.
  if (!random && seenVariants.length) random = await sampleOne(excludeVariants)

  if (!random) return res.status(404).json({ error: 'No recipes available' })
  res.json(random)
}))

// The author's profile photo lives on their userProfiles doc, not the
// recipe, so a changed photo shows up on every recipe without rewriting them.
// Keyed on the recipe's stored uid, never a client value. The lookup is bounded
// and respects a private profile (see util/authorIdentity); a slow or failed
// lookup gives null, the client falls back to DefaultAvatar, and it never fails
// the request.
//
// The byline handle works the same way (D7 of the 2026-11-06 review fix plan):
// authorUsername is saved at creation and goes stale on a rename, so the
// author's current handle replaces it here. A handle is already public on every
// recipe, so a private profile doesn't hide it. A missing record (legacy data;
// deleting an account deletes its recipes too), a failed lookup, or a slow one
// keeps the saved handle.
async function withAuthorIdentity(db, recipe, req) {
  const [identities, currentHandle] = await Promise.all([
    resolveAuthorIdentities(db, [recipe.userId], {
      viewerUid: req.uid ?? null,
      isAdmin: Boolean(req.isAdmin),
    }),
    currentAuthorHandle(db, recipe.userId),
  ])
  // Older recipes still carry Edamam's per-ingredient breakdown, about 35 kB that
  // nothing reads (util/recipeSchema stopped storing it).
  if (recipe.nutritionData) delete recipe.nutritionData.ingredients
  return {
    ...recipe,
    authorUsername: currentHandle ?? recipe.authorUsername,
    authorPhotoURL: identities.get(recipe.userId)?.photoURL ?? null,
  }
}

async function currentAuthorHandle(db, uid) {
  if (!uid) return null
  try {
    const doc = await withTimeout(
      db.collection('usernames').findOne({ _id: uid }, { projection: { username: 1 } }),
      IDENTITY_LOOKUP_TIMEOUT_MS,
      'author handle lookup'
    )
    return doc?.username ?? null
  } catch (err) {
    console.warn('currentAuthorHandle: lookup failed, keeping the saved handle:', err?.message || err)
    return null
  }
}

// GET /getRecipe — fetch single recipe and increment view count.
// optionalAuth so an admin keeps access to hidden/unpublished recipes (to review
// + restore them); for everyone else a moderated recipe is treated as not found.
router.get('/getRecipe', optionalAuth, asyncHandler(async (req, res) => {
  const db = getDB()
  const { id } = req.query
  if (!id) return res.status(400).json({ error: 'id is required' })

  // Admin: load the recipe regardless of moderation state, WITHOUT inflating
  // its view count (this is a moderation preview, not a real visit).
  if (req.isAdmin) {
    const recipe = await db.collection('recipes').findOne(recipeIdQuery(id))
    if (!recipe) return res.status(404).json({ error: 'Not found' })
    // For an auto-held recipe, attach WHY (the open automod report's classifier)
    // so the admin strip can explain the hold inline without a second round-trip.
    // Only an extra lookup on the (rare) pending_review path, admins only.
    if (recipe.status === 'pending_review') {
      const report = await db.collection('reports').findOne(
        openAutomodReportQuery(id),
        { sort: { createdAt: -1 }, projection: { classifier: 1 } }
      )
      recipe.automodClassifier = report?.classifier || null
    }
    return res.json(await withAuthorIdentity(db, recipe, req))
  }

  // Public: a soft-hidden/unpublished recipe is "not found" — and the
  // non-match means views aren't incremented either. Neither does a prefetch,
  // which the client sends when a link is hovered; opening the recipe asks again.
  const prefetch = req.query.prefetch === '1'
  const visible = { ...recipeIdQuery(id), ...RECIPE_VISIBLE }
  // Public response: project to the client-facing recipe shape so the internal
  // moderation/curation stamps (admin uids + timestamps) never reach anonymous
  // callers on an ever-featured/unhidden recipe. See util/recipeFields.
  const recipe = prefetch
    ? await db.collection('recipes').findOne(visible, { projection: publicRecipeProjection })
    : await db.collection('recipes').findOneAndUpdate(
        visible,
        { $inc: { views: 1 } },
        { returnDocument: 'after', projection: publicRecipeProjection }
      )

  if (!recipe) {
    // The author can still view their OWN recipe while it's held in
    // 'pending_review' (it's withheld from the public, not from its owner). Don't
    // inflate views for this owner preview. Takedowns ('hidden'/'unpublished')
    // are excluded by RECIPE_OWNER_VISIBLE, so this only surfaces a pending hold.
    if (req.uid) {
      const own = await db
        .collection('recipes')
        .findOne(
          { ...recipeIdQuery(id), userId: req.uid, ...RECIPE_OWNER_VISIBLE },
          // Same public projection: the owner needs status (the held-for-review
          // notice) + their own userId, but not the admin moderation stamps.
          { projection: publicRecipeProjection }
        )
      if (own) return res.json(await withAuthorIdentity(db, own, req))
    }
    return res.status(404).json({ error: 'Not found' })
  }

  // Fire-and-forget global stats increment
  if (!prefetch) {
    db.collection('stats').updateOne(
      { _id: 'globalStats' },
      { $inc: { totalRecipeViews: 1 } }
    )
  }

  res.json(await withAuthorIdentity(db, recipe, req))
}))

// Daily spend ceiling on recipe CREATES (audit H1): every create runs a paid
// Cloud Vision image scan + OpenAI text moderation, so it's a paid surface too.
// A per-account + global daily cap on top of the 12/min recipeWriteLimiter bounds
// a Sybil swarm's cumulative Vision/OpenAI spend. 50 creates/account/day is far
// above any human authoring cadence. Overridable via PAID_QUOTA_RECIPE_USER_DAILY
// / PAID_QUOTA_RECIPE_GLOBAL_DAILY. (editRecipe re-scans the image only when it
// actually changes, so it charges the separate 'vision' quota in the handler.)
// Charged after validation and the username check, so a request that fails
// those is never counted (review fix 1e). Fails closed on a counter error, since
// every create runs Vision and OpenAI (D3).
const RECIPE_CREATE_QUOTA = {
  surface: 'recipe',
  perUserDaily: 50,
  globalDaily: 2000,
  failClosed: true,
  message: 'Daily recipe-creation limit reached — please try again tomorrow.',
}

// A recipe may have no image, but a stored image must be the caller's own
// upload (util/firebaseStorage.recipeImageUrlError). Checked before any paid
// scan or quota charge. Returns an error string for a 400, or null.
function recipeImageError(body, uid) {
  if (body.recipeImage == null || body.recipeImage === '') return null
  return recipeImageUrlError(body.recipeImage, uid)
}

// How long a repeated publish still finds the recipe its first try saved.
const SUBMIT_TTL_MS = 2 * 24 * 60 * 60 * 1000
const SUBMIT_ID = /^[\w-]{1,64}$/

// The recipe id for one publish of the create form. The form sends the same
// `submitId` until a publish is confirmed, so a try whose answer was lost, and the
// one after it, get the same id here and the recipes collection can only hold one.
// An older client sends none and gets a new id each time.
async function recipeIdForSubmit(db, uid, submitId) {
  if (submitId === undefined) return new ObjectId()
  const claim = await db.collection('recipeSubmits').findOneAndUpdate(
    { _id: `${uid}:${submitId}` },
    {
      $setOnInsert: {
        recipeId: new ObjectId(),
        expireAt: new Date(Date.now() + SUBMIT_TTL_MS),
      },
    },
    { upsert: true, returnDocument: 'after' }
  )
  return claim.recipeId
}

// Answers a repeated publish with the recipe already saved. `alreadySaved` tells
// the form to save what's on screen as an edit, since it may have changed. The
// saved nutrition facts go along in case the form's new lookup fails.
const sendAlreadySaved = (res, recipe) =>
  res.json({
    _id: recipe._id,
    pendingReview: recipe.status === 'pending_review',
    alreadySaved: true,
    nutritionData: recipe.nutritionData ?? null,
  })

// POST /addRecipe
router.post('/addRecipe', verifyToken, requireActive, recipeWriteLimiter, asyncHandler(async (req, res) => {
  const db = getDB()
  const body = req.body
  const uid = req.uid
  const requiredError = validateRequiredRecipeFields(body)
  if (requiredError) {
    return res.status(400).json({ error: requiredError })
  }
  // Nested rows, tags, and nutritionData; runs before the servingPrice
  // recompute walks the ingredient rows.
  const shapeError = validateRecipeShape(body)
  if (shapeError) {
    return res.status(400).json({ error: shapeError })
  }
  // Trim the title before bounds + persistence so surrounding whitespace is never
  // stored (matches the client's submit-time trim) and the length cap sees the
  // trimmed value.
  normalizeRecipeInput(body)
  // Recompute servingPrice from the submitted ingredient prices BEFORE the bounds
  // check (audit M4). The recompute previously ran only when building the insert
  // doc — AFTER validateRecipeBounds had checked the client-sent figure — so a
  // forged/negative/over-cap ingredientData.totalPriceUSACents produced an
  // out-of-bounds persisted servingPrice the bounds check never saw. Writing it
  // onto `body` here means validateRecipeBounds validates the value that will
  // actually be stored (and pickFields copies this same recomputed value below).
  body.servingPrice = calculateServingPrice(body.ingredients, body.servings)
  const boundsError = validateRecipeBounds(body)
  if (boundsError) {
    return res.status(400).json({ error: boundsError })
  }
  const imageError = recipeImageError(body, uid)
  if (imageError) {
    return res.status(400).json({ error: imageError })
  }
  const { submitId } = body
  if (submitId !== undefined && (typeof submitId !== 'string' || !SUBMIT_ID.test(submitId))) {
    return res.status(400).json({ error: 'submitId is invalid' })
  }

  // Derive the author handle server-side from the caller's uid (audit M3): the
  // client no longer supplies authorUsername (removed from CREATABLE_RECIPE_FIELDS),
  // so a user can't publish a recipe attributed to someone else's handle. Reject
  // before the paid moderation scans if the caller has no username — they can't be
  // attributed and can't have completed onboarding.
  const authorDoc = await db.collection('usernames').findOne({ _id: uid })
  if (!authorDoc) {
    return res.status(400).json({
      error: 'You must set a username before publishing a recipe',
      // The create form sends the user to pick one on this code.
      code: 'USERNAME_REQUIRED',
    })
  }
  // Before the quota and the paid scans: a repeated try stores nothing.
  const newId = await recipeIdForSubmit(db, uid, submitId)
  const saved = submitId && (await db.collection('recipes').findOne({ _id: newId }))
  if (saved) return sendAlreadySaved(res, saved)
  if (!(await chargePaidQuota(req, res, RECIPE_CREATE_QUOTA))) return

  // Automated moderation on BOTH axes — text and the recipe image — collapsed to
  // the most severe verdict. High-confidence → block the write (4xx). Medium →
  // save but hold from public reads as 'pending_review' (owner still sees it) and
  // file a system report for an admin to clear. Clean / classifier-disabled → save
  // normally. Text fails OPEN (an outage can't block creation); image fails CLOSED
  // (an unscanned image is held, never published) — see util/imageModeration.
  // The two scans are independent network calls, so run them concurrently; both
  // resolve internally (text fails open, image fails closed) and never reject, so
  // Promise.all won't short-circuit on a moderation outage.
  const [textVerdict, imageVerdict] = await Promise.all([
    moderateText(gatherRecipeText(body), 'recipe'),
    moderateImage(body.recipeImage, 'recipe.image'),
  ])
  const verdict = worstVerdict(textVerdict, imageVerdict)
  if (verdict.severity === 'high') {
    return respondBlocked(res, { db, uid, surface: 'recipe', verdict })
  }

  // Whitelist the insert (mirrors the edit path): only creatable fields are
  // copied from the client, and the server stamps _id, userId, the createdAt/
  // editedAt timestamps, a zeroed rating and counters. Anything else the client
  // sends — `status`, `featured`, a forged rating/counter, a forged createdAt —
  // is ignored, so a recipe can never be born hidden, featured, pre-rated, or
  // back/post-dated. The medium-hold status is NOT set here; holdRecipeForReview
  // owns it (and only flips it once the admin-queue report is filed).
  const docToInsert = {
    ...pickFields(body, CREATABLE_RECIPE_FIELDS),
    _id: newId,
    userId: uid,
    // Server-derived (audit M3): the displayed author is the caller's real handle,
    // never a client-supplied one.
    authorUsername: authorDoc.username,
    // A 13-digit ms-epoch string (matches the edit path's editedAt stamp), so the
    // "Newest"/"Oldest" browse sort's lexicographic ordering stays chronological.
    createdAt: Date.now().toString(),
    editedAt: null,
    rating: { rateCount: 0, rateValue: 0, breakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } },
    numTimesSaved: 0,
    numTimesMade: 0,
    views: 0,
    // Server-recomputed from the submitted ingredients/servings (see the recompute
    // + bounds-validation above, audit M4) — the client's servingPrice is
    // UI-preview-only now (see util/calculateServingPrice, a mirror of
    // src/util/calculateServingPrice.ts). Re-stated explicitly here so the stored
    // value is unmistakably the validated server figure, not the client's; pickFields
    // already copied this same recomputed body.servingPrice above.
    servingPrice: body.servingPrice,
  }
  try {
    await db.collection('recipes').insertOne(docToInsert)
  } catch (err) {
    if (err?.code !== 11000) throw err
    // An earlier try, still running when this one started, saved it first.
    const winner = await db.collection('recipes').findOne({ _id: newId })
    if (!winner) throw err // and it's been deleted since
    return sendAlreadySaved(res, winner)
  }
  // A new recipe can introduce a cuisine/diet/mealType the browse filter UI has
  // never seen; bust the facets cache so it surfaces on the next load, not after
  // the TTL. (Held/pending recipes count too — the facets distinct is unfiltered
  // by status.)
  facetsCache.invalidate()
  // List references are stored as the string id, like savedRecipes and
  // madeRecipes (CR-23).
  await db.collection('userRecipeData').updateOne(
    { _id: uid },
    { $push: { userRecipes: { recipeId: String(newId) } } },
    { upsert: true }
  )
  let pendingReview = false
  if (verdict.severity === 'medium') {
    pendingReview = await holdRecipeForReview(db, { recipeId: newId, title: body.title, verdict })
  }
  res.status(201).json({ _id: newId, pendingReview })
}))

// Delete a photo nothing points at any more (the one an edit replaced, or a
// deleted recipe's), along with its resized copies. Best-effort, after the
// write has committed. Kept when any of the author's recipes still uses the
// file or one of its copies, since a recipe saved through the API can point at
// a copy.
async function deleteImageIfUnused(db, { userId, recipeImage }) {
  try {
    const key = storageObjectKey(recipeImage)
    if (!key) return
    const slash = key.indexOf('/')
    const bucket = key.slice(0, slash)
    const path = key.slice(slash + 1)
    const family = new Set([key, ...recipeImageCopyPaths(path).map(p => `${bucket}/${p}`)])
    const recipes = await db
      .collection('recipes')
      .find({ userId }, { projection: { recipeImage: 1 } })
      .toArray()
    if (recipes.some(r => family.has(storageObjectKey(r.recipeImage)))) return
    await deleteRecipeImage(recipeImage, userId)
  } catch (err) {
    console.error('Failed to clean up an unused recipe image:', err.message)
  }
}

// PUT /editRecipe — owner-only edit. Social/derived counters and immutable
// metadata are never writable here (only EDITABLE_RECIPE_FIELDS are copied), so
// an edit can never reset a recipe's ratings, saves, or made-count. editedAt is
// stamped so the UI can surface that the recipe changed after people saved it.
router.put('/editRecipe', verifyToken, requireActive, recipeWriteLimiter, asyncHandler(async (req, res) => {
  const db = getDB()
  const { recipeId } = req.query
  if (!recipeId) {
    return res.status(400).json({ error: 'recipeId is required' })
  }
  const uid = req.uid
  const recipe = await db.collection('recipes').findOne(recipeIdQuery(recipeId))
  if (!recipe) {
    return res.status(404).json({ error: 'Recipe not found' })
  }
  if (recipe.userId !== uid) {
    return res.status(403).json({ error: 'Forbidden' })
  }

  const body = req.body
  const requiredError = validateRequiredRecipeFields(body)
  if (requiredError) {
    return res.status(400).json({ error: requiredError })
  }
  // Nested rows, tags, and nutritionData; runs before the servingPrice
  // recompute walks the ingredient rows.
  const shapeError = validateRecipeShape(body)
  if (shapeError) {
    return res.status(400).json({ error: shapeError })
  }
  // Trim the title before bounds + persistence (see addRecipe) so an edit can't
  // reintroduce surrounding whitespace the create path already strips.
  normalizeRecipeInput(body)
  // Recompute servingPrice from the submitted ingredient prices BEFORE the bounds
  // check (audit M4) — see addRecipe. `servings` is optional on edit (not a
  // required field), so fall back to the recipe's stored value when the edit
  // omits it, dividing by what will actually be persisted rather than undefined.
  // `ingredients` IS required, so body.ingredients is always present here.
  const effectiveServings = 'servings' in body ? body.servings : recipe.servings
  body.servingPrice = calculateServingPrice(body.ingredients, effectiveServings)
  const boundsError = validateRecipeBounds(body)
  if (boundsError) {
    return res.status(400).json({ error: boundsError })
  }
  // An unchanged image is accepted as stored, so a recipe with a legacy flat or
  // pre-validation URL can still be edited. A new one must be the caller's own.
  const currentImageKey = storageObjectKey(recipe.recipeImage)
  if (body.recipeImage !== recipe.recipeImage) {
    const imageError = recipeImageError(body, uid)
    if (imageError) {
      return res.status(400).json({ error: imageError })
    }
    // The form sends back the photo it loaded with. If that photo was replaced in
    // another tab since, its file is deleted (below), so keep the current photo
    // and save the rest of the edit. The same when it's the current file under
    // another URL: treating that as a replacement would delete the photo in use.
    const sentImageKey = storageObjectKey(body.recipeImage)
    if (
      sentImageKey &&
      (sentImageKey === currentImageKey || recipe.replacedImages?.includes(sentImageKey))
    ) {
      delete body.recipeImage
    }
  }
  const imageChanged = 'recipeImage' in body && body.recipeImage !== recipe.recipeImage

  // Re-moderate the edited text + (only if it changed) the new image — same tiers
  // as create. High → reject the edit; the previously-saved version stays as-is.
  // Medium → re-hold as 'pending_review'. A clean edit deliberately does NOT clear
  // an existing hold/takedown — only an admin clears those (the edit just stops
  // adding new flags). The image is re-scanned only when the URL actually changed,
  // so a plain text edit doesn't pay for (or re-hold on) an already-cleared image.
  const newImage = (imageChanged && body.recipeImage) || null
  // A changed image costs a Vision scan, so charge the daily Vision quota now
  // that the body has passed validation. Text-only edits aren't charged.
  if (newImage && !(await chargePaidQuota(req, res, VISION_QUOTA))) return
  // Run the two scans concurrently (see addRecipe) — independent calls that both
  // resolve internally, so Promise.all is safe.
  const [textVerdict, imageVerdict] = await Promise.all([
    moderateText(gatherRecipeText(body), 'recipe'),
    moderateImage(newImage, 'recipe.image'),
  ])
  const verdict = worstVerdict(textVerdict, imageVerdict)
  if (verdict.severity === 'high') {
    return respondBlocked(res, { db, uid, surface: 'recipe', verdict })
  }

  // Whitelist: copy only editable fields from the client payload. Anything
  // else the client sends (rating, numTimesSaved, views, userId, _id, …) is
  // ignored. The hold status is NOT set here — holdRecipeForReview owns it, so
  // the recipe is only hidden once its admin-queue report exists.
  //
  // servingPrice was recomputed + bounds-validated above (audit M4); pickFields
  // copies that recomputed body.servingPrice, and it's re-stated explicitly here
  // so the stored value is unmistakably the validated server figure.
  const update = {
    ...pickFields(body, EDITABLE_RECIPE_FIELDS),
    editedAt: Date.now().toString(),
    servingPrice: body.servingPrice,
  }
  // Medium → re-hold as 'pending_review', BUT never downgrade an admin takedown:
  // if the recipe is already 'hidden'/'unpublished', an owner edit must not lift
  // it back to the weaker, owner-visible pending state (only an admin clears a
  // takedown). Re-holding an already-pending/active recipe is fine. This check
  // covers a recipe already down when the edit began. holdRecipeForReview
  // re-checks at write time, for a takedown that lands during the moderation
  // calls above.
  const shouldHold = verdict.severity === 'medium' && !TAKEDOWN_STATUSES.includes(recipe.status)

  // `replacedImages` remembers the old file in the same write that drops it, so no
  // later edit can bring it back. The filter covers an edit already past that
  // check: it only lands while the photo is still the one read above.
  const replacesImage = imageChanged && currentImageKey !== null
  const updated = await db.collection('recipes').findOneAndUpdate(
    { ...recipeIdQuery(recipeId), recipeImage: recipe.recipeImage ?? null },
    {
      $set: update,
      ...(replacesImage && { $addToSet: { replacedImages: currentImageKey } }),
    },
    { returnDocument: 'after', projection: { replacedImages: 0 } }
  )
  // The recipe can be deleted between the ownership check and this update; don't
  // 200 with a null body (and don't file a report against a recipe that's gone).
  if (!updated) {
    const exists = await db
      .collection('recipes')
      .findOne(recipeIdQuery(recipeId), { projection: { _id: 1 } })
    if (!exists) return res.status(404).json({ error: 'Recipe not found' })
    return res.status(409).json({
      error: 'This recipe was just changed somewhere else. Please try saving again.',
      code: 'EDIT_CONFLICT',
    })
  }
  // An edit can change cuisine/diet/mealType (introduce a new value or drop the
  // last of an old one), so refresh the facets cache on the next load.
  facetsCache.invalidate()
  if (shouldHold) {
    const held = await holdRecipeForReview(db, { recipeId, title: body.title, verdict })
    if (held) updated.status = 'pending_review'
  }
  // After the hold, so a slow delete can't leave flagged content public.
  if (replacesImage) await deleteImageIfUnused(db, recipe)
  // The client puts this response straight into its recipe cache, so it carries
  // the same author handle and photo GET /getRecipe does (D7).
  res.json(await withAuthorIdentity(db, updated, req))
}))

// DELETE /deleteRecipe
router.delete('/deleteRecipe', verifyToken, asyncHandler(async (req, res) => {
  const db = getDB()
  const { recipeId } = req.query
  if (!recipeId) {
    return res.status(400).json({ error: 'recipeId is required' })
  }
  const uid = req.uid
  const recipe = await db.collection('recipes').findOne(recipeIdQuery(recipeId))
  if (!recipe) {
    return res.status(404).json({ error: 'Recipe not found' })
  }
  if (recipe.userId !== uid) {
    return res.status(403).json({ error: 'Forbidden' })
  }

  // Remove the recipe and every reference to it atomically: its ratings/
  // reviews, and the recipeId entry from any user's saved/made/created lists.
  // Shared with the delete-account cascade via teardownRecipeDocs so the two
  // paths can't drift.
  const session = getClient().startSession()
  try {
    await session.withTransaction(async () => {
      await teardownRecipeDocs(db, recipe, session)
    })
  } finally {
    await session.endSession()
  }

  // Deleting the last recipe of a cuisine/diet/mealType should drop its filter
  // chip; busting the cache makes the next load recompute without it.
  facetsCache.invalidate()

  // External side effect — runs after the transaction commits and never
  // fails the request (an orphaned image is preferable to a 500 here). Another
  // of the author's recipes can share the photo, so it stays while one does.
  await deleteImageIfUnused(db, recipe)

  res.json({ deleted: true })
}))

// PATCH /admin/recipes/:id/moderation — admin soft-hide / unhide.
// Bypasses the owner check (admin authority). Reversible: flips `status`
// between 'hidden' and 'active'.
router.patch('/admin/recipes/:id/moderation', verifyToken, requireAdmin, asyncHandler(async (req, res) => {
  const db = getDB()
  const recipeId = req.params.id
  const { status } = req.body
  if (status !== 'hidden' && status !== 'active') {
    return res.status(400).json({ error: "status must be 'hidden' or 'active'" })
  }
  const updated = await db.collection('recipes').findOneAndUpdate(
    recipeIdQuery(recipeId),
    {
      $set: {
        status,
        moderatedBy: req.uid,
        moderatedAt: new Date(),
      },
    },
    { returnDocument: 'after' }
  )
  if (!updated) return res.status(404).json({ error: 'Recipe not found' })
  await recordAudit(db, {
    action: status === 'hidden' ? 'recipe.hide' : 'recipe.unhide',
    actorUid: req.uid,
    targetType: 'recipe',
    targetId: updated._id,
    targetLabel: updated.title || null,
  })
  // Notify the owner on a takedown (background). Unhide is silent.
  if (status === 'hidden') notifyInBackground(notifyRecipeHidden(updated.userId, updated.title))
  res.json({ _id: updated._id, status: updated.status })
}))

// PATCH /admin/recipes/:id/approve — clear an AUTOMATED hold. An auto-held recipe
// sits at status 'pending_review' (owner-visible, withheld from public reads) with
// an OPEN system-filed automod report. Dismissing that report from the queue alone
// only flips the report and strands the recipe invisible forever; this is the path
// that actually publishes it. Restores the recipe to 'active' AND closes the open
// automod report(s) as 'dismissed' in one action.
//
// Ordering is deliberate (mirrors holdRecipeForReview's fail-safe reasoning): flip
// the recipe live FIRST, then close the report. If the second write fails the
// recipe is already public (the goal) and the report just stays open for a manual
// dismiss — strictly better than the reverse, which could re-strand a recipe that
// should be live. Only one audit row is written (recipe.approve, the human
// decision); the report's status flip records its own resolution.
router.patch('/admin/recipes/:id/approve', verifyToken, requireAdmin, asyncHandler(async (req, res) => {
  const db = getDB()
  const recipeId = req.params.id
  // restoreHeldRecipe scopes to held recipes only (status 'pending_review') and
  // writes the recipe.approve audit: a double-click is idempotent (a second call
  // finds nothing to flip → null → 409) and an approve can't clobber a
  // 'hidden'/'unpublished' state into 'active'. Shared with the report-close strand
  // guard so both paths clear a hold identically.
  const updated = await restoreHeldRecipe(db, recipeId, req.uid)
  if (!updated) {
    return res.status(409).json({ error: 'Recipe not found or not pending review' })
  }

  // Close the open automod report(s) for this recipe so the queue item resolves and
  // the autoFlagsDismissed metric counts it. holdRecipeForReview keeps at most one
  // open automod report per recipe, but updateMany is safe for 0..n.
  await db.collection('reports').updateMany(
    openAutomodReportQuery(recipeId),
    { $set: { status: 'dismissed', resolvedBy: req.uid, resolvedAt: new Date() } }
  )

  res.json({ _id: updated._id, status: updated.status })
}))

// PATCH /admin/recipes/:id/publish — admin de-publish / re-publish.
// Distinct from /moderation on purpose: this flips `status` between
// 'unpublished' and 'active' and stamps `publishUpdatedBy/At` (NOT `moderatedBy`)
// so an editorial de-publish never reads as a moderation takedown. Both states
// are filtered from public reads identically (util/moderation RECIPE_VISIBLE).
router.patch('/admin/recipes/:id/publish', verifyToken, requireAdmin, asyncHandler(async (req, res) => {
  const db = getDB()
  const recipeId = req.params.id
  const { published } = req.body
  if (typeof published !== 'boolean') {
    return res.status(400).json({ error: 'published must be a boolean' })
  }
  const updated = await db.collection('recipes').findOneAndUpdate(
    recipeIdQuery(recipeId),
    {
      $set: {
        status: published ? 'active' : 'unpublished',
        publishUpdatedBy: req.uid,
        publishUpdatedAt: new Date(),
      },
    },
    { returnDocument: 'after' }
  )
  if (!updated) return res.status(404).json({ error: 'Recipe not found' })
  await recordAudit(db, {
    action: published ? 'recipe.publish' : 'recipe.unpublish',
    actorUid: req.uid,
    targetType: 'recipe',
    targetId: updated._id,
    targetLabel: updated.title || null,
  })
  res.json({ _id: updated._id, status: updated.status })
}))

// PATCH /admin/recipes/:id/feature — admin curation. `featured` recipes are
// pinned to the front of the home trending row (see getTrendingRecipes).
router.patch('/admin/recipes/:id/feature', verifyToken, requireAdmin, asyncHandler(async (req, res) => {
  const db = getDB()
  const recipeId = req.params.id
  const { featured } = req.body
  if (typeof featured !== 'boolean') {
    return res.status(400).json({ error: 'featured must be a boolean' })
  }
  const updated = await db.collection('recipes').findOneAndUpdate(
    recipeIdQuery(recipeId),
    {
      $set: {
        featured,
        featuredBy: req.uid,
        featuredAt: new Date(),
      },
    },
    { returnDocument: 'after' }
  )
  if (!updated) return res.status(404).json({ error: 'Recipe not found' })
  await recordAudit(db, {
    action: featured ? 'recipe.feature' : 'recipe.unfeature',
    actorUid: req.uid,
    targetType: 'recipe',
    targetId: updated._id,
    targetLabel: updated.title || null,
  })
  res.json({ _id: updated._id, featured: updated.featured === true })
}))

// POST /recipes/:id/save
router.post('/recipes/:id/save', verifyToken, requireActive, asyncHandler(async (req, res) => {
  const db = getDB()
  const recipeId = req.params.id
  const idError = recipeIdError(recipeId)
  if (idError) {
    return res.status(400).json({ error: idError })
  }
  const uid = req.uid
  // Add the recipe to savedRecipes in ONE atomic conditional write, and bump
  // numTimesSaved only when that push actually landed. The old shape read the
  // user doc, checked `alreadySaved`, then pushed + $inc'd — a TOCTOU where two
  // concurrent saves (double-click, retried request) both passed the check and
  // double-pushed / double-counted the global save tally. savedRecipes entries
  // carry a dateSaved, so $addToSet can't dedup them the way madeRecipe does;
  // instead the filter requires the recipeId be ABSENT, which MongoDB re-checks
  // under the document write lock, so only one racing write can match. The
  // write result reports whether it landed (fresh user doc ⇒ upsert; new list
  // member ⇒ modifiedCount 1). upsertWithDupRetry covers the first-ever save
  // racing a concurrent insert of this user's doc (unique _id ⇒ E11000 ⇒ retry
  // as a plain update against the doc that now exists).
  // The filter also requires the list to be under its cap (D5), checked under
  // the same lock, so a full list refuses the push the same way.
  const addResult = await upsertWithDupRetry(
    db.collection('userRecipeData'),
    {
      _id: uid,
      'savedRecipes.recipeId': { $ne: recipeId },
      ...belowCap('savedRecipes', MAX_SAVED_RECIPES),
    },
    { $push: { savedRecipes: { recipeId, dateSaved: Date.now().toString() } } }
  )
  const newlySaved = addResult.upsertedCount > 0 || addResult.modifiedCount > 0
  if (!newlySaved) {
    const alreadySaved = await db
      .collection('userRecipeData')
      .findOne({ _id: uid, 'savedRecipes.recipeId': recipeId }, { projection: { _id: 1 } })
    if (!alreadySaved) {
      return res.status(409).json(listFullBody('saved recipes', MAX_SAVED_RECIPES))
    }
    return res.status(409).json({ error: 'Recipe already saved' })
  }
  await db.collection('recipes').updateOne(
    recipeIdQuery(recipeId),
    { $inc: { numTimesSaved: 1 } }
  )
  res.json({ saved: true })
}))

// GET /getSavedRecipe
router.get('/getSavedRecipe', verifyToken, asyncHandler(async (req, res) => {
  const db = getDB()
  const { recipeId } = req.query
  if (!recipeId) {
    return res.status(400).json({ error: 'recipeId is required' })
  }
  const uid = req.uid
  const userData = await db.collection('userRecipeData').findOne({ _id: uid })
  const match =
    userData?.savedRecipes?.find((entry) => entry.recipeId === recipeId) ?? null
  res.json(match)
}))

// GET /getSavedRecipeIds — just the current user's saved recipe ids, so a grid
// can resolve every card's saved state from one request instead of N.
router.get('/getSavedRecipeIds', verifyToken, asyncHandler(async (req, res) => {
  const db = getDB()
  const userData = await db
    .collection('userRecipeData')
    .findOne({ _id: req.uid }, { projection: { savedRecipes: 1 } })
  res.json((userData?.savedRecipes ?? []).map((e) => e.recipeId))
}))

// DELETE /recipes/:id/save
router.delete('/recipes/:id/save', verifyToken, requireActive, asyncHandler(async (req, res) => {
  const db = getDB()
  const recipeId = req.params.id
  if (!recipeId) {
    return res.status(400).json({ error: 'recipeId is required' })
  }
  const uid = req.uid
  // Remove the recipe from savedRecipes in ONE atomic conditional write, and
  // decrement numTimesSaved only when that pull actually removed an entry. This
  // mirrors the save route: the old read-check-then-write shape let two
  // concurrent unsaves both pass the `isSaved` check and both decrement, skewing
  // the global tally low (the $max floor stops it going negative but not the
  // over-decrement). Requiring the recipeId be PRESENT in the filter means only
  // one racing write matches — MongoDB re-checks it under the document write
  // lock — so modifiedCount reports whether this request is the one that removed
  // it. No upsert here: unsaving a recipe the user never saved is a 404, not a
  // doc to create.
  const pullResult = await db.collection('userRecipeData').updateOne(
    { _id: uid, 'savedRecipes.recipeId': recipeId },
    { $pull: { savedRecipes: { recipeId } } }
  )
  if (pullResult.modifiedCount === 0) {
    return res.status(404).json({ error: 'Recipe not in saved list' })
  }
  await db.collection('recipes').updateOne(
    recipeIdQuery(recipeId),
    [{ $set: { numTimesSaved: { $max: [{ $subtract: ['$numTimesSaved', 1] }, 0] } } }]
  )
  res.json({ unsaved: true })
}))

// POST /madeRecipe
router.post('/madeRecipe', verifyToken, requireActive, asyncHandler(async (req, res) => {
  const db = getDB()
  const { recipeId } = req.query
  const idError = recipeIdError(recipeId)
  if (idError) {
    return res.status(400).json({ error: idError })
  }
  const uid = req.uid
  // Record the made-recipe first and only bump the global counter when this is
  // the user's FIRST time marking it made. madeRecipes is a $addToSet, so a
  // repeat call is idempotent there — but the unconditional $inc let a single
  // account inflate numTimesMade arbitrarily by re-POSTing the same id. Mirror
  // the dedup the save route gets from its alreadySaved guard, off the atomic
  // write result (a fresh user doc shows as an upsert; a new set member as a
  // modifiedCount of 1) so there's no read-then-write race.
  //
  // The filter also requires the list to be under its cap (D5). A full list
  // makes the upsert try to insert a second doc with this _id; the retry turns
  // that into a plain update that matches nothing.
  const addResult = await upsertWithDupRetry(
    db.collection('userRecipeData'),
    { _id: uid, ...belowCap('madeRecipes', MAX_MADE_RECIPES) },
    { $addToSet: { madeRecipes: { recipeId } } }
  )
  if (addResult.matchedCount === 0 && addResult.upsertedCount === 0) {
    // Full. Marking a recipe that's already in the list is still a success.
    const alreadyMade = await db
      .collection('userRecipeData')
      .findOne({ _id: uid, 'madeRecipes.recipeId': recipeId }, { projection: { _id: 1 } })
    if (!alreadyMade) {
      return res.status(409).json(listFullBody('recipes marked as made', MAX_MADE_RECIPES))
    }
    return res.json({ made: true })
  }
  const newlyMade = addResult.upsertedCount > 0 || addResult.modifiedCount > 0
  if (newlyMade) {
    await db.collection('recipes').updateOne(
      recipeIdQuery(recipeId),
      { $inc: { numTimesMade: 1 } }
    )
  }
  res.json({ made: true })
}))

// GET /checkMadeRecipe
router.get('/checkMadeRecipe', verifyToken, asyncHandler(async (req, res) => {
  const db = getDB()
  const { recipeId } = req.query
  if (!recipeId) {
    return res.status(400).json({ error: 'recipeId is required' })
  }
  const uid = req.uid
  const userData = await db.collection('userRecipeData').findOne({ _id: uid })
  const made =
    userData?.madeRecipes?.some((entry) => entry.recipeId === recipeId) ?? false
  res.json({ made })
}))

module.exports = router
