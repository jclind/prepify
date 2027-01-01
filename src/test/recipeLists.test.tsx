import React, { useState } from 'react'
import { vi } from 'vitest'
import { createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { parseIngredientString } from '@jclind/ingredient-parser'
import { InstructionsType, IngredientsType } from 'types'
import RecipeAPI from 'src/api/recipes'
import IngredientsContainer from 'src/pages/AddRecipe/Ingredients/IngredientsContainer/IngredientsContainer'
import InstructionsContainer from 'src/pages/AddRecipe/Instructions/InstructionsContainer'

// The two lists on the create page, with the real paste, undo and reorder code.

vi.mock('react-hot-toast', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }))
vi.mock('src/api/recipes', () => ({
  default: { getIngredientData: vi.fn() },
  INGREDIENT_RATE_LIMIT_CODE: 'RATE_LIMITED',
  INGREDIENT_DAILY_LIMIT_CODE: 'DAILY_QUOTA_EXCEEDED',
}))

const lookUp = RecipeAPI.getIngredientData as ReturnType<typeof vi.fn>

let rows: IngredientsType[] = []
const Ingredients = () => {
  const [ingredients, setIngredients] = useState<IngredientsType[]>([])
  const [text, setText] = useState('')
  rows = ingredients
  return (
    <IngredientsContainer
      ingredients={ingredients}
      setIngredients={setIngredients}
      statusById={{}}
      setItemStatus={() => {}}
      text={text}
      setText={setText}
    />
  )
}

let steps: InstructionsType[] = []
const Steps = ({ initial = [] }: { initial?: InstructionsType[] }) => {
  const [instructions, setInstructions] = useState(initial)
  const [text, setText] = useState('')
  steps = instructions
  return (
    <InstructionsContainer
      instructions={instructions}
      setInstructions={setInstructions}
      text={text}
      setText={setText}
    />
  )
}

const lines = () =>
  rows.map(r => ('label' in r ? `# ${r.label}` : r.parsedIngredient.originalIngredientString))
const stepLines = () => steps.map(s => ('label' in s ? `# ${s.label}` : `${s.index}. ${s.content}`))
const paste = async (user: ReturnType<typeof userEvent.setup>, box: string, text: string) => {
  await user.click(screen.getByLabelText(box))
  await user.paste(text)
}

beforeAll(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn()
})
beforeEach(() => {
  lookUp.mockReset()
  lookUp.mockImplementation(async (line: string) => ({
    id: 'x',
    parsedIngredient: parseIngredientString(line),
    ingredientData: { name: line, totalPriceUSACents: 100 },
  }))
})

describe('pasting a list', () => {
  it('keeps what was typed, and makes one row per line, with sections', async () => {
    const user = userEvent.setup()
    render(<Ingredients />)
    await user.type(screen.getByLabelText('Add ingredients'), '1 red')
    await user.paste(' onion\r\n\r\nFor the sauce:\n1. 2 cups cream\n- 1.5 cups milk')
    expect(lines()).toEqual(['1 red onion', '# For the sauce', '2 cups cream', '1.5 cups milk'])
    expect(screen.getByText('Added 3 ingredients')).toBeInTheDocument()
  })

  it('leaves the lines that do not fit in the box', async () => {
    const user = userEvent.setup()
    render(<Ingredients />)
    await paste(user, 'Add ingredients', Array.from({ length: 52 }, (_, i) => `${i + 1} eggs`).join('\n'))
    expect(rows).toHaveLength(50)
    expect(screen.getByLabelText('Add ingredients')).toHaveValue('51 eggs\n52 eggs')
    expect(screen.getByText(/A recipe can have 50 ingredients/)).toBeInTheDocument()
  })

  it('keeps everything from a line that is too long, so the order holds', async () => {
    const user = userEvent.setup()
    render(<Steps />)
    const long = 'x'.repeat(1001)
    await paste(user, 'Add steps', `Boil\n${long}\nEat`)
    expect(stepLines()).toEqual(['1. Boil'])
    expect(screen.getByLabelText('Add steps')).toHaveValue(`${long}\nEat`)
    expect(screen.getByText(/The first line here is over 1000 characters/)).toBeInTheDocument()
  })

  it('stops looking up prices once the page is left', async () => {
    const user = userEvent.setup()
    const finish: (() => void)[] = []
    lookUp.mockImplementation(() => new Promise(resolve => finish.push(() => resolve({}))))
    const { unmount } = render(<Ingredients />)
    await paste(user, 'Add ingredients', Array.from({ length: 9 }, (_, i) => `${i + 1} eggs`).join('\n'))
    unmount()
    finish.forEach(f => f())
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(lookUp).toHaveBeenCalledTimes(6)
  })

  it('looks up a few prices at a time', async () => {
    const user = userEvent.setup()
    const finish: (() => void)[] = []
    lookUp.mockImplementation(
      (line: string) =>
        new Promise(resolve =>
          finish.push(() =>
            resolve({ parsedIngredient: parseIngredientString(line), ingredientData: { name: line } })
          )
        )
    )
    render(<Ingredients />)
    await paste(user, 'Add ingredients', Array.from({ length: 9 }, (_, i) => `${i + 1} eggs`).join('\n'))
    expect(lookUp).toHaveBeenCalledTimes(6)
    finish[0]()
    await waitFor(() => expect(lookUp).toHaveBeenCalledTimes(7))
  })
})

