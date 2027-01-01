// A recipe's nutrition facts, worked out from USDA's food data (data/foods.json,
// built by scripts/buildFoodTable.js). No network, no keys.
//
// Each line is matched to a food and turned into grams. A line that can't be
// does not guess: it's left out of the totals and named in `missing`, so the
// page can say the facts are partial.

const { parse, isFreeIngredient } = require('@jclind/ingredient-parser')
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
    'a of the fresh freshly organic natural pure good quality large medium ripe firm tender ' +
    'boneless skinless trimmed lean plain salted frozen toasted ' +
    'chopped diced sliced minced grated shredded crumbled crushed cubed peeled seeded pitted halved quartered torn ' +
    'julienned melted softened thinly thickly finely coarsely roughly cold warm hot room temperature packed ' +
    'loosely heaping level extra thick thin cut long free range homemade favorite your inch piece'
  ).split(' ')
)

// These can change the numbers several times over, wherever the line puts them:
// "dried black beans", "rice (cooked)", "chicken, cooked and shredded".
const FORM_RE = /\b(dried|dry|raw|uncooked|cooked|canned)\b/g
// Instructions, not a form: the amount is what went into the pot, or the food
// was only wet.
const TO_DO_RE = /\bcooked (?:according|per|as|to|until|following|al dente)\b.*|\b(?:squeezed|patted|pat|wiped|drained) dry\b/g
// "For the sauce" isn't part of the food. A packing oil or syrup is, and so is
// anything added "with", so those have to be in the table as written.
const ENDING_RE = / (?:in(?! .*\b(?:oil|syrup)\b)|for|from) .*$/
// Notes that name a different food: "bread crumbs, panko", "chocolate chips, white".
const KIND_RE = /\b(?:fresh|frozen|panko|white|dark|smoked)\b/
// "93% lean", "93/7" and "93% lean/7% fat" all become the first.
const LEAN_RE = /\b(\d\d)(?:% lean(?:\/\d+% fat)?|\/\d\d?(?!\S))/
const SALT_RE = /\b(?:(low|lower|less) (?:sodium|salt)|(reduced) (?:sodium|salt)|no (?:salt added|added salt))\b/
// What a note can say about the food itself: "mayonnaise, light", "butter,
// unsalted", "chicken thighs, bone-in, skin-on". Each is tried in turn.
const LABELS_IN_NOTES = [
  [/\b\d\d% lean\b/, label => [label]],
  [/\blow sodium\b/, () => ['low sodium']],
  [/\breduced sodium\b/, () => ['reduced sodium']],
  [/\bno salt added\b|\bunsalted\b/, () => ['no salt added', 'unsalted']],
  [/\b(?:low ?fat|reduced fat|lite)\b|\blight\b(?! (?:brown|golden|green))/, () => ['light', 'low fat']],
  [/\b(?:non ?fat|fat free)\b|\bskim\b|(?:^| )0%/, () => ['nonfat', 'skim']],
  [/(?:^| )[12]%(?! lean)/, label => [label.trim()]],
  [/\bunsweetened\b/, () => ['unsweetened']],
  [/\bsweetened\b/, () => ['sweetened']],
  [/\bbone in\b|\bskin on\b|\bwith (?:skin|bones?)\b/, () => ['bone in']],
  [/\bvegan\b|\bsugar free\b/, label => [label]],
]
const labelsIn = notes => {
  for (const [pattern, names] of LABELS_IN_NOTES) {
    const found = pattern.exec(notes)
    if (found) return names(found[0])
  }
  return undefined
}
const evenLabels = text =>
  text
    .replace(LEAN_RE, '$1% lean')
    .replace(SALT_RE, (_, low, reduced) =>
      low ? 'low sodium' : reduced ? 'reduced sodium' : 'no salt added'
    )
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

// The food for a plain name, or for the name with as few small words dropped as
// it takes, so "warm mashed potatoes" is mashed potatoes and not potatoes.
function byLooseName(name) {
  const words = name.split(' ')
  const small = words.flatMap((word, i) => (SMALL_WORDS.has(word) ? [i] : [])).slice(0, 8)
  const sets = Array.from({ length: 2 ** small.length }, (_, bits) => small.filter((_i, n) => bits & (2 ** n)))
  for (const dropped of sets.sort((a, b) => a.length - b.length)) {
    const food = byName(words.filter((_word, i) => !dropped.includes(i)).join(' '))
    if (food) return food
  }
  return undefined
}

const withoutSmallWords = name => name.split(' ').filter(word => !SMALL_WORDS.has(word)).join(' ')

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

// "Chicken or vegetable broth" is a broth, so the last word goes with the first
// option too. When that isn't in the table, as in "walnut or pecan oil", only the
// full second option is safe, since the first word alone is a nut. "Olive oil or
// butter" is simply the first.
const SHARED_NOUN_RE = / (?:oil|butter|broth|stock|sauce|vinegar|juice|flour|milk|cheese|powder|syrup)$/
function orderedChoices([first, ...others]) {
  const last = others[others.length - 1]
  if (!last?.includes(' ')) return [first, ...others]
  const shared = `${first} ${last.split(' ').pop()}`
  if (byName(shared)) return [shared]
  return SHARED_NOUN_RE.test(last) && !first.includes(' ') ? [last] : [first, ...others]
}

