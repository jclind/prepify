import { AddRecipeErrorType, IngredientsType, InstructionsType } from 'types'
import {
  TITLE_MAX_LENGTH,
  DESCRIPTION_MAX_LENGTH,
  INGREDIENT_MAX_LENGTH,
  MAX_INGREDIENTS,
  MAX_INSTRUCTIONS,
} from 'src/util/recipeLimits'
import { isStep } from 'src/util/numberSteps'

export const UNREADABLE_TIME = 'Try 90 or 1h 30m'

export type TimeVal = { hours: number; minutes: number } | null

export type RecipeFormErrors = Partial<AddRecipeErrorType>

// The slice of the recipe-form state the validator reads. A structural subset of
// the full form state (see useRecipeForm) so this module carries no dependency on
// the hook — the hook's state is assignable to this shape.
export type ValidatableRecipeForm = {
  title: string
  recipeImage: File | undefined
  // Edit mode: a recipe with no newly-picked file is still valid if it kept its
  // existing stored image.
  existingImageUrl: string | undefined
  description: string
  // The raw servings field string (see RecipeFormState.servings). Coerced with
  // Number() below rather than trusted as a real number.
  servings: string
  prepTime: TimeVal
  // A time box was left holding text that isn't a time.
  unreadablePrep?: boolean
  unreadableCook?: boolean
  ingredients: IngredientsType[]
  instructions: InstructionsType[]
  mealTypes: string[]
}

// Pure validation: derive the field-error map from the current form values.
// Extracted from AddRecipe so both the live "keep errors in sync as fields are
// fixed" effect and unit tests can share one source of truth. Behaviour is
// identical to the former in-component validate() — same messages, same rules
// (description, cook time, cuisine and diet are optional).
export function validateRecipeForm(
  form: ValidatableRecipeForm
): RecipeFormErrors {
  const errors: RecipeFormErrors = {}

  // Trim before the presence check so an all-whitespace title (`"   "`) counts as
  // missing rather than passing a truthiness test and publishing a blank <h1>.
  // The length check runs on the trimmed value too, since the payload is trimmed
  // on submit (see useRecipeForm.handleSubmit).
  const trimmedTitle = form.title.trim()
  if (!trimmedTitle) {
    errors.title = 'Recipe name is required'
  } else if (trimmedTitle.length > TITLE_MAX_LENGTH) {
    errors.title = `Recipe name cannot exceed ${TITLE_MAX_LENGTH} characters`
  }

  if (!form.recipeImage && !form.existingImageUrl) {
    errors.image = 'Photo is required'
  }

  if (form.description.length > DESCRIPTION_MAX_LENGTH) {
    errors.description = `Description cannot exceed ${DESCRIPTION_MAX_LENGTH} characters`
  }

  // Servings must be a positive whole number — a truthiness check alone let
  // negative and fractional values (e.g. -2, 1.5) through. `form.servings` is the
  // raw field string, so coerce
  // with Number() before the range check. Defence-in-depth: this coercion stays
  // even though the type is now `string`, since the value's numeric-ness is still
  // only guaranteed at this boundary.
  if (!form.servings) {
    errors.servings = 'Servings are required'
  } else {
    const numServings = Number(form.servings)
    if (!Number.isInteger(numServings) || numServings < 1) {
      errors.servings = 'Servings must be a whole number of at least 1'
    }
  }
  if (form.unreadablePrep) errors.prepTime = UNREADABLE_TIME
  else if (!form.prepTime) errors.prepTime = 'Prep time is required'
  if (form.unreadableCook) errors.cookTime = UNREADABLE_TIME

  // Section names aren't food or steps, so they don't count as either.
  if (!form.ingredients.some(ingr => 'parsedIngredient' in ingr)) {
    errors.ingredients = 'Recipe must contain ingredients'
  } else if (form.ingredients.length > MAX_INGREDIENTS) {
    errors.ingredients = `A recipe cannot have more than ${MAX_INGREDIENTS} ingredients`
  } else if (
    form.ingredients.some(
      ingr =>
        'parsedIngredient' in ingr &&
        ingr.parsedIngredient.originalIngredientString?.length > INGREDIENT_MAX_LENGTH
    )
  ) {
    // The server rejects the row too, but only after the image has uploaded.
    errors.ingredients = `An ingredient cannot exceed ${INGREDIENT_MAX_LENGTH} characters`
  }

  if (!form.instructions.some(row => isStep(row) && row.content.trim())) {
    errors.instructions = 'Instructions are required'
  } else if (form.instructions.length > MAX_INSTRUCTIONS) {
    errors.instructions = `A recipe cannot have more than ${MAX_INSTRUCTIONS} instructions`
  }

  if (form.mealTypes.length <= 0) errors.mealType = 'Meal type is required'

  return errors
}

// The form is submittable when no field produced an error.
export const isRecipeFormValid = (errors: RecipeFormErrors): boolean =>
  Object.keys(errors).length === 0