describe('undo', () => {
  it('puts a removed row back in its place, and keeps edits made since', async () => {
    const user = userEvent.setup()
    render(<Ingredients />)
    await paste(user, 'Add ingredients', '1 egg\n2 limes\n3 onions')
    await user.click(screen.getByLabelText('Remove 2 limes'))
    await user.click(screen.getByText('onions').closest('button')!)
    await user.keyboard(' big{Enter}')
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(lines()).toEqual(['1 egg', '2 limes', '3 onions big'])
    expect(screen.getByText('limes').closest('button')).toHaveFocus()
  })

  it('takes back a paste and nothing else', async () => {
    const user = userEvent.setup()
    render(<Ingredients />)
    await user.type(screen.getByLabelText('Add ingredients'), '1 egg{Enter}')
    await user.paste('2 limes\n3 onions')
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(lines()).toEqual(['1 egg'])
  })

  it('is gone once a full list has no room for the row', async () => {
    const user = userEvent.setup()
    render(<Ingredients />)
    await paste(user, 'Add ingredients', Array.from({ length: 50 }, (_, i) => `${i + 1} eggs`).join('\n'))
    await user.click(screen.getByLabelText('Remove 3 eggs'))
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add section' }))
    await user.keyboard('Sauce{Enter}')
    expect(rows).toHaveLength(50)
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })

  it('looks the price up again for a row removed before it had one', async () => {
    const user = userEvent.setup()
    lookUp.mockReturnValueOnce(new Promise(() => {}))
    render(<Ingredients />)
    await user.type(screen.getByLabelText('Add ingredients'), '1 egg{Enter}')
    await user.click(screen.getByLabelText('Remove 1 egg'))
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(rows[0]).toMatchObject({ ingredientData: { totalPriceUSACents: 100 } }))
  })
})

describe('rows from the keyboard', () => {
  it('arrow keys on the handle move a row, and say where it went', async () => {
    const user = userEvent.setup()
    render(<Ingredients />)
    await paste(user, 'Add ingredients', '1 egg\n2 limes\n3 onions')
    screen.getByLabelText(/^Move 1 egg/).focus()
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}')
    expect(lines()).toEqual(['2 limes', '3 onions', '1 egg'])
    expect(screen.getByLabelText(/^Move 1 egg/)).toHaveFocus()
    expect(screen.getByText('1 egg is now 3 of 3')).toBeInTheDocument()
  })

  it.each([
    ['dropped in the list', 'move', ['2 limes', '3 onions', '1 egg']],
    ['canceled', 'none', ['1 egg', '2 limes', '3 onions']],
  ])('a drag that is %s', async (_, dropEffect, expected) => {
    const user = userEvent.setup()
    render(<Ingredients />)
    await paste(user, 'Add ingredients', '1 egg\n2 limes\n3 onions')
    const handle = screen.getByLabelText(/^Move 1 egg/)
    const dataTransfer = { setData: vi.fn(), setDragImage: vi.fn(), dropEffect }
    fireEvent.dragStart(handle, { dataTransfer })
    // jsdom has no layout, so every row's middle is at 0, and its drag events
    // have no pointer position.
    const target = screen.getByLabelText('Remove 3 onions').closest('li')!
    const over = createEvent.dragOver(target, { dataTransfer })
    Object.defineProperty(over, 'clientY', { value: 5 })
    fireEvent(target, over)
    expect(lines()).toEqual(['2 limes', '3 onions', '1 egg'])
    fireEvent.dragEnd(screen.getByLabelText(/^Move 1 egg/), { dataTransfer })
    expect(lines()).toEqual(expected)
  })

  it('removing a row moves to its neighbor, then to the add box', async () => {
    const user = userEvent.setup()
    render(<Ingredients />)
    await paste(user, 'Add ingredients', '1 egg\n2 limes')
    await user.click(screen.getByLabelText('Remove 2 limes'))
    expect(screen.getByLabelText('Remove 1 egg')).toHaveFocus()
    // A held key must not go on to remove that one too. fireEvent returns false
    // when the press was canceled, so no click follows.
    expect(
      fireEvent.keyDown(screen.getByLabelText('Remove 1 egg'), { key: 'Enter', repeat: true })
    ).toBe(false)
    await user.click(screen.getByLabelText('Remove 1 egg'))
    expect(screen.getByLabelText('Add ingredients')).toHaveFocus()
  })

  it('Escape and a blank edit keep the row, and focus goes back to it', async () => {
    const user = userEvent.setup()
    render(<Ingredients />)
    await user.type(screen.getByLabelText('Add ingredients'), '1 egg{Enter}')
    expect(screen.queryByLabelText('Edit ingredient')).toBeNull()
    for (const keys of ['changed{Escape}', '   {Enter}']) {
      await user.click(screen.getByText('egg').closest('button')!)
      await user.clear(screen.getByLabelText('Edit ingredient'))
      await user.keyboard(keys)
      expect(lines()).toEqual(['1 egg'])
      expect(screen.getByText('egg').closest('button')).toHaveFocus()
    }
    expect(lookUp).toHaveBeenCalledTimes(1)
  })

  it('an edit looks its price up once, whether Enter or a click away ends it', async () => {
    const user = userEvent.setup()
    render(<Ingredients />)
    await user.type(screen.getByLabelText('Add ingredients'), '1 egg{Enter}')
    await user.click(screen.getByText('egg').closest('button')!)
    await user.keyboard('plant{Enter}')
    expect(lookUp).toHaveBeenCalledTimes(2)
    await user.click(screen.getByText('eggplant').closest('button')!)
    await user.keyboard('s')
    await user.click(document.body)
    expect(lines()).toEqual(['1 eggplants'])
    expect(lookUp).toHaveBeenCalledTimes(3)
  })
})

