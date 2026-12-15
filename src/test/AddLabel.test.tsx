import React from 'react'
import { vi } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import AddLabel from 'src/pages/AddRecipe/AddLabel/AddLabel'

// The server refuses a section label over 1000 characters (recipeSchema.js
// LABEL_MAX_LENGTH), which fails every draft autosave and the publish. The
// input stops at the same cap so the form can't hold one.
const LABEL_CAP = 1000

const open = () => {
  const addToList = vi.fn()
  const { container } = render(<AddLabel addToList={addToList} />)
  fireEvent.click(container.querySelector('.add-label-btn') as HTMLElement)
  const input = container.querySelector('input') as HTMLInputElement
  return { addToList, input }
}

describe('AddLabel length cap', () => {
  it('does not take a label over the server cap', () => {
    const { input } = open()
    fireEvent.change(input, { target: { value: 'a'.repeat(LABEL_CAP + 1) } })
    expect(input).toHaveValue('')
  })

  it('adds a label at the cap', () => {
    const { addToList, input } = open()
    const atCap = 'a'.repeat(LABEL_CAP)
    fireEvent.change(input, { target: { value: atCap } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(addToList).toHaveBeenCalledWith(expect.objectContaining({ label: atCap }))
  })
})
