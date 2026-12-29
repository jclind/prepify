// Gives a shared recipe or profile link its own title, description and photo.
//
// Prepify renders in the browser, and the apps that build link previews
// (iMessage, Slack, Facebook) don't run JavaScript. They read index.html, whose
// tags describe the whole site, so every link looked the same. For them, and for
// search engines, this swaps those tags for the page's own and answers a real 404
// for a recipe that isn't there.
//
// `config.header` below limits it to those user agents, so a visitor's page load
// never runs it. If anything here fails, they get the page as it was.
//
// The tags match the ones SingleRecipe.tsx and PublicProfile.tsx render, and keep
// `data-rh-default`, so the app removes them when it starts (src/util/seo.ts).

type EdgeContext = { next: () => Promise<Response> }
type Preview = {
  type: 'article' | 'profile'
  title: string
  description: string
  image?: string | null
  path: string
}

const SITE_URL = 'https://prepifymeals.com'
const DEFAULT_IMAGE = `${SITE_URL}/images/og-card.png`
const MAX_DESCRIPTION = 200
const API_TIMEOUT_MS = 4000

const escapeHtml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const shorten = (text: string) => {
  const line = text.replace(/\s+/g, ' ').trim()
  if (line.length <= MAX_DESCRIPTION) return line
  return `${line.slice(0, MAX_DESCRIPTION).replace(/\s+\S*$/, '')}…`
}

function recipePreview(recipe: {
  _id: string
  title: string
  description?: string
  recipeImage?: string
  servingPrice?: number
  totalTime?: number
}): Preview {
  // The price is what sets Prepify apart, so it goes first.
  const facts = [
    recipe.servingPrice ? `$${(recipe.servingPrice / 100).toFixed(2)} a serving` : '',
    recipe.totalTime ? `${recipe.totalTime} min` : '',
  ].filter(Boolean)
  return {
    type: 'article',
    title: `${recipe.title.charAt(0).toUpperCase()}${recipe.title.slice(1)} · Prepify`,
    description: [facts.join(', '), recipe.description].filter(Boolean).join('. '),
    image: recipe.recipeImage,
    path: `/recipes/${recipe._id}`,
  }
}

function profilePreview(profile: {
  username: string
  displayName: string
  bio?: string
  photoURL?: string | null
}): Preview {
  const { username, displayName, bio, photoURL } = profile
  const name = displayName === username ? `@${username}` : `${displayName} (@${username})`
  return {
    type: 'profile',
    title: `${name} · Prepify`,
    description:
      bio?.trim() ||
      `${displayName}'s budget-friendly, healthy recipes on Prepify, with meal price and nutrition info.`,
    image: photoURL,
    path: `/u/${username}`,
  }
}

function tagsFor({ type, title, description, image, path }: Preview): string {
  const url = SITE_URL + path
  const text = shorten(description)
  const meta = (key: 'name' | 'property', id: string, content: string) =>
    `<meta ${key}="${id}" content="${escapeHtml(content)}" data-rh-default>`
  return [
    `<title data-rh-default>${escapeHtml(title)}</title>`,
    `<link rel="canonical" href="${escapeHtml(url)}" data-rh-default>`,
    meta('name', 'description', text),
    meta('property', 'og:site_name', 'Prepify'),
    meta('property', 'og:type', type),
    meta('property', 'og:title', title),
    meta('property', 'og:description', text),
    meta('property', 'og:image', image || DEFAULT_IMAGE),
    meta('property', 'og:url', url),
    meta('name', 'twitter:card', 'summary_large_image'),
    meta('name', 'twitter:title', title),
    meta('name', 'twitter:description', text),
    meta('name', 'twitter:image', image || DEFAULT_IMAGE),
  ].join('\n    ')
}

export default async (request: Request, context: EdgeContext) => {
  const { pathname, origin } = new URL(request.url)
  const [, section, segment] = pathname.split('/')
  const id = encodeURIComponent(decodeURIComponent(segment))
  const isRecipe = section === 'recipes'
  // Through the site's own /api, so api-proxy.ts handles reaching the server.
  // `prefetch=1` keeps a robot from counting as a view.
  const api = isRecipe
    ? `/api/getRecipe?prefetch=1&id=${id}`
    : `/api/getPublicProfile?username=${id}`
  const answer = await fetch(new URL(api, origin), {
    signal: AbortSignal.timeout(API_TIMEOUT_MS),
  })
  // Only a 404 means it's gone. Anything else is our trouble, and a search engine
  // told 404 during an outage would drop the page.
  if (!answer.ok && answer.status !== 404) return

  const page = await context.next()
  const html = await page.text()
  const headers = new Headers(page.headers)
  for (const name of ['content-length', 'content-encoding', 'etag']) headers.delete(name)
  if (answer.status === 404) {
    headers.set('x-robots-tag', 'noindex')
    return new Response(html, { status: 404, headers })
  }

  const data = await answer.json()
  const tags = tagsFor(isRecipe ? recipePreview(data) : profilePreview(data))
  return new Response(
    html
      .replace(/<meta\b[^>]*\bdata-rh-default\b[^>]*>\s*/g, '')
      // A function, so "$1.28" in a description isn't read as a replacement pattern.
      .replace(/<title\b[^>]*\bdata-rh-default\b[^>]*>[^<]*<\/title>/, () => tags),
    { status: page.status, headers }
  )
}

export const config = {
  path: ['/recipes/:id', '/u/:username'],
  header: {
    'user-agent':
      '(facebookexternalhit|Facebot|Twitterbot|Slackbot|LinkedInBot|Discordbot|WhatsApp|TelegramBot|Pinterest|redditbot|SkypeUriPreview|Snapchat|Cardyb|Mastodon|Iframely|Embedly|Applebot|[Gg]ooglebot|[Bb]ingbot|DuckDuckBot)',
  },
  onError: 'bypass',
}
