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
  prepTime: string
  cookTime?: string
  cuisine?: string
  ingredients: string[]
  instructions: string[]
  mealTypes: string[]
}

const INGREDIENT_BOX = '[aria-label="Add ingredients"]'
const STEP_BOX = '[aria-label="Add steps"]'

const fillScenario = (s: RecipeScenario) => {
  cy.get('#recipe-name').type(s.title)
  selectImage()
  cy.get('#recipe-description').type(s.description)
  cy.get('#recipe-servings').type(s.servings)
  cy.get('#recipe-prep').type(s.prepTime)
  if (s.cookTime) cy.get('#recipe-cook').type(s.cookTime)

  s.ingredients.forEach(ingredient => {
    cy.get(INGREDIENT_BOX).type(`${ingredient}{enter}`)
    cy.wait('@parseIngredient')
  })
  s.instructions.forEach(instruction => {
    cy.get(STEP_BOX).type(`${instruction}{enter}`)
  })

  s.mealTypes.forEach(mealType => {
    cy.get('#meal-types').contains('button', new RegExp(`^${mealType}$`)).click()
  })
  if (s.cuisine) {
    cy.get('.cr-fold summary').click()
    cy.get('#recipe-cuisine').select(s.cuisine)
  }
}

// A maximal recipe: multiple ingredients/instructions, a cuisine, a cook time, and
// multiple meal types — i.e. all the ground the minimal happy-path test above doesn't
// cover. One scenario is enough; extra near-identical full submits add runtime without
// new coverage.
const fullRecipeScenario: RecipeScenario = {
  title: 'Weeknight Veggie Stir-Fry',
  description: 'A quick, colourful stir-fry packed with vegetables over rice.',
  servings: '4',
  prepTime: '20',
  cookTime: '1h 15m',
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

    cy.contains('button', 'Publish').click()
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
      expect(body.prepTime).to.eq(20)
      expect(body.cookTime).to.eq(75)
      expect(body.cuisine).to.eq(fullRecipeScenario.cuisine)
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

  it('arrow keys reorder the ingredient list', () => {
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
    ;['apple', 'banana', 'carrot'].forEach(name => {
      cy.get(INGREDIENT_BOX).type(`${name}{enter}`)
      cy.wait('@parseIngredient')
    })

    const names = () =>
      cy.get('.cr-row .ingredient-item-text').then($els =>
        [...$els].map(e => (e.textContent || '').trim())
      )

    names().should('deep.equal', ['apple', 'banana', 'carrot'])

    // Move the first row ("apple") down two places, to the end.
    cy.get('.cr-row .cr-grip').first().focus().type('{downArrow}')
    cy.focused().type('{downArrow}')

    names().should('deep.equal', ['banana', 'carrot', 'apple'])
  })

  it('arrow keys reorder the instruction list and re-indexes', () => {
    loginAndVisitAddRecipe()
    cy.get(STEP_BOX).type('Step A{enter}')
    cy.get(STEP_BOX).type('Step B{enter}')
    cy.get(STEP_BOX).type('Step C{enter}')

    // Move the last step ("Step C") up two places, to the top.
    cy.get('.cr-step-row .cr-grip').last().focus().type('{upArrow}')
    cy.focused().type('{upArrow}')

    // Order is now C / A / B, numbered from 1 again.
    ;['Step C', 'Step A', 'Step B'].forEach((text, i) => {
      cy.get(`[aria-label="Step ${i + 1}"]`).should('have.value', text)
    })
  })
})
