import { IngredientsType, InstructionsType } from 'types'
import { withRowIds, withTypedText } from 'src/pages/AddRecipe/typedText'

const egg: IngredientsType = {
  id: 'a',
  parsedIngredient: { originalIngredientString: '1 egg' } as never,
  ingredientData: null,
}
const step: InstructionsType = { id: 's', content: 'Mix', index: 1 }
const lists = { ingredients: [egg], instructions: [step], ingredientText: '', stepText: '' }

const ingredientLines = (rows: IngredientsType[]) =>
  rows.map(r => ('label' in r ? r.label : r.parsedIngredient.originalIngredientString))

describe('withTypedText', () => {
  it('saves what is still in the add boxes as rows at the end', () => {
    const saved = withTypedText({ ...lists, ingredientText: '2 limes\n- 3 figs', stepText: 'Bake' })
    expect(ingredientLines(saved.ingredients)).toEqual(['1 egg', '2 limes', '3 figs'])
    expect(saved.instructions).toEqual([step, { id: expect.any(String), content: 'Bake', index: 2 }])
  })

  it('leaves out a blank step and stays inside what the server accepts', () => {
    const saved = withTypedText({
      ingredients: Array(50).fill(egg),
      instructions: [{ id: 'blank', content: ' ', index: 1 }, { ...step, index: 2 }],
      ingredientText: '1 more',
      stepText: 'x'.repeat(1200),
    })
    expect(saved.ingredients).toHaveLength(50)
    expect(saved.instructions).toEqual([
      step,
      { id: expect.any(String), content: 'x'.repeat(1000), index: 2 },
    ])
  })

  it('gives those rows ids of their own when the draft is opened again', () => {
    const { ingredients } = withTypedText({ ...lists, ingredientText: '2 limes' })
    const reopened = withRowIds(ingredients)
    const savedAgain = withTypedText({ ...lists, ingredients: reopened, ingredientText: '3 figs' })
    const ids = savedAgain.ingredients.map(r => r.id)
    expect(new Set(ids).size).toBe(3)
    expect(reopened[0]).toBe(egg)
    // The server takes rows with no id.
    expect(withRowIds([{ label: 'Sauce' } as never])[0]).toMatchObject({ id: expect.any(String) })
  })

  it('reads sections the way adding the text would', () => {
    const saved = withTypedText({ ...lists, ingredientText: 'Sauce:\n1 lime', stepText: 'Later:\nEat' })
    expect(saved.ingredients[1]).toMatchObject({ label: 'Sauce' })
    expect(saved.instructions[1]).toMatchObject({ label: 'Later' })
  })
})
