import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import RecipeAPI from 'src/api/recipes'
import { HomeRecipeCard } from 'src/pages/Home/HomeRecipeCard'
import { getPrefetchedRecipe, getRecipePreview } from 'src/util/recipePrefetch'
import type { RecipeCardType } from 'types'

vi.mock('src/api/recipes', () => ({
  default: { prefetchRecipe: vi.fn().mockResolvedValue({ _id: 'r1', title: 'Soup' }) },
}))

const card = {
  _id: 'r1',
  title: 'Soup',
  recipeImage: 'x.jpg',
  rating: { rateCount: 0, rateValue: 0 },
} as unknown as RecipeCardType

const show = () => {
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <HomeRecipeCard recipe={card} />
      </MemoryRouter>
    </QueryClientProvider>
  )
  return { client, link: screen.getByRole('link') }
}

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('resting on a recipe link', () => {
  it('gets the recipe ahead of the click, once', async () => {
    const { client, link } = show()
    fireEvent.pointerEnter(link)
    await vi.advanceTimersByTimeAsync(100)
    expect(getPrefetchedRecipe(client, 'r1')).toMatchObject({ title: 'Soup' })

    fireEvent.pointerLeave(link)
    fireEvent.pointerEnter(link)
    await vi.advanceTimersByTimeAsync(100)
    expect(RecipeAPI.prefetchRecipe).toHaveBeenCalledTimes(1)
  })

  it('asks for nothing when the pointer only passes over, but remembers the card', async () => {
    const { client, link } = show()
    fireEvent.pointerEnter(link)
    await vi.advanceTimersByTimeAsync(30)
    fireEvent.pointerLeave(link)
    await vi.advanceTimersByTimeAsync(500)
    expect(RecipeAPI.prefetchRecipe).not.toHaveBeenCalled()
    expect(getRecipePreview(client, 'r1')).toBe(card)
  })
})
