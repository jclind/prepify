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
    ['2 cans (15 oz) chickpeas', /Chickpeas.*solids and liquids/, 850],
    // drained and rinsed beans leave the can's salty liquid behind
    ['2 cans (15 oz) chickpeas, rinsed', /Chickpeas.*rinsed/, 510],
    ['1 can (15 oz) black beans, drained and rinsed', /black.*with salt/, 255],
    ['1 can rinsed and drained kidney beans', /kidney.*rinsed/, 255],
    ['1 cup canned pinto beans, drained', /pinto.*drained/, 169],
    ['1 can (400 g) cannellini beans (drained)', /northern.*with salt/, 240],
    ['1 can chickpeas, undrained', /solids and liquids/, 425],
    ['1 can chickpeas, not drained', /solids and liquids/, 425],
    ['1 can chickpeas, not rinsed or drained', /solids and liquids/, 425],
    ['1 can chickpeas, drained but not rinsed', /Chickpeas.*rinsed/, 255],
    ['1 can black beans drained and rinsed', /black.*with salt/, 255],
    ['1 can chickpeas (240g drained weight)', /Chickpeas.*rinsed/, 240],
    ['2 cans chickpeas (240g drained each)', /Chickpeas.*rinsed/, 480],
    ['240g drained chickpeas', /Chickpeas.*rinsed/, 240],
    ['1 can (15 oz) drained, rinsed black beans', /black.*with salt/, 255],
    ['1 can black beans, un-rinsed', /turtle.*canned/, 425],
    // a can of lentils is cooked, and 15 oz of dry ones is five times the food
    ['1 can (15 oz) lentils, drained', /Lentils.*cooked/, 255],
    ['1 can (14 oz) artichoke hearts, drained', /Artichokes/, 238],
    ['1/2 tsp freshly ground black pepper', /Spices, pepper, black/, 1],
    ['15 oz black beans, drained', /turtle.*canned/, 425],
    ['1 cup dried black beans, rinsed', /black.*raw/, 194],
    ['2 tbsp gochujang', /Gochujang/, 40],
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
    // one noun for two foods
    ['4 cups chicken or vegetable broth', /Soup, chicken broth/, 996],
    ['1/4 cup olive or vegetable oil', /Oil, olive/, 54],
    ['1 cup bread or all-purpose flour', /white, bread/, 137],
    // an instruction, so the weight is dry or raw
    ['1 lb spaghetti, cooked and drained', /Pasta, dry/, 454],
    ['1 (16 oz) package penne, cooked', /Pasta, dry/, 454],
    ['6 slices bacon, cooked and crumbled', /bacon, cooked/, 48],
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
    ['2 tbsp butter (from a 1 lb block)', /Butter, salted/, 28],
    // what a note says about the food
    ['1 cup mayonnaise, light', /light/, 240],
    ['1/2 cup butter, unsalted', /without salt/, 114],
    ['1 cup Greek yogurt (2%)', /lowfat/, 245],
    ['4 chicken thighs, bone-in, skin-on', /meat and skin/, 560],
    ['1 cup fresh bread crumbs', /soft bread crumbs/, 45],
    ['1/2 cup sun-dried tomatoes in oil', /packed in oil/, 55],
    ['10 oz frozen spinach, thawed and squeezed dry', /Spinach, frozen/, 283],
    ['8 chicken tenders', /breast/, 360],
    // small words go one at a time, so the closest food wins
    ['1 cup warm mashed potatoes', /mashed/, 210],
    ['1 cup organic crushed tomatoes', /crushed, canned/, 242],
    ['2 cups leftover rice', /cooked/, 316],
    ['1 tbsp ground mustard', /mustard seed/, 6],
    ['1 cup bread crumbs, panko', /crumbs/, 60],
    ['1/2 cup red wine or balsamic vinegar', /Vinegar, red wine/, 120],
    ['1/2 cup milk or heavy cream', /Milk, whole/, 122],
    ['1 (5 oz) can tuna in extra virgin olive oil', /canned in oil/, 113],
    // a can's size after the name, less the liquid
    ['1 can corn, 15 oz', /canned/, 255],
    ['2 heads (12 oz) broccoli', /Broccoli/, 680],
    ['1 cup canned crushed tomatoes', /crushed, canned/, 242],
    ['100 g rice (cooked weight)', /cooked/, 100],
    ['1 cup reduced sodium chicken broth', /reduced sodium/, 240],
    ['1 breakfast sausage', /sausage/, 25],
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
    ['1 tbsp vegetable or canola oil', /soybean/, 14],
    ['1 cup butter or olive oil', /Oil, olive/, 216],
  ])('%s', (line, usda, grams) => {
    const found = match(line)
    expect(found.usda).toMatch(usda)
    expect(found.grams).toBe(grams)
  })

  it.each(['1/2 cup vegan butter', '1 cup oat milk', '1 tsp garlic salt', '1 cup sugar substitute', '1/2 cup walnut or pecan oil', '1 cup almond milk, sweetened', '1 cup unsalted vegetable stock', '2 cups couscous, cooked and fluffed', '1 cup chicken with skin', '1 lb chicken wings, boneless', '2 mini bagels', '1 cup peanut butter with jelly', '2 lbs boneless chicken drumsticks', '1 cup black beans, low sodium, dried', '1 cup dried mango', '1 cup mango (dried)', '1 cup couscous (cooked)', '1 lb cooked pork shoulder', '1 cup low sodium salsa', '1 lb ground turkey (85% lean)', '1 box brownie mix'])(
    'has no answer for %s, rather than a similar food',
    line => expect(match(line)).toBeUndefined()
  )
})

