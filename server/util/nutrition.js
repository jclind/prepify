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

// Some foods are listed both with and without these, so they're the last to go:
// "cold unsalted butter" is unsalted butter before it's butter.
const TELLING_WORDS = new Set(['unsalted', 'salted', 'unsweetened', 'frozen', 'lean', 'ground'])

// These can change the numbers several times over, wherever the line puts them:
// "dried black beans", "rice (cooked)", "chicken, cooked and shredded".
const FORM_RE = /\b(dried|dry|raw|uncooked|cooked|canned)\b/g
// An instruction, not a form: the amount is what went into the pot.
const TO_COOK_RE = /\bcooked (?:according|per|as|to|until|following|al dente)\b.*/
// "93% lean", "93/7" and "93% lean/7% fat" all become the first.
const LEAN_RE = /\b(\d\d)(?:% lean(?:\/\d+% fat)?|\/\d\d?(?!\S))/
const SALT_RE = /\b(?:(?:low|lower|less|reduced) (sodium|salt)|no (?:salt added|added salt))\b/
const evenLabels = text =>
  text
    .replace(LEAN_RE, '$1% lean')
    .replace(SALT_RE, (_, low) => (low ? 'low sodium' : 'no salt added'))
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
  const words = name.split(' ')
  const without = drop => byName(words.filter(word => !drop(word)).join(' '))
  return (
    byName(name) ??
    without(word => SMALL_WORDS.has(word) && !TELLING_WORDS.has(word)) ??
    without(word => SMALL_WORDS.has(word))
  )
}

// The same food in another form. Any of its names will do, so "garbanzo beans"
// finds "dried chickpeas".
function inForm(form, name, food) {
  if (/raw/.test(form) && food && foodIsIn(form, food)) return food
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
    const full = evenLabels(normalizeFoodName(choice))
    return [full, full.replace(/ (?:with|in|for|from) .*$/, '')]
  })
  const notes = evenLabels(normalizeFoodName([...preparation, comment ?? ''].join(' '))).replace(TO_COOK_RE, '').trim()
  // A label in the notes, as in "ground beef (93% lean)", belongs to the name. If
  // the table doesn't have it, the plain food would be a guess.
  const label = /\d\d% lean|low sodium|no salt added/.exec(notes)?.[0]

  for (const choice of choices) {
    // A name the table has as written settles it: "dry white wine", "ears of corn".
    const exact =
      (unit && byName(`${unit.name} of ${choice}`)) ??
      (label && byName(`${label} ${choice.replace(/^(?:extra )?lean /, '')}`)) ??
      descriptors.map(word => byName(`${normalizeFoodName(word)} ${choice}`)).find(Boolean)
    if (exact) return exact
    if (label) continue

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
      // A can of corn is canned corn, if the table has both, and "couscous
      // (cooked)" is cooked couscous or nothing. A longer note, like "cooked and
      // drained", can also say what to do with the food, so its own entry stands.
      const noted = notes.match(FORM_RE)?.[0]
      const form = unit?.name === 'can' ? 'canned' : noted
      const canStay = unit?.name === 'can' || (noted === 'cooked' && notes !== 'cooked')
      if (form) food = inForm(form, bare, food) ?? (canStay ? food : undefined)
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

// A weight given beside the amount: "2 salmon fillets (4 oz each)", "1 5-pound
// chicken", "3 potatoes (1 pound)", "1 cup (225g) ground beef".
const NOTED_WEIGHT_RE =
  /((?:\d+(?:\.\d+)?|\.\d+)(?:[\s-]\d+\/\d+|\/\d+)?)(\s*-?\s*)(oz|ounces?|lbs?|pounds?|g|grams?|kg)\b\s*(each|apiece|total)?/i
// "Cut into 1-ounce pieces" is about the pieces.
const PIECES_RE = /\b(?:in|into)\b.*/i

function notedGrams(quantity, unit, comment, grams) {
  const noted = NOTED_WEIGHT_RE.exec((comment ?? '').replace(PIECES_RE, ''))
  if (!noted) return undefined
  const [, amount, gap, massUnit, word = ''] = noted
  const parsed = parse(`${amount.replace('-', ' ').replace(/^\./, '0.')} ${massUnit} food`)
  if (!parsed.quantity.value || !parsed.unit) return undefined
  const weight = measureGrams(parsed.quantity.value, parsed.unit, grams)
  if (/total/i.test(word)) return weight
  if (/each|apiece/i.test(word)) return quantity * weight
  if (CUPS[unit?.name]) return weight
  if (gap.includes('-')) return quantity * weight
  if (!grams.each) return weight
  // It doesn't say, so take the reading nearer the food's usual size.
  const off = each => Math.abs(Math.log(each / grams.each))
  return off(weight) <= off(weight / quantity) ? quantity * weight : weight
}

function lineGrams({ quantity, unit: givenUnit, containerSize, comment }, grams) {
  const unit = asCan(givenUnit)
  if (containerSize) {
    const whole = measureGrams(quantity.value * containerSize.value, containerSize.unit, grams)
    return whole * (MASS_GRAMS[containerSize.unit.name] ? grams.net ?? 1 : 1)
  }
  if (MASS_GRAMS[unit?.name]) return measureGrams(quantity.value, unit, grams)
  return notedGrams(quantity.value, unit, comment, grams) ?? measureGrams(quantity.value, unit, grams)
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
