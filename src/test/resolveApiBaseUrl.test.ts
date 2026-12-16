import { expect, it } from 'vitest'
import { resolveApiBaseUrl } from 'src/api/http-common'

// Production sets VITE_API_URL to `same-origin`. If that stops resolving, every
// API call on the live site fails, and no other test uses the setting.
it.each([
  ['same-origin', 'https://prepifymeals.com'],
  ['https://api.prepifymeals.com', 'https://api.prepifymeals.com'],
  [undefined, 'http://localhost:4000'],
])('resolves VITE_API_URL=%s to %s', (configured, expected) => {
  expect(resolveApiBaseUrl(configured, 'https://prepifymeals.com')).toBe(expected)
})
