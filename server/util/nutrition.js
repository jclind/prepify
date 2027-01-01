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
// does ("vegan", "almond", "low sodium") stays out, so "almond flour" can never
// fall back to flour.
const SMALL_WORDS = new Set(
  (
    'a of the fresh freshly organic natural pure good quality large medium small jumbo mini ripe firm tender ' +
    'boneless skinless trimmed lean plain unsalted salted unsweetened frozen toasted ground ' +
    'chopped diced sliced minced grated shredded crumbled crushed cubed peeled seeded pitted halved quartered torn ' +
    'julienned mashed melted softened thinly thickly finely coarsely roughly cold warm hot room temperature packed ' +
    'loosely heaping level extra thick thin cut long free range homemade leftover favorite your inch piece'
  ).split(' ')
)

// These can change the numbers several times over, wherever the line puts them:
// "dried black beans", "rice (cooked)", "chicken, cooked and shredded".
const FORM_RE = /\b(dried|dry|raw|uncooked|cooked|canned)\b/g
// An instruction, not a form: the amount is what went into the pot.
const TO_COOK_RE = /\bcooked (?:according|per|as|to|until|following|al dente)\b.*/
const LEAN_RE = /\b\d\d(?:% lean|\/\d\d?)(?!\S)/
const IS_CANNED = /\bcanned\b/
const IS_COOKED = /\b(?:cooked|roasted|boiled|baked)\b/
// Sold dry, so "dry" and "raw" say nothing new about them.
const SOLD_DRY =
  /^(?:Beans|Lentils|Chickpeas|Peas, green, split|Rice|Wild rice|Noodles|Pasta|Quinoa|Couscous|Bulgur|Barley|Cereals|Spices|Bread, crumbs|Leavening)/

function foodIsIn(form, { usda }) {
  const canned = IS_CANNED.test(usda)
  const cooked = IS_COOKED.test(usda)
  if (form === 'canned') return canned
  if (form === 'cooked') return cooked
  if (form === 'raw' || form === 'uncooked') return !canned && !cooked
  return !canned && !cooked && SOLD_DRY.test(usda)
}

const singular = name =>
  name.replace(/(?:(ie)s|(oe|sh|ch|ss|x)es|([^s])s)$/, (_, ies, es, s) => (ies ? 'y' : es ? es.replace(/^oe$/, 'o') : s))

function byName(name) {
  return FOOD_BY_NAME.get(name) ?? FOOD_BY_NAME.get(singular(name)) ?? FOOD_BY_NAME.get(`${name}s`)
}

// The food for a plain name, then with the small words dropped.
function byLooseName(name) {
  const kept = name.split(' ').filter(word => !SMALL_WORDS.has(word))
  return byName(name) ?? (kept.length ? byName(kept.join(' ')) : undefined)
}

// The same food in another form. Any of its names will do, so "garbanzo beans"
// finds "dried chickpeas".
function inForm(form, name, food) {
  const words = { dry: ['dry', 'dried'], dried: ['dried', 'dry'], raw: ['raw', 'dried'], uncooked: ['uncooked', 'dried'] }
  for (const word of words[form] ?? [form]) {
    for (const known of [name, ...(food?.names ?? [])]) {
      const found = byName(`${word} ${known}`)
      if (found) return found
    }
  }
  return food && foodIsIn(form, food) ? food : undefined
}

// A tin is a can. The table only has cans.
const asCan = unit => (unit?.name === 'tin' ? { ...unit, name: 'can' } : unit)

function findFood({ ingredient, unit: givenUnit, comment }) {
  const unit = asCan(givenUnit)
  const { name, descriptors = [], preparation = [] } = ingredient
  // "Tuna in water" is a food of its own, "peanut butter with honey" isn't.
  // "Olive oil or butter" is the first one. "Vegetable or canola oil" has no
  // first one, so the last is tried too.
  const choices = name.split(/\s+or\s+/i).flatMap(choice => {
    const full = normalizeFoodName(choice)
    return [full, full.replace(/ (?:with|in|for|from) .*$/, '')]
  })
  const notes = normalizeFoodName([...preparation, comment ?? ''].join(' ')).replace(TO_COOK_RE, '')
  const lean = LEAN_RE.exec(notes)?.[0]

  for (const choice of choices) {
    // A name the table has as written settles it: "dry white wine", "ears of corn".
    const exact =
      (unit && byName(`${unit.name} of ${choice}`)) ??
      (lean && byName(`${lean} ${choice}`)) ??
      descriptors.map(word => byName(`${normalizeFoodName(word)} ${choice}`)).find(Boolean)
    if (exact) return exact
    // A leanness the table doesn't have would be a guess.
    if (lean && /^ground /.test(choice)) continue

    const forms = descriptors.map(normalizeFoodName).join(' ').match(FORM_RE) ?? []
    let food = byName(choice)
    let bare = choice
    if (!food) {
      forms.push(...(choice.match(FORM_RE) ?? []))
      bare = choice.replace(FORM_RE, ' ').replace(/\s+/g, ' ').trim()
      food = byLooseName(bare)
    }
    if (forms.length) {
      food = inForm(forms[0], bare, food)
    } else if (food) {
      // A can of corn is canned corn, and "rice (cooked)" is cooked rice, if the
      // table has both. If not, a note like "cooked and drained" says what to do
      // with the food, so its own entry stands.
      const noted = unit?.name === 'can' ? 'canned' : notes.match(FORM_RE)?.[0]
      if (noted) food = inForm(noted, bare, food) ?? food
    }
    if (food) return food
  }
  return undefined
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

// A weight given beside a count: "2 salmon fillets (4 oz each)", "1 5-pound
// chicken", "3 potatoes (1 pound)".
const NOTED_WEIGHT_RE = /(\d[\d\s./]*)(-?)\s*(oz|ounces?|lbs?|pounds?|g|grams?|kg)\b\s*(each|apiece|total)?/i

function notedGrams(quantity, comment, grams) {
  const noted = NOTED_WEIGHT_RE.exec(comment ?? '')
  if (!noted) return undefined
  const [, amount, hyphen, unit, word = ''] = noted
  const parsed = parse(`${amount.trim()} ${unit} food`)
  if (!parsed.quantity.value || !parsed.unit) return undefined
  const one = measureGrams(parsed.quantity.value, parsed.unit, grams)
  const isEach = /each|apiece/i.test(word) || (hyphen && !/total/i.test(word))
  if (isEach) return quantity * one
  if (/total/i.test(word) || !grams.each) return one
  // It doesn't say, so take the reading nearer the food's usual size.
  const off = each => Math.abs(Math.log(each / grams.each))
  return off(one) <= off(one / quantity) ? quantity * one : one
}

function lineGrams({ quantity, unit: givenUnit, containerSize, comment }, grams) {
  const unit = asCan(givenUnit)
  if (containerSize) {
    return measureGrams(quantity.value * containerSize.value, containerSize.unit, grams)
  }
  const measured = unit && (MASS_GRAMS[unit.name] || CUPS[unit.name])
  return (
    (measured ? undefined : notedGrams(quantity.value, comment, grams)) ??
    measureGrams(quantity.value, unit, grams)
  )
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
    const food = findFood(parsed)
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
