import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

const PHOTO =
  'https://firebasestorage.googleapis.com/v0/b/b1/o/recipeImages%2Fu1%2Fa?alt=media&token=t'

describe('RecipeImage with resized photos on', () => {
  let RecipeImage: typeof import('src/Components/RecipeImage/RecipeImage').default
  beforeAll(async () => {
    vi.resetModules()
    vi.stubEnv('VITE_IMAGE_VARIANTS_ENABLED', 'true')
    ;({ default: RecipeImage } = await import('src/Components/RecipeImage/RecipeImage'))
  })
  afterAll(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('offers the small copies, then the original if one fails', () => {
    render(<RecipeImage src={PHOTO} sizes='56px' alt='Chili' className='img' />)
    const img = screen.getByRole('img', { name: 'Chili' })
    expect(img.getAttribute('srcset')).toContain('a_400x400')
    expect(img.getAttribute('srcset')).not.toContain('a_1600x1600')
    expect(img).toHaveAttribute('sizes', '56px')
    expect(img).toHaveClass('img')

    fireEvent.error(img)
    expect(img).not.toHaveAttribute('srcset')
    expect(img).toHaveAttribute('src', PHOTO)
  })
})
