import React, { useState } from 'react'
import { vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import InstructionItem from 'src/pages/AddRecipe/Instructions/InstructionItem/InstructionItem'
import { InstructionsType } from 'types'

vi.mock('src/api/recipes', () => ({ default: {} }))

const List = () => {
  const [steps, setSteps] = useState<InstructionsType[]>([
    { id: 'a', content: 'Boil the rice', index: 1 },
    { id: 'b', content: 'Fry the egg', index: 2 },
  ])
  return (
    <div className='ingredient-list'>
      {steps.map(step => (
        <InstructionItem
          key={step.id}
          instruction={step}
          removeInstruction={id => setSteps(prev => prev.filter(s => s.id !== id))}
          setInstructions={setSteps}
        />
      ))}
    </div>
  )
}

describe('keyboard focus in the recipe rows', () => {
  it('only an open row has an editor to land in', async () => {
    const user = userEvent.setup()
    render(<List />)
    expect(screen.queryByRole('textbox')).toBeNull()

    await user.click(screen.getByText('Boil the rice'))
    expect(screen.getByRole('textbox')).toHaveFocus()
  })

  it('goes back to the row after Enter', async () => {
    const user = userEvent.setup()
    render(<List />)
    await user.click(screen.getByText('Boil the rice'))
    await user.clear(screen.getByRole('textbox'))
    await user.keyboard('Rinse the rice{Enter}')
    expect(screen.getByText('Rinse the rice').closest('button')).toHaveFocus()
  })

  it('moves to a neighbor when a row is removed', async () => {
    const user = userEvent.setup()
    render(<List />)
    await user.click(screen.getAllByLabelText('Remove step')[1])
    expect(screen.getByLabelText('Remove step')).toHaveFocus()
  })

  it('removes one row per key press, however long the key is held', () => {
    render(<List />)
    const button = screen.getAllByLabelText('Remove step')[0]
    // fireEvent returns false when the press was canceled, so no click follows.
    expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true)
    expect(fireEvent.keyDown(button, { key: 'Enter', repeat: true })).toBe(false)
  })
})
