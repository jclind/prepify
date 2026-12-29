// Asks for the landing page's recipes, and its first photos, while the app is
// still downloading. On a slow phone that's seconds sooner than React could.
// vite/earlyScript.ts bundles this into index.html, so everything it imports is
// in every page load: keep it small.
import { API_BASE_URL } from 'src/api/baseUrl'
import {
  browseFilters,
  browseParams,
  FACETS_PATH,
  HOME_MEALS,
  homeMealParams,
  recipePath,
  recipesPath,
  trendingPath,
} from 'src/api/recipeReads'
import {
  CARD_IMAGE_MAX_WIDTH,
  CARD_IMAGE_SIZES,
  HERO_IMAGE_SIZES,
  HOME_CARD_IMAGE_SIZES,
  recipeImageSrcSet,
} from 'src/util/recipeImageVariants'
import { wasSignedIn } from 'src/util/signedInHint'

type Photo = { recipeImage?: string }

const early: NonNullable<Window['prepifyEarly']> = (window.prepifyEarly = {})

const get = <T>(path: string): Promise<T | undefined> => {
  const answer = fetch(`${API_BASE_URL}/${path}`).then(
    res => (res.ok ? (res.json() as Promise<T>) : undefined)
  )
    .catch(() => undefined)
  early[path] = answer
  return answer
}

// Has to name the same files as the <img> that uses it, or both get downloaded.
const preload = (
  { recipeImage }: Photo,
  sizes: string,
  maxWidth?: number
) => {
  if (!recipeImage) return
  const link = document.createElement('link')
  link.rel = 'preload'
  link.as = 'image'
  link.fetchPriority = 'high'
  const srcSet = recipeImageSrcSet(recipeImage, maxWidth)
  if (srcSet) {
    link.imageSrcset = srcSet
    link.imageSizes = sizes
  } else link.href = recipeImage
  document.head.append(link)
}
// The cards on screen before any scrolling.
const cardsInView = innerWidth > 1100 ? 4 : innerWidth > 700 ? 2 : 1

const path = location.pathname.replace(/(.)\/$/, '$1')
const recipeId = path.match(/^\/recipes\/([^/]+)$/)?.[1]

if (path === '/') {
  void get<Photo[]>(trendingPath()).then(recipes =>
    recipes
      ?.slice(0, cardsInView)
      .forEach(recipe => preload(recipe, HOME_CARD_IMAGE_SIZES, CARD_IMAGE_MAX_WIDTH))
  )
  HOME_MEALS.forEach(meal => void get(recipesPath(homeMealParams(meal))))
} else if (path === '/recipes') {
  void get<{ recipeList: Photo[] }>(
    recipesPath(browseParams(browseFilters(location.search)))
  ).then(page =>
    page?.recipeList
      .slice(0, cardsInView)
      .forEach(recipe => preload(recipe, CARD_IMAGE_SIZES, CARD_IMAGE_MAX_WIDTH))
  )
  void get(FACETS_PATH)
} else if (recipeId && !wasSignedIn()) {
  // Signed in, the answer can depend on who's asking, so the app asks with a token.
  void get<Photo>(recipePath(recipeId)).then(
    recipe => recipe && preload(recipe, HERO_IMAGE_SIZES)
  )
}
