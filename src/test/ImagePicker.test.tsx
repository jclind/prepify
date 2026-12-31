import React from 'react'
import { expect, it, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import toast from 'react-hot-toast'
import ImagePicker from 'src/pages/AddRecipe/ImagePicker/ImagePicker'

vi.mock('react-hot-toast', () => ({ default: { error: vi.fn() } }))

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

it('says so when a photo is damaged, instead of keeping it with no preview', async () => {
  vi.stubGlobal(
    'Image',
    class {
      onerror = () => {}
      set src(_: string) {
        setTimeout(() => this.onerror())
      }
    }
  )
  const setImage = vi.fn()
  const { container } = render(<ImagePicker image={undefined} setImage={setImage} />)
  const file = new File(['not a photo'], 'a.png', { type: 'image/png' })
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } })

  await waitFor(() => expect(setImage).toHaveBeenCalledTimes(2))
  const drop = setImage.mock.calls[1][0]
  expect(drop(file)).toBeUndefined()
  const pickedSince = new File(['x'], 'b.png', { type: 'image/png' })
  expect(drop(pickedSince)).toBe(pickedSince)
  expect(toast.error).toHaveBeenCalledWith("That photo couldn't be opened. Please try another one.")
  vi.unstubAllGlobals()
})