const DRAINED_RE = /\b(?:drained|rinsed)\b/i
// "Undrained", "not rinsed or drained", or only "not rinsed". "Drained, not
// rinsed" is still drained.
const NOT_DRAINED_RE = /\bun-?drained\b|\b(?:not|neither)\b[^,;]*\bdrained\b|^(?!.*\bdrained\b).*\b(?:not |un-?)rinsed\b/i

// The beans without the can's liquid, which holds much of the salt. "15 oz black
// beans, drained" could be either weight, so it's left alone. "240 g drained
// chickpeas" couldn't.
function withoutLiquid(food, { ingredient, unit, containerSize, comment }) {
  const text = [ingredient.name, ...(ingredient.preparation ?? []), comment].join(' ')
  const weighed = MASS_GRAMS[unit?.name] && !containerSize && !DRAINED_RE.test(ingredient.name)
  if (!food || weighed || !DRAINED_RE.test(text) || NOT_DRAINED_RE.test(text)) return food
  return byName(`drained ${food.names[0]}`) ?? food
}

// The table's weight for a bone-in cut doesn't fit a boneless one.
function findFood(parsed) {
  const food = withoutLiquid(matchFood(parsed), parsed)
  const { name, descriptors = [], preparation = [] } = parsed.ingredient
  const boneless = /\bboneless\b/i.test([name, ...descriptors, ...preparation, parsed.comment].join(' '))
  // A can's weight of dry lentils is five times a can of lentils.
  const inCan = asCan(parsed.unit)?.name === 'can'
  if (food && inCan && parsed.containerSize && !food.grams.can && !IS_CANNED.test(food.usda)) return undefined
  return food?.grams.yield && boneless ? undefined : food
}

