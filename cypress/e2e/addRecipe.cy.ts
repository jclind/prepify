import { API_URL } from '../support/constants'

const api = () => API_URL

const ADD_RECIPE_URL = `${api()}/api/addRecipe`
const PARSE_URL = `${api()}/api/ingredients/parse`
const NUTRITION_URL = `${api()}/api/nutrition/details`

// A 1x1 transparent PNG as a base64 buffer for the image picker.
const tinyPng = Cypress.Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
)

const selectImage = () => {
  cy.get('input[type=file]').selectFile(
    { contents: tinyPng, fileName: 'photo.png', mimeType: 'image/png' },
    { force: true }
  )
}

type RecipeScenario = {
  title: string
  description: string
  servings: string
  prepTime: { hours: string; minutes: string }
  cookTime?: { hours: string; minutes: string }
  cuisine?: string
  ingredients: string[]
  instructions: string[]
  mealTypes: string[]
}

const setCookTime = (hours: string, minutes: string) => {
  cy.get('.cook-time .form-input input').first().clear().type(hours)
  cy.get('.cook-time .form-input input').last().clear().type(minutes)
}

const setCuisine = (cuisine: string) => {
  // CuisineSelector is a single-select react-select; type to filter then Enter to pick.
  cy.get('.cuisine').within(() => {
    cy.get('input').first().type(cuisine, { force: true })
    cy.get('input').first().type('{enter}', { force: true })
  })
}

const setMealTypes = (mealTypes: string[]) => {
  // MealTypeSelector has closeMenuOnSelect={false}, so add each then Escape once at the
  // end — otherwise the open dropdown overlays and blocks the submit button.
  cy.get('.course').within(() => {
    mealTypes.forEach(mealType => {
      cy.get('input').first().type(mealType, { force: true })
      cy.get('input').first().type('{enter}', { force: true })
    })
    cy.get('input').first().type('{esc}', { force: true })
  })
}

const fillScenario = (s: RecipeScenario) => {
  cy.get('input[placeholder="Add a title to your recipe."]').type(s.title)
  selectImage()
  cy.get('textarea[placeholder="Add a description to your recipe"]').type(s.description)
  cy.get('input[placeholder="How many servings does your recipe make?"]').type(s.servings)

  cy.get('.prep-time .form-input input').first().clear().type(s.prepTime.hours)
  cy.get('.prep-time .form-input input').last().clear().type(s.prepTime.minutes)
  if (s.cookTime) setCookTime(s.cookTime.hours, s.cookTime.minutes)

  s.ingredients.forEach(ingredient => {
    cy.get('input[placeholder="Add ingredients to your recipe."]').type(`${ingredient}{enter}`)
    cy.wait('@parseIngredient')
  })
  s.instructions.forEach(instruction => {
    cy.get('input[placeholder="Add instruction for your recipe."]').type(`${instruction}{enter}`)
  })

  if (s.cuisine) setCuisine(s.cuisine)
  setMealTypes(s.mealTypes)
}

// A maximal recipe: multiple ingredients/instructions, a cuisine, a cook time, and
// multiple meal types — i.e. all the ground the minimal happy-path test above doesn't
// cover. One scenario is enough; extra near-identical full submits add runtime without
// new coverage.
const fullRecipeScenario: RecipeScenario = {
  title: 'Weeknight Veggie Stir-Fry',
  description: 'A quick, colourful stir-fry packed with vegetables over rice.',
  servings: '4',
  prepTime: { hours: '0', minutes: '20' },
  cookTime: { hours: '0', minutes: '15' },
  cuisine: 'Asian',
  ingredients: ['2 cups broccoli', '1 red bell pepper', '3 tbsp soy sauce', '2 cups rice'],
  instructions: [
    'Cook the rice according to package directions.',
    'Heat oil and stir-fry the vegetables until tender-crisp.',
    'Add soy sauce, toss, and serve over the rice.',
  ],
  mealTypes: ['Dinner', 'Quick'],
}

const loginAndVisitAddRecipe = () => {
  // The Cypress sign-in bridge (window.__cy_signIn__) is only attached after the
  // app loads with VITE_CYPRESS=true. Visit once to mount the bridge, sign in,
  // then navigate to /add-recipe. Firebase persists auth in IndexedDB across
  // same-origin visits, so the second visit is authenticated.
  cy.visit('/')
  cy.login()
  cy.get('.dnav__create', { timeout: 10000 }).should('be.visible')
  cy.visit('/add-recipe')
}

// Reorder a list item with the keyboard, the way @hello-pangea/dnd supports
// natively (and the only DnD path that's reliable to automate — a synthesised
// mouse drag is timing-sensitive and flaky). Focus the drag handle, press Space
// to lift, an arrow key per position to move, then Space to drop. Subsequent
// keystrokes go through cy.focused() because the library keeps focus on the
// lifted handle as the item moves. keyCodes: 32 = Space, 38 = ArrowUp, 40 = ArrowDown.
const keyboardReorder = (
  focusHandle: () => Cypress.Chainable,
  arrowKeyCode: 38 | 40,
  steps: number
) => {
  focusHandle().focus().trigger('keydown', { keyCode: 32, force: true })
  cy.wait(300) // let the lift register + announce
  for (let i = 0; i < steps; i++) {
    cy.focused().trigger('keydown', { keyCode: arrowKeyCode, force: true })
    cy.wait(300) // each move animates; give the placeholder time to settle
  }
  cy.focused().trigger('keydown', { keyCode: 32, force: true })
  cy.wait(500) // drop + reorder commit
}

