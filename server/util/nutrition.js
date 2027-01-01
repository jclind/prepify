// A recipe's nutrition facts, worked out from USDA's food data (data/foods.json,
// built by scripts/buildFoodTable.js). No network, no keys.
//
// Each line is matched to a food and turned into grams. A line that can't be
// does not guess: it's left out of the totals and named in `missing`, so the
// page can say the facts are partial.

const { parse, isFreeIngredient, isNegligibleAmount } = require('@jclind/ingredient-parser')
const { nutrients: NUTRIENT_KEYS, foods } = require('../data/foods.json')
const { normalizeFoodName } = require('./foodName')

const FOOD_BY_NAME = new Map(foods.flatMap(food => food.names.map(name => [name, food])))

const LABELS = {
  ENERC_KCAL: ['Energy', 'kcal'],
  FAT: ['Total lipid (fat)', 'g'],
  FASAT: ['Fatty acids, total saturated', 'g'],
  CHOCDF: ['Carbohydrate, by difference', 'g'],
  FIBTG: ['Fiber, total dietary', 'g'],
  SUGAR: ['Sugars, total', 'g'],
  PROCNT: ['Protein', 'g'],
  CHOLE: ['Cholesterol', 'mg'],
  NA: ['Sodium, Na', 'mg'],
}

const MASS_GRAMS = {
  milligram: 0.001,
  gram: 1,
  kilogram: 1000,
  ounce: 28.349523125,
  pound: 453.59237,
}

// In US cups. The last group has no set size, so these are small guesses for
// amounts that hardly move the total.
const CUPS = {
  teaspoon: 1 / 48,
  tablespoon: 1 / 16,
  dessertspoon: 1 / 24,
  'fluid ounce': 1 / 8,
  cup: 1,
  pint: 2,
  quart: 4,
  gallon: 16,
  milliliter: 1 / 236.588,
  centiliter: 10 / 236.588,
  deciliter: 100 / 236.588,
  liter: 1000 / 236.588,
  pinch: 1 / 768,
  dash: 1 / 384,
  drop: 1 / 3072,
  splash: 1 / 48,
  squeeze: 1 / 48,
  drizzle: 1 / 48,
  handful: 1 / 4,
}

// Units that mean "one of them", so "2 stalks celery" is 2 celery.
const ONE_OF = new Set(['piece', 'stalk', 'rib', 'ear', 'bulb', 'knob', 'strip', 'cube', 'bay leaf'])

// Words that don't change which food it is by enough to matter. Anything that
// does ("dried", "cooked", "vegan", "almond") stays out, so "almond flour" can
// never fall back to flour.
const SMALL_WORDS = new Set(
  (
    'a of the fresh freshly organic natural pure good quality large medium small jumbo mini ripe firm tender ' +
    'boneless skinless trimmed lean raw uncooked plain unsalted salted unsweetened ' +
    'chopped diced sliced minced grated shredded crumbled crushed cubed peeled seeded pitted halved quartered torn ' +
    'julienned mashed melted softened thinly thickly finely coarsely roughly cold warm hot room temperature packed ' +
    'loosely heaping level extra thick thin cut long free range homemade leftover favorite your'
  ).split(' ')
)

// Dropped as phrases, since "salt" alone would turn garlic salt into garlic.
const SMALL_PHRASES = /\b(?:no salt added|no added salt|low sodium|reduced sodium|(?:\w+ )?inch piece)\b/g

const singular = name =>
  name.replace(/(?:(ie)s|(oe|sh|ch|ss|x)es|([^s])s)$/, (_, ies, es, s) => (ies ? 'y' : es ? es.replace(/^oe$/, 'o') : s))

function byName(name) {
  return FOOD_BY_NAME.get(name) ?? FOOD_BY_NAME.get(singular(name)) ?? FOOD_BY_NAME.get(`${name}s`)
}

function findFood({ name, descriptors = [], preparation = [] }) {
  // "olive oil or butter" is the first one; "tuna in water" is tuna.
  // "Vegetable or canola oil" has no first one, so the last is tried too.
  const [first, ...others] = name.split(/\s+or\s+/i)
  const full = normalizeFoodName(first)
  const short = full.replace(/ (?:with|in|for|from) .*$/, '')
  // The parser moves "dried" or "cooked" off the name. Where the table has that
  // form as its own food, it's the better match.
  const qualified = [...descriptors, ...preparation].map(word => `${normalizeFoodName(word)} ${short}`)
  for (const candidate of [...qualified, full, short, ...others.map(normalizeFoodName)]) {
    const food = byName(candidate)
    if (food) return food
  }
  const kept = short
    .replace(SMALL_PHRASES, ' ')
    .split(' ')
    .filter(word => word && !SMALL_WORDS.has(word))
  return kept.length ? byName(kept.join(' ')) : undefined
}

function measureGrams(quantity, unit, grams) {
  const name = unit?.name
  if (!name) return grams.each && quantity * grams.each
  // The edible share, for cuts weighed with their bones in.
  if (MASS_GRAMS[name]) return quantity * MASS_GRAMS[name] * (grams.yield ?? 1)
  if (grams[name]) return quantity * grams[name]
  if (CUPS[name]) return grams.cup && quantity * CUPS[name] * grams.cup
  if (ONE_OF.has(name)) return grams.each && quantity * grams.each
  return undefined
}

function lineGrams({ quantity, unit, containerSize, comment }, grams) {
  if (containerSize) {
    return measureGrams(quantity.value * containerSize.value, containerSize.unit, grams)
  }
  // "1 5-pound chicken" parses to one chicken with the size in its comment.
  const size = /^\d[\d\s./]*-(?:oz|ounces?|lbs?|pounds?|g|grams?|kg)\b/i.exec(comment ?? '')
  if (size && !(unit && (MASS_GRAMS[unit.name] || CUPS[unit.name]))) {
    const noted = parse(`${size[0].replace('-', ' ')} food`)
    if (noted.quantity.value && noted.unit) {
      return measureGrams(quantity.value * noted.quantity.value, noted.unit, grams)
    }
  }
  return measureGrams(quantity.value, unit, grams)
}

const round = n => Math.round(n * 100) / 100

/**
 * Totals for the whole recipe, in the shape recipes store, or null when fewer
 * than half the lines could be worked out.
 */
function computeNutrition(lines) {
  const totals = NUTRIENT_KEYS.map(() => 0)
  const missing = []
  for (const line of lines) {
    const parsed = parse(line)
    const { name } = parsed.ingredient
    // Water, and "salt to taste", add nothing and aren't missing either.
    if (
      isFreeIngredient(name) ||
      isNegligibleAmount(parsed.purpose, parsed.quantity.value, parsed.unit !== null)
    ) {
      continue
    }
    const food = findFood(parsed.ingredient)
    const grams = food && parsed.quantity.value != null ? lineGrams(parsed, food.grams) : undefined
    if (!Number.isFinite(grams) || grams < 0) {
      missing.push(name || line)
      continue
    }
    food.per100g.forEach((amount, i) => (totals[i] += (amount * grams) / 100))
  }
  if (missing.length * 2 > lines.length || !lines.length) return null
  return {
    source: 'USDA',
    calories: Math.round(totals[NUTRIENT_KEYS.indexOf('ENERC_KCAL')]),
    totalNutrients: Object.fromEntries(
      NUTRIENT_KEYS.map((key, i) => [
        key,
        { label: LABELS[key][0], quantity: round(totals[i]), unit: LABELS[key][1] },
      ])
    ),
    lines: lines.length,
    missing,
  }
}

module.exports = { computeNutrition, findFood, lineGrams }
