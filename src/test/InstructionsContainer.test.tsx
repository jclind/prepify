import React, { useState } from 'react'
import { vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import InstructionsContainer from 'src/pages/AddRecipe/Instructions/InstructionsContainer'

vi.mock('src/api/recipes', () => ({ default: {} }))
vi.mock('src/api/auth', () => ({ default: { getUID: vi.fn().mockReturnValue(null) } }))

// Simplify InstructionList to show step text, the (re)computed index, and a Remove button per item
vi.mock('src/pages/AddRecipe/Instructions/InstructionList/InstructionList', () => ({
  default: ({ instructions, removeInstruction }: any) => (
    <ol data-testid='instruction-list'>
      {instructions.map((instr: any) => (
        <li key={instr.id} data-testid='instruction-item'>
          {'index' in instr && (
            <span data-testid={`instruction-index-${instr.id}`}>{instr.index}</span>
          )}
          {'content' in instr ? instr.content : instr.label}
          <button onClick={() => removeInstruction(instr.id)}>Remove {instr.id}</button>
        </li>
      ))}
    </ol>
  ),
}))

vi.mock('src/pages/AddRecipe/AddLabel/AddLabel', () => ({
  default: ({ addToList }: any) => (
    <button onClick={() => addToList({ id: 'lbl-new', label: 'For the sauce' })}>
      Add section
    </button>
  ),
}))

const Wrapper = ({ initial = [] as any[] }: { initial?: any[] }) => {
  const [instructions, setInstructions] = useState<any[]>(initial)
  return (
    <>
      <InstructionsContainer instructions={instructions} setInstructions={setInstructions} />
      <span data-testid='count'>{instructions.length}</span>
    </>
  )
}

describe('InstructionsContainer', () => {
  it('removing a content instruction with labels mixed in re-indexes only content items', async () => {
    const user = userEvent.setup()
    // Pre-seed: content #1 (index 1), label, content #2 (index 2), content #3 (index 3)
    const initial = [
      { id: 'c1', content: 'First step', index: 1 },
      { id: 'lbl', label: 'Section header' },
      { id: 'c2', content: 'Second step', index: 2 },
      { id: 'c3', content: 'Third step', index: 3 },
    ]
    render(<Wrapper initial={initial} />)

    // Remove the second content item (id=c2)
    await user.click(screen.getByText('Remove c2'))

    // Survivors: c1, label, c3 — content items re-indexed 1, 2; label unchanged
    expect(screen.queryByText('Second step')).toBeNull()
    expect(screen.getByText('Section header')).toBeInTheDocument()
    expect(screen.getByTestId('instruction-index-c1').textContent).toBe('1')
    expect(screen.getByTestId('instruction-index-c3').textContent).toBe('2')
    // Label has no index in this mock; assert no index span for it
    expect(screen.queryByTestId('instruction-index-lbl')).toBeNull()
  })

  it('a section label takes no step number', async () => {
    const user = userEvent.setup()
    render(<Wrapper />)
    const input = screen.getByPlaceholderText('e.g. Boil the rice, press Enter')
    await user.type(input, 'Boil the pasta')
    await user.keyboard('{Enter}')
    await user.click(screen.getByText('Add section'))
    await user.type(input, 'Melt the butter')
    await user.keyboard('{Enter}')
    await user.type(input, 'Stir in the flour')
    await user.keyboard('{Enter}')

    expect(screen.getByText('For the sauce')).toBeInTheDocument()
    expect(
      screen.getAllByTestId(/^instruction-index-/).map(el => el.textContent)
    ).toEqual(['1', '2', '3'])
  })
})

it("doesn't add a step made of spaces", async () => {
  const user = userEvent.setup()
  render(<Wrapper />)
  await user.type(screen.getByLabelText('Add a step'), '   {Enter}')
  expect(screen.getByTestId('count').textContent).toBe('0')
})
