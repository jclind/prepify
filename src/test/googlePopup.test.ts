import { expect, it, vi } from 'vitest'
import { googlePopupResolver } from 'src/util/googlePopup'

vi.mock('firebase/auth', () => ({
  browserPopupRedirectResolver: class {},
  getAuth: vi.fn(),
}))

// Firebase's _getInstance, which every popup call goes through. It makes one
// instance per class, then checks the one it kept.
const Resolver = googlePopupResolver as unknown as new () => object
const cache = new Map<unknown, object>()
const getInstance = () => {
  const kept = cache.get(Resolver)
  if (kept) {
    if (!(kept instanceof Resolver)) throw new Error('Instance stored in cache mismatched with class')
    return kept
  }
  const made = new Resolver()
  cache.set(Resolver, made)
  return made
}

it('works for the second popup in a tab, with the iframe the page warmed up', () => {
  const warmed = new Resolver()
  expect(getInstance()).toBe(warmed)
  expect(getInstance()).toBe(warmed)
})
