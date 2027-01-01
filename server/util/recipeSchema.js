// The nested shape of a recipe or draft body: ingredient and instruction rows,
// nutritionData, and the tag fields. Like pickFields does for top-level keys,
// unknown nested keys are dropped. A wrong type, an over-long string, a tag
// outside the lists in recipeTags.js, or an ingredient image off Spoonacular's
// CDN is rejected. Length caps that recipeLimits.js already owns (title,
// description, the typed ingredient line, instruction text) stay there.
const { CUISINES, MEAL_TYPES, DIET_LABELS } = require('./recipeTags')
const { isPriceCents } = require('./ingredientPrice')
const { MAX_INGREDIENTS } = require('./recipeLimits')

// Section labels share the instruction cap: the instruction label box allows
// 1000 characters, and a lower server cap would fail draft autosaves silently.
const LABEL_MAX_LENGTH = 1000 // ingredient and instruction section labels
const PARSED_TEXT_MAX_LENGTH = 200 // parsed name and comment, cut from a 200-char line
const UNIT_MAX_LENGTH = 50
const ROW_ID_MAX_LENGTH = 100 // the client sends a 36-char uuid
const MAX_LIST_ITEMS = 100 // possibleUnits, nutrition label lists, nutrient maps
// Nutrient codes like FAT or CHOCDF.net. A leading letter also keeps out __proto__.
const NUTRIENT_KEY = /^[A-Za-z][A-Za-z0-9_.]{0,39}$/

class ShapeError extends Error {}
const fail = (message) => {
  throw new ShapeError(message)
}
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

// Checkers take a value and return it (or a cleaned copy), or throw.
const text = (max, label, nullable = false) => (v) => {
  if (v === null && nullable) return v
  if (typeof v !== 'string') fail(`${label} must be text`)
  if (v.length > max) fail(`${label} cannot exceed ${max} characters`)
  return v
}
const num = (label) => (v) => {
  if (v === null) return v
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(`${label} must be a number`)
  return v
}
// A nutrition figure shown on the page. The cap is far above any recipe's sodium.
const amount = (label) => (v) => {
  if (v === null) return v
  if (typeof v !== 'number' || !(v >= 0 && v <= 1e7)) fail(`${label} must be a number from 0 to 10000000`)
  return v
}
const lineCount = (label) => (v) => {
  if (!Number.isInteger(v) || v < 0 || v > MAX_INGREDIENTS) fail(`${label} must be a count of ingredients`)
  return v
}
const oneOf = (list, label) => (v) => {
  if (!list.includes(v)) fail(`${label} must be one of the listed options`)
  return v
}
const list = (item, label, max = MAX_LIST_ITEMS) => (v) => {
  if (!Array.isArray(v)) fail(`${label} must be a list`)
  if (v.length > max) fail(`${label} cannot have more than ${max} items`)
  return v.map(item)
}
const tagList = (allowed, label) => (v) => {
  if (v === null) return v
  const tags = list(oneOf(allowed, label), label, allowed.length)(v)
  if (new Set(tags).size !== tags.length) fail(`${label} cannot repeat a value`)
  return tags
}
// Copy the keys of `spec` present in `src`, each through its checker.
const shape = (spec, label, nullable = false) => (src) => {
  if (src === null && nullable) return src
  if (!isPlainObject(src)) fail(`${label} must be an object`)
  const out = {}
  for (const [key, check] of Object.entries(spec)) {
    if (key in src) out[key] = check(src[key])
  }
  return out
}

// The enrichment route (routes/ingredients.js) only returns Spoonacular CDN
// images: img.spoonacular.com/ingredients_<size>/<file>, or the older
// spoonacular.com/cdn/ingredients_ form the parser emits before the rewrite.
function ingredientImage(v) {
  text(300, 'An ingredient image')(v)
  let url
  try {
    url = new URL(v)
  } catch {
    fail('An ingredient image must be a Spoonacular image URL')
  }
  const ok =
    url.protocol === 'https:' &&
    !url.port && !url.username && !url.password && !url.search && !url.hash &&
    ((url.hostname === 'img.spoonacular.com' && url.pathname.startsWith('/ingredients_')) ||
      (url.hostname === 'spoonacular.com' && url.pathname.startsWith('/cdn/ingredients_')))
  if (!ok) fail('An ingredient image must be a Spoonacular image URL')
  return v
}

