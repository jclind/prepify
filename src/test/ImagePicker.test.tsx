import React from 'react'
import { expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ImagePicker from 'src/pages/AddRecipe/ImagePicker/ImagePicker'

// A recipe needs a photo, so without this a keyboard user can't publish. The
// form tests mock the picker and Cypress sets the hidden input directly.
it('opens the file dialog on Enter and Space', () => {
  const { container } = render(<ImagePicker image={undefined} setImage={vi.fn()} />)
  const input = container.querySelector('input[type="file"]') as HTMLInputElement
  const click = vi.spyOn(input, 'click').mockImplementation(() => {})

  const picker = screen.getByRole('button', { name: 'Click to select an image' })
  fireEvent.keyDown(picker, { key: 'Enter' })
  fireEvent.keyDown(picker, { key: ' ' })

  expect(click).toHaveBeenCalledTimes(2)
})