describe('sections', () => {
  it('adds typed text above the new section, and drops a section with no name', async () => {
    const user = userEvent.setup()
    render(<Ingredients />)
    await user.type(screen.getByLabelText('Add ingredients'), '1 egg')
    await user.click(screen.getByRole('button', { name: 'Add section' }))
    await user.keyboard('Sauce{Enter}')
    expect(lines()).toEqual(['1 egg', '# Sauce'])
    await user.click(screen.getByRole('button', { name: 'Add section' }))
    await user.keyboard('Topping{Escape}')
    expect(lines()).toHaveLength(2)
  })
})

describe('steps', () => {
  const two: InstructionsType[] = [
    { id: 'a', content: 'Boil the rice', index: 1 },
    { id: 'l', label: 'Sauce' },
    { id: 'b', content: 'Stir', index: 2 },
  ]

  it('numbers the steps and not the sections, through a remove', async () => {
    const user = userEvent.setup()
    render(<Steps initial={two} />)
    await paste(user, 'Add steps', 'Step 1: Plate it\n2) Eat')
    expect(stepLines()).toEqual(['1. Boil the rice', '# Sauce', '2. Stir', '3. Plate it', '4. Eat'])
    await user.click(screen.getByLabelText('Remove step 2'))
    expect(stepLines()).toEqual(['1. Boil the rice', '# Sauce', '2. Plate it', '3. Eat'])
  })

  it('Enter splits a step where the cursor is', async () => {
    const user = userEvent.setup()
    render(<Steps initial={two} />)
    const box = screen.getByLabelText('Step 1') as HTMLTextAreaElement
    await user.click(box)
    box.setSelectionRange(4, 4)
    await user.keyboard('{Enter}')
    expect(stepLines().slice(0, 2)).toEqual(['1. Boil', '2. the rice'])
    expect(screen.getByLabelText('Step 2')).toHaveFocus()
  })

  it('a held Enter adds one step, and a blank one goes away when it is left', async () => {
    const user = userEvent.setup()
    render(<Steps initial={two} />)
    const box = screen.getByLabelText('Step 1') as HTMLTextAreaElement
    await user.click(box)
    fireEvent.keyDown(box, { key: 'Enter' })
    fireEvent.keyDown(screen.getByLabelText('Step 2'), { key: 'Enter', repeat: true })
    expect(steps).toHaveLength(4)
    await user.click(document.body)
    await waitFor(() => expect(steps).toHaveLength(3))
  })

  it('a list pasted into a step splits it, and one that does not fit goes to the add box', async () => {
    const user = userEvent.setup()
    render(<Steps initial={two} />)
    await user.click(screen.getByLabelText('Step 1'))
    await user.paste(' well\nDrain')
    expect(stepLines().slice(0, 2)).toEqual(['1. Boil the rice well', '2. Drain'])

    const long = `Rest\n${'x'.repeat(1001)}`
    await user.click(screen.getByLabelText('Step 1'))
    await user.paste(long)
    expect(stepLines()[0]).toBe('1. Boil the rice well')
    expect(screen.getByLabelText('Add steps')).toHaveValue(long)
  })

  it('a paste of nothing but list markers leaves the step standing', async () => {
    const user = userEvent.setup()
    render(<Steps initial={two} />)
    const box = screen.getByLabelText('Step 1') as HTMLTextAreaElement
    await user.click(box)
    box.select()
    await user.paste('Step 1\nStep 2')
    expect(steps).toHaveLength(3)
    expect(screen.getByLabelText('Step 1')).toBeInTheDocument()
  })

  it('does not add a step made of spaces', async () => {
    const user = userEvent.setup()
    render(<Steps />)
    await user.type(screen.getByLabelText('Add steps'), '   {Enter}')
    expect(steps).toHaveLength(0)
  })
})
