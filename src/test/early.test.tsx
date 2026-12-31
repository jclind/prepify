import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { http } from 'src/api/http-common'
import RecipeAPI from 'src/api/recipes'
import { browseFilters, browseParams, HOME_MEALS, homeMealParams } from 'src/api/recipeReads'
import type { RecipeCardType } from 'types'

vi.mock('firebase/auth', () => ({ getAuth: () => ({ currentUser: null }) }))
vi.mock('src/client/db', () => ({ auth: { currentUser: null } }))

const card = {
  _id: 'r1',
  title: 'Soup',
  recipeImage: 'https://img.test/soup.jpg',
  rating: { rateCount: 0, rateValue: 0 },
} as unknown as RecipeCardType

const answers = (path: string) =>
  path.includes('getTrendingRecipes') ? [card]
  : path.includes('api/recipes?') ? { recipeList: [card], total_results: 1 }
  : { _id: 'r1', recipeImage: card.recipeImage }

const fetched = vi.fn()
let status = 200
const land = async (url: string) => {
  window.history.replaceState(null, '', url)
  vi.resetModules()
  await import('src/early')
}
const viaApp = vi.fn()

beforeEach(() => {
  status = 200
  vi.stubGlobal('fetch', (url: string) => {
    fetched(url)
    return Promise.resolve(new Response(JSON.stringify(answers(url)), { status }))
  })
  http.defaults.adapter = async config => {
    viaApp(config.url)
    return { data: answers(config.url!), status: 200, statusText: 'OK', headers: {}, config }
  }
})
afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
  document.head.innerHTML = ''
  delete window.prepifyEarly
})

describe('what a landing page asks for before the app loads', () => {
  it('is everything Home shows a visitor, and the app does not ask again', async () => {
    await land('/')
    await RecipeAPI.getTrendingRecipes(4)
    for (const meal of HOME_MEALS) await RecipeAPI.getAllRecipes(homeMealParams(meal))
    expect(fetched).toHaveBeenCalledTimes(4)
    expect(viaApp).not.toHaveBeenCalled()

    // A refetch wants new data.
    await RecipeAPI.getTrendingRecipes(4)
    expect(viaApp).toHaveBeenCalledTimes(1)
  })

  it('is the recipe list with the filters in its URL', async () => {
    const search = '?q=mac%20%26%20cheese&dietTags=VEGAN,GLUTEN_FREE&cuisine=Middle%20Eastern&order=new&priceUnder=300&maxTime=30'
    await land(`/recipes${search}`)
    await RecipeAPI.getAllRecipes(browseParams(browseFilters(search)))
    await RecipeAPI.getRecipeFacets()
    expect(viaApp).not.toHaveBeenCalled()
  })

  it('is one recipe, once, so its view counts once', async () => {
    await land('/recipes/r1')
    await RecipeAPI.getRecipe('r1')
    expect(fetched).toHaveBeenCalledTimes(1)
    expect(viaApp).not.toHaveBeenCalled()
  })

  it('leaves a recipe to the app when signed in, which sends the token', async () => {
    localStorage.setItem('prepify:signed-in', '1')
    await land('/recipes/r1')
    expect(fetched).not.toHaveBeenCalled()
  })

  it('is nothing on other pages', async () => {
    await land('/recipes/r1/edit')
    await land('/about')
    expect(fetched).not.toHaveBeenCalled()
  })

  it('falls back to a normal request when it fails', async () => {
    status = 500
    await land('/')
    await expect(RecipeAPI.getTrendingRecipes(4)).resolves.toEqual([card])
    expect(viaApp).toHaveBeenCalledTimes(1)
  })
})

describe('the photo it preloads', () => {
  it('is the file the card then shows', async () => {
    vi.stubEnv('VITE_IMAGE_VARIANTS_ENABLED', 'true')
    card.recipeImage =
      'https://firebasestorage.googleapis.com/v0/b/b.appspot.com/o/recipeImages%2Fu%2Fsoup?alt=media&token=t'
    await land('/')
    const link = await waitFor(() => {
      const found = document.head.querySelector<HTMLLinkElement>('link[rel=preload]')
      expect(found).not.toBeNull()
      return found!
    })
    const { HomeRecipeCard: Card } = await import('src/pages/Home/HomeRecipeCard')
    const { container } = render(<Card recipe={card} />, { wrapper: MemoryRouter })
    const img = container.querySelector('img')!
    expect(img.srcset).toContain('soup_800x800')
    expect(link.imageSrcset ?? link.getAttribute('imagesrcset')).toBe(img.srcset)
    expect(link.imageSizes ?? link.getAttribute('imagesizes')).toBe(img.sizes)
    vi.unstubAllEnvs()
  })
})
