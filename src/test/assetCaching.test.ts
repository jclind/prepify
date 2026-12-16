import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (file: string) =>
  existsSync(file)
    ? readFileSync(file, 'utf8')
        .split('\n')
        .filter(line => line.trim() && !line.startsWith('#'))
    : []

// Netlify reads both files from the build. They only work as a pair: a year of
// caching on /assets/* is safe because a missing asset is a 404, not index.html.
describe('asset caching on Netlify', () => {
  it('lets browsers keep hashed assets, and nothing else', () => {
    expect(read('public/_headers')).toEqual([
      '/assets/*',
      '  Cache-Control: public, max-age=31536000, immutable',
    ])
  })

  it('answers a missing asset with a 404, ahead of the app fallback', () => {
    // Netlify uses the first rule that matches.
    expect(read('public/_redirects').map(rule => rule.split(/\s+/))).toEqual([
      ['/assets/*', '/index.html', '404'],
      ['/*', '/index.html', '200'],
    ])
  })
})
