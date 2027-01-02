import React, { useState } from 'react'
import { vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import toast from 'react-hot-toast'
import PhotoInput from 'src/pages/AddRecipe/PhotoInput/PhotoInput'
import { cropArea, PhotoCrop, preparePhoto } from 'src/pages/AddRecipe/PhotoInput/preparePhoto'

vi.mock('react-hot-toast', () => ({ default: { error: vi.fn() } }))

const file = (name: string, type: string) => new File(['x'], name, { type })
const good = file('dinner.jpg', 'image/jpeg')

let chosen: File | undefined
const Harness = ({ currentUrl }: { currentUrl?: string }) => {
  const [photo, setPhoto] = useState<File>()
  const [crop, setCrop] = useState<PhotoCrop | null>(null)
  chosen = photo
  return <PhotoInput photo={photo} setPhoto={setPhoto} crop={crop} setCrop={setCrop} currentUrl={currentUrl} />
}
const input = () => screen.getByLabelText('Recipe photo')
const choose = (f: File) => fireEvent.change(input(), { target: { files: [f] } })

beforeAll(() => {
  URL.createObjectURL = vi.fn(() => 'blob:photo')
  URL.revokeObjectURL = vi.fn()
})

describe('PhotoInput', () => {
  it('takes a chosen, dropped or pasted photo', () => {
    const { container } = render(<Harness />)
    choose(good)
    expect(screen.getByAltText('Your recipe')).toHaveAttribute('src', 'blob:photo')

    const dropped = file('b.png', 'image/png')
    fireEvent.drop(container.querySelector('.cr-photo')!, {
      dataTransfer: { types: ['Files'], files: [dropped] },
    })
    expect(chosen).toBe(dropped)

    const pasted = file('c.webp', 'image/webp')
    fireEvent.paste(document.body, { clipboardData: { files: [pasted], getData: () => '' } })
    expect(chosen).toBe(pasted)
  })

  it('refuses another kind of file and keeps the photo it has', () => {
    render(<Harness />)
    choose(good)
    choose(file('a.gif', 'image/gif'))
    choose(file('a.pdf', 'application/pdf'))
    expect(chosen).toBe(good)
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/JPEG, PNG, or WebP/), expect.anything())
  })

  it('leaves pasted text alone when it carries a picture along', () => {
    render(<Harness />)
    fireEvent.paste(document.body, {
      clipboardData: { files: [good], getData: () => '2 cups rice' },
    })
    expect(chosen).toBeUndefined()
  })

  it('drops a photo that will not open', () => {
    render(<Harness />)
    choose(good)
    fireEvent.error(screen.getByAltText('Your recipe'))
    expect(chosen).toBeUndefined()
    expect(screen.getByText('Add a photo')).toBeInTheDocument()
  })

  it('offers Replace, not Adjust, for the photo a saved recipe has', () => {
    render(<Harness currentUrl='https://example.com/p.jpg' />)
    expect(screen.getByText('Replace')).toBeInTheDocument()
    expect(screen.queryByText('Adjust')).toBeNull()
  })
})

describe('the photo that gets uploaded', () => {
  it('is the original when nothing was changed', async () => {
    expect(await preparePhoto(good, null)).toBe(good)
  })

  it('is the part that showed in the 4:3 frame', () => {
    // 200px of the width is outside the frame, and `x` says how much of it is on
    // the left.
    expect(cropArea(600, 300, { x: 50, y: 50, zoom: 1 })).toEqual({ left: 100, top: 0, width: 400, height: 300 })
    expect(cropArea(600, 300, { x: 0, y: 100, zoom: 2 })).toEqual({ left: 0, top: 150, width: 200, height: 150 })
    expect(cropArea(300, 600, { x: 50, y: 0, zoom: 1 })).toEqual({ left: 0, top: 0, width: 300, height: 225 })
  })
})
