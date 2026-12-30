import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import linkPreview, { config } from '../../netlify/edge-functions/link-preview'
import sitemap from '../../netlify/edge-functions/sitemap'

const RECIPE = {
  _id: 'r1',
  title: 'peanut "noodle" <b>salad</b>',
  description: 'Cold noodles.\nNo microwave.',
  recipeImage: 'https://img.test/a?alt=media&token=t',
  servingPrice: 128,
  totalTime: 30,
}

const fetchMock = vi.fn()
const page = (body: string) => ({
  ip: '203.0.113.7',
  next: vi.fn(async () => new Response(body, { headers: { etag: 'x', 'x-kept': '1' } })),
})
const preview = async (path: string, answer: Response) => {
  fetchMock.mockResolvedValue(answer)
  // The real page, so a change to its tags that breaks the swap fails here.
  const context = page(readFileSync('index.html', 'utf8'))
  const response = await linkPreview(new Request(`https://site.test${path}`), context)
  return { response, html: (await response?.text()) ?? '', context }
}
const contents = (html: string, id: string) =>
  [...html.matchAll(new RegExp(`"${id}"\\s+content="([^"]*)"`, 'g'))].map(m => m[1])

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  const env: Record<string, string> = { API_PROXY_TARGET: 'https://api.test', EDGE_PROXY_SECRET: 's' }
  vi.stubGlobal('Netlify', { env: { get: (name: string) => env[name] } })
})
afterEach(() => vi.unstubAllGlobals())

describe('link previews', () => {
  it("swaps the site's tags for the recipe's, escaped, with one of each", async () => {
    const { response, html } = await preview('/recipes/r1', Response.json(RECIPE))

    expect(response?.status).toBe(200)
    expect(response?.headers.get('etag')).toBeNull()
    expect(response?.headers.get('x-kept')).toBe('1')
    expect(html.match(/<title\b/g)).toHaveLength(1)
    expect(contents(html, 'og:title')).toEqual([
      'Peanut &quot;noodle&quot; &lt;b&gt;salad&lt;/b&gt; · Prepify',
    ])
    // "$1" in a replacement string would vanish.
    expect(contents(html, 'og:description')).toEqual([
      '$1.28 a serving, 30 min. Cold noodles. No microwave.',
    ])
    expect(contents(html, 'og:image')).toEqual(['https://img.test/a?alt=media&amp;token=t'])
    expect(contents(html, 'og:image:width')).toEqual([])
    expect(html).toContain('<div id="root">')
    // The app removes tags with this mark when it starts.
    expect(html.match(/<(title|meta|link)\b[^>]*data-rh-default/g)).toHaveLength(13)
    // Straight to the server, with the robot's own address for the rate limit.
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toBe('https://api.test/api/getRecipe?prefetch=1&id=r1')
    expect(init.headers).toEqual({ 'x-prepify-edge': 's', 'x-prepify-client-ip': '203.0.113.7' })
    expect(response?.headers.get('vary')).toBe('User-Agent')
  })

  it('describes a profile, with the site card when it has no photo', async () => {
    const { html } = await preview(
      '/u/cook',
      Response.json({ username: 'cook', displayName: 'Sam', bio: ' ', photoURL: null })
    )
    expect(contents(html, 'og:title')).toEqual(['Sam (@cook) · Prepify'])
    expect(contents(html, 'og:image')).toEqual(['https://prepifymeals.com/images/og-card.png'])
  })

  it('answers 404 only when the API says the recipe is gone', async () => {
    const missing = { error: 'Not found' }
    const gone = await preview('/recipes/r1', Response.json(missing, { status: 404 }))
    expect(gone.response?.status).toBe(404)
    expect(gone.response?.headers.get('x-robots-tag')).toBe('noindex')

    const hostGone = { status: 'error', message: 'Application not found' }
    for (const answer of [
      Response.json(missing, { status: 502 }),
      Response.json(hostGone, { status: 404 }),
      Response.json({}),
    ]) {
      const down = await preview('/recipes/r1', answer)
      expect(down.response).toBeUndefined()
      expect(down.context.next).not.toHaveBeenCalled()
    }
  })

  it('runs for link previewers and search engines, not for browsers', () => {
    const runsFor = new RegExp(config.header['user-agent'])
    for (const agent of [
      // iMessage
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0',
      'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
      'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
      'WhatsApp/2.23.20.0',
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      'Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)',
      'Mozilla/5.0 (compatible; Pinterestbot/1.0; +http://www.pinterest.com/bot.html)',
    ]) {
      expect(agent).toMatch(runsFor)
    }
    for (const agent of [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
      // People browsing inside these apps.
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [Pinterest/iOS]',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Snapchat/12.90.0.41',
    ]) {
      expect(agent).not.toMatch(runsFor)
    }
  })
})

describe('sitemap', () => {
  const list = (from: number, count: number) =>
    Response.json({
      recipeList: Array.from({ length: count }, (_, i) => ({ _id: `r${from + i}` })),
    })

  it('adds every recipe to the fixed pages', async () => {
    fetchMock.mockResolvedValueOnce(list(0, 50)).mockResolvedValueOnce(list(50, 3))
    const response = await sitemap(
      new Request('https://site.test/sitemap.xml'),
      page(readFileSync('public/sitemap.xml', 'utf8'))
    )
    const xml = await response!.text()
    expect(xml.match(/<loc>/g)).toHaveLength(6 + 53)
    expect(xml).toContain('<loc>https://prepifymeals.com/recipes/r52</loc>')
    expect(xml.trim().endsWith('</urlset>')).toBe(true)
  })

  it("leaves a HEAD alone, so an empty sitemap can't be kept", async () => {
    const head = new Request('https://site.test/sitemap.xml', { method: 'HEAD' })
    expect(await sitemap(head, page(''))).toBeUndefined()
  })

  it('throws when the API fails, so Netlify serves the fixed file', async () => {
    fetchMock.mockResolvedValue(Response.json({}, { status: 502 }))
    await expect(
      sitemap(new Request('https://site.test/sitemap.xml'), page('<urlset></urlset>'))
    ).rejects.toThrow('502')
  })
})
