import { parseIngredientString } from '@jclind/ingredient-parser'
import { v4 as uuidv4 } from 'uuid'
import { IngredientsType, InstructionsType } from 'types'
import { isStep, numberSteps } from 'src/util/numberSteps'
import {
  INGREDIENT_MAX_LENGTH,
  INSTRUCTION_MAX_LENGTH,
  MAX_INGREDIENTS,
  MAX_INSTRUCTIONS,
} from 'src/util/recipeLimits'
import { readLines, splitLines } from 'src/pages/AddRecipe/lists/splitLines'

// Rows saved from an add box. They're ordinary rows once the draft is opened
// again, so they get ordinary ids then (see withRowIds).
const TYPED_ID = 'typed-'

export const withRowIds = <T extends { id: string }>(rows: T[]): T[] =>
  rows.map(row =>
    // The server takes a row with no id at all.
    !row.id || row.id.startsWith(TYPED_ID) ? { ...row, id: uuidv4() } : row
  )

type Lists = {
  ingredients: IngredientsType[]
  instructions: InstructionsType[]
  // What's typed in each add box.
  ingredientText: string
  stepText: string
}

// The two lists as a draft should hold them: with whatever is still typed in the
// add boxes as rows at the end, so closing the page loses nothing. Cut to what
// the server accepts, because one row over a limit would fail the whole save.
// A blank step, like one just made with Enter, stays out.
export const withTypedText = ({
  ingredients,
  instructions,
  ingredientText,
  stepText,
}: Lists): { ingredients: IngredientsType[]; instructions: InstructionsType[] } => {
  const steps = instructions.filter(row => !isStep(row) || row.content.trim())
  return {
    ingredients: [
      ...ingredients,
      ...readLines(splitLines(ingredientText)).map(
        ({ text, label }, i): IngredientsType =>
          label
            ? { id: `${TYPED_ID}${i}`, label }
            : {
                id: `${TYPED_ID}${i}`,
                parsedIngredient: parseIngredientString(text.slice(0, INGREDIENT_MAX_LENGTH)),
                ingredientData: null,
              }
      ),
    ].slice(0, MAX_INGREDIENTS),
    instructions: numberSteps([
      ...steps,
      ...readLines(splitLines(stepText, { steps: true })).map(
        ({ text, label }, i): InstructionsType =>
          label
            ? { id: `${TYPED_ID}${i}`, label }
            : {
                id: `${TYPED_ID}${i}`,
                content: text.slice(0, INSTRUCTION_MAX_LENGTH),
                index: 0,
              }
      ),
    ]).slice(0, MAX_INSTRUCTIONS),
  }
}