describe('computeNutrition', () => {
  it("adds up USDA's numbers", () => {
    // 100 g of butter and 200 g of sugar, by USDA's own table.
    const { facts, missing } = computeNutrition(['100 grams butter', '200 grams sugar'])
    expect(facts).toMatchObject({ source: 'USDA', calories: 717 + 2 * 387, lines: 2, counted: 2 })
    expect(facts.totalNutrients.FAT).toEqual({ label: 'Total lipid (fat)', quantity: 81.1, unit: 'g' })
    expect(Object.keys(facts.totalNutrients)).toHaveLength(9)
    expect(missing).toEqual([])
  })

  it('names the lines it left out', () => {
    const { facts, missing } = computeNutrition(['1 cup rice', '2 eggs', '1 box brownie mix', '1 cup water'])
    expect(facts).toMatchObject({ lines: 4, counted: 3 })
    expect(missing).toEqual(['brownie mix'])
  })

  it('counts a known food with no weight for its unit as missing', () => {
    expect(computeNutrition(['1 cup rice', '2 ground beef']).missing).toEqual(['ground beef'])
  })

  it('leaves out frying oil, since most of it stays in the pot', () => {
    expect(computeNutrition(['1 cup rice', '2 cups vegetable oil, for deep frying']).missing).toHaveLength(1)
    const counted = ['1 lb potatoes, for frying', '1 tbsp butter, melted, plus more for frying']
    expect(computeNutrition(counted).missing).toEqual([])
  })

  it('counts a food with no amount as missing, but not a seasoning or a garnish', () => {
    expect(computeNutrition(['2 eggs', '1 cup rice', 'bacon']).missing).toEqual(['bacon'])
    expect(computeNutrition(['2 eggs', 'salt and pepper', 'paprika', 'parsley, for garnish']).missing).toEqual([])
    const traces = ['Kosher salt & freshly ground black pepper', 'olive oil, for drizzling', 'butter for greasing']
    expect(computeNutrition(['2 eggs', ...traces]).missing).toEqual([])
  })

  it('leaves out a can of something the table only has raw', () => {
    expect(computeNutrition(['2 eggs', '1 can (15 oz) potatoes, drained']).missing).toEqual(['potatoes'])
  })

  it('skips zest, but not a line that only mentions it', () => {
    const { facts } = computeNutrition(['zest of 1 orange', '1/2 cup sugar, mixed with the zest of one lemon'])
    expect(facts).toMatchObject({ calories: 387, counted: 2 })
  })

  it('does not count water, or salt to taste, as missing', () => {
    expect(computeNutrition(['1 cup rice', '2 cups water', 'salt, to taste']).missing).toEqual([])
  })

  it.each([
    ['more is missing than known', ['1 box brownie mix', '1 cup oat milk', '2 eggs']],
    ['only the water is known', ['1 box brownie mix', '2 cups water']],
    ['there is nothing', []],
  ])('has no facts when %s', (_case, lines) => {
    expect(computeNutrition(lines).facts).toBeNull()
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