function matchFood({ ingredient, unit: givenUnit, containerSize, comment }) {
  const unit = asCan(givenUnit)
  const { name, descriptors = [], preparation = [] } = ingredient
  const options = name.split(/\s+or\s+/i).map(option =>
    evenLabels(normalizeFoodName(option))
      .replace(/^(.*) with (?:skin|bones?)$/, 'bone in $1')
      .replace(/ in .* oil$/, ' in oil')
      .replace(/(?:^| )(?:drained|rinsed)(?:(?: and| &)? (?:drained|rinsed))?(?= |$)/, '')
      .trim()
  )
  const choices = orderedChoices(options).flatMap(choice => [choice, choice.replace(ENDING_RE, '')])
  const notes = evenLabels(normalizeFoodName([...preparation, comment ?? ''].join(' '))).replace(TO_DO_RE, '').trim()
  const labels = labelsIn(notes)
  const noted = notes.match(FORM_RE)?.[0]
  const kind = KIND_RE.exec(notes)?.[0]
  // Cooked is how it's measured only for a volume, "1 cup rice, cooked", or when
  // the line says so, "100 g rice (cooked weight)".
  const measuredCooked =
    (CUPS[unit?.name] !== undefined && !containerSize) || /\bcooked weight\b|\bweighed cooked\b/.test(notes)

  for (const choice of choices) {
    // A name the table has as written settles it: "dry white wine", "ears of corn".
    const exact =
      (unit && byName(`${unit.name} of ${choice}`)) ??
      labels?.map(label => byName(`${label} ${choice.replace(/^(?:extra )?lean /, '')}`)).find(Boolean) ??
      descriptors
        .flatMap(word => [choice, withoutSmallWords(choice)].map(food => byName(`${normalizeFoodName(word)} ${food}`)))
        .find(Boolean) ??
      (kind && byName(`${kind} ${choice}`))
    if (exact) {
      const fits = !noted || foodIsIn(noted, exact) || (noted === 'cooked' && !measuredCooked)
      return fits ? exact : undefined
    }
    // The plain food would be a guess.
    if (labels) continue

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
      if (unit?.name === 'can') {
        // A can of corn is canned corn, if the table has both.
        food = inForm('canned', bare, food) ?? food
      } else if (noted === 'cooked' && !measuredCooked) {
        // "1 pound spaghetti, cooked and drained" is weighed as it was bought.
        // "6 slices bacon, cooked" are counted, and cooked ones weigh their own.
        const cooked = inForm(noted, bare, food)
        if (!containerSize && cooked?.grams[unit?.name ?? 'each']) food = cooked
      } else if (noted) {
        // "1 cup rice, cooked" is measured cooked, so it's cooked rice or nothing.
        food = inForm(noted, bare, food)
      }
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
// "Cut into 1-ounce pieces" is about the pieces, "from a 1 lb block" the block.
const NOT_AMOUNT_RE = /\b(?:in|into|from|of)\b.*/i

function notedGrams(quantity, unit, comment, grams) {
  const noted = NOTED_WEIGHT_RE.exec((comment ?? '').replace(NOT_AMOUNT_RE, ''))
  if (!noted) return undefined
  const [, amount, gap, massUnit, word = ''] = noted
  const parsed = parse(`${amount.replace('-', ' ').replace(/^\./, '0.')} ${massUnit} food`)
  if (!parsed.quantity.value || !parsed.unit) return undefined
  // A can's label counts the liquid, and USDA's drained foods don't.
  const isDrainedWeight = /\d\s*(?:g|grams?|oz|ounces?|lbs?|pounds?) drained\b|\bdrained weight\b/i.test(comment)
  const share = unit?.name === 'can' && !isDrainedWeight ? grams.net ?? 1 : 1
  const weight = measureGrams(parsed.quantity.value, parsed.unit, grams) * share
  if (/total/i.test(word)) return weight
  if (/each|apiece/i.test(word)) return quantity * weight
  if (CUPS[unit?.name]) return weight
  if (gap.includes('-')) return quantity * weight
  const usual = grams[unit?.name ?? 'each'] ?? grams.each
  if (!usual) return weight
  // It doesn't say, so take the reading nearer the food's usual size.
  const off = each => Math.abs(Math.log(each / usual))
  return off(weight) <= off(weight / quantity) ? quantity * weight : weight
}

function lineGrams({ quantity, unit: givenUnit, containerSize, comment }, grams) {
  const unit = asCan(givenUnit)
  if (containerSize) {
    const whole = measureGrams(quantity.value * containerSize.value, containerSize.unit, grams)
    const hasLiquid = MASS_GRAMS[containerSize.unit.name] && /^(?:can|jar)$/.test(unit?.name)
    return whole * (hasLiquid ? grams.net ?? 1 : 1)
  }
  if (MASS_GRAMS[unit?.name]) return measureGrams(quantity.value, unit, grams)
  return notedGrams(quantity.value, unit, comment, grams) ?? measureGrams(quantity.value, unit, grams)
}

// A line with no amount that hardly counts: "salt to taste", "parsley for
// serving", "paprika". Any other, like "bacon", is missing from the total.
const SALT_AND_PEPPER_RE = /^(?:(?:kosher|sea|table|coarse|flaky|fine|fresh|freshly|ground|cracked|black|white|salt|pepper|and|or|&)(?: |$))+$/
const TRACE_RE = /\bfor (?:the pan|greasing|dusting|drizzling|brushing)\b/i
const isPinch = ({ purpose, ingredient, comment }, food) =>
  !!purpose ||
  TRACE_RE.test(`${ingredient.name} ${comment}`) ||
  SALT_AND_PEPPER_RE.test(normalizeFoodName(ingredient.name)) ||
  normalizeFoodName(ingredient.name) === 'cooking spray' ||
  /^(?:Salt|Spices|Oil, .*spray)/.test(food?.usda ?? '')

// Nobody eats the whole pot of frying oil, and how much they do is a guess.
const isForFrying = (line, { usda }) =>
  /^(?:Oil|Lard|Shortening)\b/.test(usda) && /\bfor (?:deep[- ]|pan[- ]|shallow[- ])?frying\b/i.test(line) && !/\bplus\b/i.test(line)

const round = n => Math.round(n * 100) / 100

/**
 * `facts` is the whole recipe's totals, in the shape recipes store, or null when
 * more lines are missing than known. `missing` names the lines left out. It
 * stays out of the facts, which hold only the count, because saved facts are
 * shown on the page and a name there would skip the recipe's text checks.
 */
function computeNutrition(lines) {
  const totals = NUTRIENT_KEYS.map(() => 0)
  const missing = []
  let known = 0
  for (const line of lines) {
    // A few calories at most, and the parser reads it as the whole fruit.
    if (/^[\d\s./]*(?:finely )?(?:grated )?zest of\b/i.test(line)) continue
    const parsed = parse(line)
    const { name } = parsed.ingredient
    if (isFreeIngredient(name)) continue
    const food = findFood(parsed)
    if (parsed.quantity.value == null && isPinch(parsed, food)) continue
    const grams = food && parsed.quantity.value != null && !isForFrying(line, food) ? lineGrams(parsed, food.grams) : undefined
    if (!Number.isFinite(grams) || grams < 0) {
      missing.push(name || line)
      continue
    }
    known++
    food.per100g.forEach((amount, i) => (totals[i] += (amount * grams) / 100))
  }
  if (!known || missing.length > known) return { facts: null, missing }
  const facts = {
    source: 'USDA',
    calories: Math.round(totals[NUTRIENT_KEYS.indexOf('ENERC_KCAL')]),
    totalNutrients: Object.fromEntries(
      NUTRIENT_KEYS.map((key, i) => [
        key,
        { label: LABELS[key][0], quantity: round(totals[i]), unit: LABELS[key][1] },
      ])
    ),
    lines: lines.length,
    counted: lines.length - missing.length,
  }
  return { facts, missing }
}

module.exports = { computeNutrition, findFood, lineGrams }