const parsedText = (label) => text(PARSED_TEXT_MAX_LENGTH, label, true)
const unitText = text(UNIT_MAX_LENGTH, 'An ingredient unit', true)
const PARSED_INGREDIENT = shape(
  {
    quantity: num('An ingredient quantity'),
    minQty: num('An ingredient quantity'),
    maxQty: num('An ingredient quantity'),
    unit: unitText,
    unitPlural: unitText,
    symbol: unitText,
    ingredient: parsedText('An ingredient name'),
    // Its length cap is validateRecipeBounds' INGREDIENT_MAX_LENGTH.
    originalIngredientString: text(Infinity, 'An ingredient'),
    comment: parsedText('An ingredient comment'),
  },
  'An ingredient'
)
const priceConfidence = oneOf(['high', 'low'], 'An ingredient price confidence')
// The parser's price for a row whose author typed their own. The edit form puts
// it back when the author clears theirs. Nothing here counts it toward a total.
const PRICE_ESTIMATE = shape(
  {
    totalPriceUSACents: (v) => {
      if (!isPriceCents(v)) fail('An ingredient price estimate must be a number of $0 or more')
      return v
    },
    priceBasis: oneOf(['gram', 'unit-estimate', 'free'], 'An ingredient price estimate basis'),
    priceConfidence,
  },
  'An ingredient price estimate'
)
// What routes/ingredients.js mapIngredientData returns, plus an author price.
const INGREDIENT_DATA_FIELDS = shape(
  {
    name: text(PARSED_TEXT_MAX_LENGTH, 'An ingredient name'),
    imagePath: ingredientImage,
    // Range checked by validateRecipeBounds.
    totalPriceUSACents: num('An ingredient price'),
    priceBasis: oneOf(['gram', 'unit-estimate', 'free', 'author'], 'An ingredient price basis'),
    priceConfidence,
    estimate: PRICE_ESTIMATE,
    possibleUnits: list(text(UNIT_MAX_LENGTH, 'An ingredient unit'), 'Possible units'),
    category: text(PARSED_TEXT_MAX_LENGTH, 'An ingredient category'),
  },
  'Ingredient data',
  true
)
// An estimate is kept only beside an author price, and only with a price in it.
const INGREDIENT_DATA = (v) => {
  const data = INGREDIENT_DATA_FIELDS(v)
  if (!data?.estimate) return data
  const { estimate, ...rest } = data
  const isAuthorPriced = data.priceBasis === 'author' && isPriceCents(data.totalPriceUSACents)
  const isKept = isAuthorPriced && 'totalPriceUSACents' in estimate
  return isKept ? data : rest
}
// A failed lookup the author kept (src/api/recipes.ts getIngredientData).
const ROW_ERROR = shape(
  { message: text(300, 'An ingredient error'), code: text(UNIT_MAX_LENGTH, 'An ingredient error'), retryAt: num('An ingredient error') },
  'An ingredient error',
  true
)
const rowId = text(ROW_ID_MAX_LENGTH, 'A row id')
const sectionLabel = text(LABEL_MAX_LENGTH, 'A section label')

function ingredientRow(row) {
  if (!isPlainObject(row)) fail('Each ingredient must be an object')
  if ('parsedIngredient' in row) {
    return shape(
      { id: rowId, parsedIngredient: PARSED_INGREDIENT, ingredientData: INGREDIENT_DATA, error: ROW_ERROR },
      'An ingredient'
    )(row)
  }
  if ('label' in row) return shape({ id: rowId, label: sectionLabel }, 'A section label')(row)
  fail('Each ingredient must be an ingredient line or a section label')
}

