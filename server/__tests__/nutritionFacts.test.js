const fs = require('fs')
const path = require('path')
const { parse } = require('@jclind/ingredient-parser')
const { computeNutrition, findFood, lineGrams } = require('../util/nutrition')
const { readCatalog } = require('../scripts/buildFoodTable')
const { foods } = require('../data/foods.json')

const match = line => {
  const parsed = parse(line)
  const food = findFood(parsed)
  return food && { usda: food.usda, grams: Math.round(lineGrams(parsed, food.grams)) }
}

describe('matching a line to a food and a weight', () => {
  it.each([
    // mass, volume, a count, and a unit of its own
    ['1 pound ground beef', /80% lean/, 454],
    ['2 tbsp olive oil', /Oil, olive/, 27],
    ['3 large eggs', /Egg, whole, raw/, 150],
    ['1 stick unsalted butter, melted', /without salt/, 113],
    // the size on the label, however it's written
    ['2 cans (15 oz) chickpeas, rinsed', /Chickpeas.*canned/, 850],
    ['1 15-oz can black beans', /black.*canned/, 425],
    ['1 can diced tomatoes', /Tomatoes.*canned/, 411],
    ['1 5-pound whole chicken', /meat and skin, raw/, 1542], // less the bones
    // the form changes the food
    ['1 cup dried black beans', /black.*raw/, 194],
    ['1 cup cooked white rice', /cooked/, 158],
    ['1 tbsp dried basil', /Spices, basil/, 2],
    ['1 cup cauliflower rice', /Cauliflower/, 107],
    ['1 cup almond flour', /almonds/, 96],
    ['1 cup dried garbanzo beans', /Chickpeas.*raw/, 200],
    ['1 cup raw black beans', /black.*raw/, 194],
    ['1 cup rice (cooked)', /cooked/, 158],
    ['1 cup chicken, cooked and shredded', /roasted/, 140],
    ['1 lb ground beef (93% lean)', /93% lean/, 454],
    ['1 can green beans', /canned/, 250],
    ['1 (15 oz) can corn', /canned/, 255],
    ['2 tomatoes, diced', /Tomatoes.*raw/, 246],
    ['1 cup tomatoes, diced', /Tomatoes.*raw/, 180],
    ['2 ears of corn', /Corn.*raw/, 204],
    // an instruction, so the weight is dry or raw
    ['4 oz spaghetti, cooked according to package directions', /Pasta, dry/, 113],
    ['1 lb ground beef, cooked and drained', /80% lean.*raw/, 454],
    // a weight beside a count, each or in total
    ['2 salmon fillets (4 oz each)', /salmon/, 227],
    ['2 chicken breasts (about 1 lb)', /breast/, 454],
    ['3 potatoes (1 pound total)', /Potatoes/, 454],
    ['2 chicken breasts (.5 lb each)', /breast/, 454],
    ['2 chicken breasts (1-1/2 lbs total)', /breast/, 680],
    ['2 chicken breasts, cut into 1-ounce pieces', /breast/, 400],
    ['1 cup (225g) ground beef', /80% lean/, 225],
    ['1 bulb of garlic', /Garlic/, 40],
    // the label, before or after the name
    ['1 lb ground beef (93% lean/7% fat)', /93% lean/, 454],
    ['1 pound lean ground beef (90/10)', /90% lean/, 454],
    ['1 tbsp soy sauce (low sodium)', /reduced sodium/, 15],
    ['1 stick cold unsalted butter', /without salt/, 113],
    ['1 cup raw cranberries', /Cranberries, raw/, 110],
    // spelling
    ['1 cup sun dried tomatoes', /sun-dried/, 54],
    ['1/4 cup Extra-Virgin Olive Oil', /Oil, olive/, 54],
    ['2 jalapeños, seeded', /jalapeno/, 28],
    ['8 oz freshly grated organic cheddar', /cheddar/, 227],
    ['1 tbsp olive oil or butter', /Oil, olive/, 14],
    ['1 tbsp vegetable or canola oil', /canola/, 14],
  ])('%s', (line, usda, grams) => {
    const found = match(line)
    expect(found.usda).toMatch(usda)
    expect(found.grams).toBe(grams)
  })

  it.each(['1/2 cup vegan butter', '1 cup oat milk', '1 tsp garlic salt', '1 cup sugar substitute', '1 cup dried mango', '1 cup mango (dried)', '1 cup couscous (cooked)', '1 lb cooked pork shoulder', '1 cup low sodium salsa', '1 lb ground turkey (85% lean)', '1 box brownie mix'])(
    'has no answer for %s, rather than a similar food',
    line => expect(match(line)).toBeUndefined()
  )
})

describe('computeNutrition', () => {
  it("adds up USDA's numbers", () => {
    // 100 g of butter and 200 g of sugar, by USDA's own table.
    const facts = computeNutrition(['100 grams butter', '200 grams sugar'])
    expect(facts).toMatchObject({ source: 'USDA', calories: 717 + 2 * 387, lines: 2, missing: [] })
    expect(facts.totalNutrients.FAT).toEqual({ label: 'Total lipid (fat)', quantity: 81.1, unit: 'g' })
    expect(Object.keys(facts.totalNutrients)).toHaveLength(9)
  })

  it('names the lines it left out', () => {
    const facts = computeNutrition(['1 cup rice', '2 eggs', '1 box brownie mix', '1 cup water'])
    expect(facts).toMatchObject({ lines: 4, missing: ['brownie mix'] })
  })

  it('counts a known food with no weight for its unit as missing', () => {
    expect(computeNutrition(['1 cup rice', '2 ground beef']).missing).toEqual(['ground beef'])
  })

  it('does not count water, or salt to taste, as missing', () => {
    expect(computeNutrition(['1 cup rice', '2 cups water', 'salt, to taste']).missing).toEqual([])
  })

  it('answers null when it knows less than half of the recipe', () => {
    expect(computeNutrition(['1 box brownie mix', '1 cup oat milk', '2 eggs'])).toBeNull()
    expect(computeNutrition([])).toBeNull()
  })
})

describe('the food table', () => {
  it('was rebuilt after the last catalog edit', () => {
    const text = fs.readFileSync(path.join(__dirname, '../data/foodCatalog.txt'), 'utf8')
    const catalog = readCatalog(text).map(({ id, names, grams }) => ({ id, names, grams }))
    expect(foods.map(({ id, names, grams }) => ({ id, names, grams }))).toEqual(catalog)
  })

  it('has nine numbers for every food', () => {
    for (const food of foods) {
      expect(food.per100g).toHaveLength(9)
      expect(food.per100g.every(Number.isFinite)).toBe(true)
    }
  })
})