describe('Add Recipe', () => {
  beforeEach(() => {
    cy.intercept('GET', `${api()}/api/getTrendingRecipes*`, { body: [] })
    cy.intercept('GET', `${api()}/api/recipes*`, { body: { recipeList: [], page: 0, filters: {}, entries_per_page: 5, total_results: 0 } })
    cy.intercept('GET', `${api()}/api/getUsername*`, { body: 'testinguser' })
    cy.intercept('POST', PARSE_URL, { fixture: 'ingredient-parse-result.json' }).as('parseIngredient')
    cy.intercept('POST', NUTRITION_URL, { fixture: 'nutrition-result.json' }).as('nutrition')
    cy.intercept('POST', ADD_RECIPE_URL, { statusCode: 201, body: { _id: 'cy-recipe-1' } }).as('addRecipe')
    // Recipe page that we land on after successful creation
    cy.intercept('GET', `${api()}/api/getRecipe*`, { fixture: 'single-recipe.json' })
    cy.intercept('GET', `${api()}/api/getReviews*`, { body: [] })
    cy.intercept('GET', `${api()}/api/checkIfReviewed*`, { body: null })
    cy.intercept('GET', `${api()}/api/getSavedRecipe*`, { body: null })
  })

  it('creates a fully filled-out recipe and submits the entered values', () => {
    loginAndVisitAddRecipe()
    fillScenario(fullRecipeScenario)

    cy.get('.submit-btn').should('have.class', 'valid').click()
    // The client soft-fails a nutrition error to null, so the save succeeds either
    // way. Check the lookup ran and its result reached the payload.
    cy.wait('@nutrition')
      .its('request.body.ingr')
      .should('have.length', fullRecipeScenario.ingredients.length)
    cy.wait('@addRecipe').its('request.body').should(body => {
      // The submitted payload reflects what was filled in, not stale/empty state.
      expect(body.title).to.eq(fullRecipeScenario.title)
      expect(body.description).to.eq(fullRecipeScenario.description)
      expect(body.servings).to.eq(Number(fullRecipeScenario.servings))
      expect(body.ingredients).to.have.length(fullRecipeScenario.ingredients.length)
      expect(body.instructions).to.have.length(fullRecipeScenario.instructions.length)
      expect(body.mealTypes).to.have.members(fullRecipeScenario.mealTypes)
      // 1800 is the calories value in nutrition-result.json.
      expect(body.nutritionData).to.have.property('calories', 1800)
      // The server stamps the author from the signed-in account (DV-27).
      expect(body).not.to.have.property('authorUsername')
    })
    cy.url({ timeout: 10000 }).should('include', '/recipes/cy-recipe-1')
  })

  it('keyboard drag-and-drop reorders the ingredient list', () => {
    // Echo the typed string back as the parsed name so the three rows are
    // distinguishable (the shared fixture would otherwise label them all "flour").
    cy.intercept('POST', PARSE_URL, req => {
      const name = String(req.body.ingredientString || '').trim()
      // The server returns only the enrichment block; the row's parsed name comes
      // from the client's own local parse of the typed string.
      req.reply({
        ingredientData: {
          name,
          imagePath: 'https://img.spoonacular.com/ingredients_100x100/flour.png',
          totalPriceUSACents: 42,
        },
      })
    }).as('parseIngredient')

    loginAndVisitAddRecipe()
    const ingSel = 'input[placeholder="Add ingredients to your recipe."]'
    ;['apple', 'banana', 'carrot'].forEach(name => {
      cy.get(ingSel).type(`${name}{enter}`)
      cy.wait('@parseIngredient')
    })

    const names = () =>
      cy.get('.ingredient-row .ingredient-item-text').then($els =>
        [...$els].map(e => (e.textContent || '').trim())
      )

    names().should('deep.equal', ['apple', 'banana', 'carrot'])

    // Drag the first row ("apple") down two positions → it should land last.
    keyboardReorder(() => cy.get('.ingredient-row .drag-handle').first(), 40, 2)

    names().should('deep.equal', ['banana', 'carrot', 'apple'])
  })

  it('keyboard drag-and-drop reorders the instruction list and re-indexes', () => {
    loginAndVisitAddRecipe()
    const inputSel = 'input[placeholder="Add instruction for your recipe."]'
    cy.get(inputSel).type('Step A{enter}')
    cy.get(inputSel).type('Step B{enter}')
    cy.get(inputSel).type('Step C{enter}')

    cy.get('.instructions .item .index').then($i =>
      expect([...$i].map(e => e.textContent?.trim())).to.deep.equal(['1', '2', '3'])
    )

    // Drag the last step ("Step C") up two positions → to the top.
    keyboardReorder(() => cy.get('.instructions .item .drag-handle').last(), 38, 2)

    // Order is now C / A / B, and the index spans are renumbered to their new spots.
    cy.get('.instructions .item').then($items => {
      const text = [...$items].map(el => el.textContent || '')
      expect(text[0]).to.contain('Step C')
      expect(text[1]).to.contain('Step A')
      expect(text[2]).to.contain('Step B')
    })
    cy.get('.instructions .item .index').then($i =>
      expect([...$i].map(e => e.textContent?.trim())).to.deep.equal(['1', '2', '3'])
    )
  })
})
