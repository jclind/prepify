// The sitemap, with every public recipe in it. public/sitemap.xml lists the fixed
// pages, and this adds the recipes, so search engines find a new one without
// running the site's code. If the API can't be reached, they get the fixed pages.

type EdgeContext = { next: () => Promise<Response> }

const SITE_URL = 'https://prepifymeals.com'
const PER_PAGE = 50 // the most the API gives at once
const MAX_PAGES = 100
const API_TIMEOUT_MS = 4000

async function recipeIds(origin: string): Promise<string[]> {
  const ids = new Set<string>()
  for (let page = 0; page < MAX_PAGES; page++) {
    const response = await fetch(
      new URL(`/api/recipes?order=new&page=${page}&recipesPerPage=${PER_PAGE}`, origin),
      { signal: AbortSignal.timeout(API_TIMEOUT_MS) }
    )
    if (!response.ok) throw new Error(`recipes answered ${response.status}`)
    const { recipeList } = await response.json()
    for (const recipe of recipeList) ids.add(recipe._id)
    if (recipeList.length < PER_PAGE) break
  }
  return [...ids]
}

export default async (request: Request, context: EdgeContext) => {
  const ids = await recipeIds(new URL(request.url).origin)
  const page = await context.next()
  const recipes = ids
    .map(id => `  <url>\n    <loc>${SITE_URL}/recipes/${id}</loc>\n  </url>\n`)
    .join('')
  const xml = (await page.text()).replace('</urlset>', () => `${recipes}</urlset>`)
  return new Response(xml, {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      // Netlify keeps it for an hour. A deploy clears it.
      'cache-control': 'public, max-age=0, s-maxage=3600',
    },
  })
}

export const config = { path: '/sitemap.xml', cache: 'manual', onError: 'bypass' }
