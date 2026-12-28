import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { RecipeCardType } from 'types'

const photo = (id: string) =>
  `https://firebasestorage.googleapis.com/v0/b/b1/o/recipeImages%2Fu1%2F${id}?alt=media&token=t`
const recipe = (id: string) =>
  ({ _id: id, title: 'Chili', totalTime: 30, recipeImage: photo(id) }) as RecipeCardType

describe('HomeRecipeCard with resized photos on', () => {
  let HomeRecipeCard: typeof import('src/pages/Home/HomeRecipeCard').HomeRecipeCard
  beforeAll(async () => {
    vi.resetModules()
    vi.stubEnv('VITE_IMAGE_VARIANTS_ENABLED', 'true')
    ;({ HomeRecipeCard } = await import('src/pages/Home/HomeRecipeCard'))
  })
  afterAll(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  const card = (id: string) => (
    <MemoryRouter>
      <HomeRecipeCard recipe={recipe(id)} />
    </MemoryRouter>
  )
  const img = () => screen.getByRole('img', { name: 'Chili' })

  it('falls back to the original when a copy fails, for that photo only', () => {
    const { rerender } = render(card('a'))
    expect(img().getAttribute('srcset')).toContain('a_800x800')

    fireEvent.error(img())
    expect(img()).not.toHaveAttribute('srcset')
    expect(img()).toHaveAttribute('src', photo('a'))

    rerender(card('b'))
    expect(img().getAttribute('srcset')).toContain('b_800x800')
  })
})