function instructionRow(row) {
  if (!isPlainObject(row)) fail('Each instruction must be an object')
  if ('content' in row) {
    // Text length is validateRecipeBounds' INSTRUCTION_MAX_LENGTH.
    return shape({ id: rowId, content: text(Infinity, 'An instruction'), index: num('A step number') }, 'An instruction')(row)
  }
  if ('label' in row) return shape({ id: rowId, label: sectionLabel }, 'A section label')(row)
  fail('Each instruction must be a step or a section label')
}

// Nutrition facts, from util/nutrition.js. The keys up to totalNutrientsKCal that
// it doesn't send are from Edamam, which recipes saved before 2027 may still have.
function nutrientMap(label) {
  const entry = shape({ label: text(100, label), quantity: amount(label), unit: text(20, label) }, label)
  return (v) => {
    if (!isPlainObject(v)) fail(`${label} must be an object`)
    const keys = Object.keys(v)
    if (keys.length > MAX_LIST_ITEMS) fail(`${label} cannot have more than ${MAX_LIST_ITEMS} items`)
    const out = {}
    for (const key of keys) {
      if (!NUTRIENT_KEY.test(key)) fail(`${label} has an invalid key`)
      out[key] = entry(v[key])
    }
    return out
  }
}
const oldLabels = list(text(UNIT_MAX_LENGTH, 'A nutrition label'), 'Nutrition labels')
const NUTRITION_DATA = shape(
  {
    uri: text(300, 'Nutrition data uri'),
    yield: num('Nutrition yield'),
    calories: amount('Calories'),
    totalWeight: num('Nutrition total weight'),
    dietLabels: oldLabels,
    healthLabels: oldLabels,
    cautions: oldLabels,
    totalNutrients: nutrientMap('Nutrients'),
    totalDaily: nutrientMap('Nutrients'),
    totalNutrientsKCal: nutrientMap('Nutrients'),
    // Where the numbers come from, and how many of the recipe's lines they count.
    source: oneOf(['USDA'], 'Nutrition source'),
    lines: lineCount('Nutrition lines'),
    counted: lineCount('Nutrition lines counted'),
    // Set by the client when an ingredient edit kept these facts because the
    // fresh lookup failed, so its next edit looks them up again (DV-20).
    outdated: (v) => {
      if (v !== true) fail('Nutrition outdated must be true when present')
      return v
    },
  },
  'Nutrition data',
  true
)

const stringField = (label) => (v) => {
  if (v !== null && typeof v !== 'string') fail(`${label} must be text`)
  return v
}
const rows = (row, label) => (v) => (v === null ? v : list(row, label, Infinity)(v))

// Top-level fields with a nested shape or a type to check. Counts are
// validateRecipeBounds' job, so `rows` puts no cap on length here.
const FIELDS = {
  title: stringField('Title'),
  description: stringField('Description'),
  cuisine: (v) => (v === null || v === '' ? v : oneOf(CUISINES, 'Cuisine')(v)),
  mealTypes: tagList(MEAL_TYPES, 'Meal types'),
  nutritionLabels: tagList(DIET_LABELS, 'Diet labels'),
  ingredients: rows(ingredientRow, 'Ingredients'),
  instructions: rows(instructionRow, 'Instructions'),
  nutritionData: NUTRITION_DATA,
}

// Checks the fields of `body` listed above that the route stores (`stored`,
// default all) and replaces each with its cleaned copy, so pickFields keeps
// only known nested keys. Returns an error string for a 400, or null. Run it
// before anything that walks the ingredient rows.
function validateRecipeShape(body, stored = Object.keys(FIELDS)) {
  try {
    for (const [field, check] of Object.entries(FIELDS)) {
      if (stored.includes(field) && field in body) body[field] = check(body[field])
    }
    return null
  } catch (err) {
    if (err instanceof ShapeError) return err.message
    throw err
  }
}

module.exports = { validateRecipeShape }
