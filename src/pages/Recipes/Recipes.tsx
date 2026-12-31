import { ChevronDownIcon, SearchOffIcon, SlidersIcon } from 'src/Components/icons'
import React, { FC, useCallback, useRef, useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import { TailSpin } from 'src/Components/TailSpin/TailSpin'
import { spinnerColor } from 'src/util/loadingStyles'
import { useDelayedLoading } from 'src/hooks/useDelayedLoading'
import { useModalFocus } from 'src/hooks/useModalFocus'
import './Recipes.scss'
import RecipeCard from 'src/Components/RecipeCard/RecipeCard'
import SearchRecipesInput from 'src/Components/SearchRecipesInput/SearchRecipesInput'
import SortDropdown from 'src/Components/SortDropdown/SortDropdown'
import { browseFilters } from 'src/api/recipeReads'
import { browseQuery, facetsQuery } from 'src/util/browseQuery'
import LoadError, { loadErrorView } from 'src/Components/LoadError/LoadError'
import { formatPrice } from 'src/util/formatPrice'
import { SITE_URL, DEFAULT_OG_IMAGE } from 'src/util/seo'
import { RECIPES_PATH } from 'src/routes'
import { dietLabelsOptions } from 'src/recipeData/dietLabels'
import cuisinesList from 'src/recipeData/cuisinesList'
import mealTypesList from 'src/recipeData/mealTypesList'

// One tap each, always in view. In cents a serving, and in minutes.
const PRICE_LIMITS = [200, 300]
const TIME_LIMITS = [30]

// A shared link can carry a limit that isn't one of ours. It gets a button too, so
// it can be seen and turned off.
const withCurrent = (limits: number[], current: number | null) =>
  current && !limits.includes(current)
    ? [...limits, current].sort((a, b) => a - b)
    : limits

const SORT_OPTIONS = [
  { value: 'popular', label: 'Popular' },
  { value: 'new', label: 'Newest' },
  { value: 'old', label: 'Oldest' },
  { value: 'cheapest', label: 'Cheapest' },
  { value: 'expensive', label: 'Priciest' },
  { value: 'shortest', label: 'Quickest' },
  { value: 'longest', label: 'Longest' },
]

const dietLabelOf = (value: string) =>
  dietLabelsOptions.find(o => o.value === value)?.label ??
  value.replace(/[-_]/g, ' ')

const Recipes: FC = () => {
  const location = useLocation()
  const navigate = useNavigate()
  // The URL is the only copy of the search and filters, so Back, Forward, and a
  // shared link always match what's on screen.
  const filters = browseFilters(location.search)
  const { query, sort, diets, cuisine, meals, priceUnder, maxTime } = filters

  const [drawerOpen, setDrawerOpen] = useState(false)
  const drawerPanelRef = useRef<HTMLDivElement>(null)
  const closeDrawer = useCallback(() => setDrawerOpen(false), [])
  useModalFocus(drawerOpen, drawerPanelRef, closeDrawer)

  const setFilters = (next: {
    sort?: string
    diets?: string[]
    cuisine?: string
    meals?: string[]
    priceUnder?: number | null
    maxTime?: number | null
  }) => {
    const params = new URLSearchParams(location.search)
    const s = next.sort ?? sort
    const d = next.diets ?? diets
    const c = next.cuisine ?? cuisine
    const m = next.meals ?? meals
    s && s !== 'popular' ? params.set('order', s) : params.delete('order')
    d.length ? params.set('dietTags', d.join(',')) : params.delete('dietTags')
    c ? params.set('cuisine', c) : params.delete('cuisine')
    m.length ? params.set('mealTypes', m.join(',')) : params.delete('mealTypes')
    // null turns a limit off, and leaving it out keeps it.
    const { priceUnder: price = priceUnder, maxTime: time = maxTime } = next
    price ? params.set('priceUnder', String(price)) : params.delete('priceUnder')
    time ? params.set('maxTime', String(time)) : params.delete('maxTime')
    navigate({ pathname: RECIPES_PATH, search: params.toString() })
  }

  const toggled = (list: string[], value: string) =>
    list.includes(value) ? list.filter(v => v !== value) : [...list, value]
  const changeSort = (value: string) => setFilters({ sort: value })
  const toggleDiet = (value: string) => setFilters({ diets: toggled(diets, value) })
  const changeCuisine = (value: string) =>
    setFilters({ cuisine: cuisine === value ? '' : value })
  const toggleMeal = (value: string) => setFilters({ meals: toggled(meals, value) })
  // Keeps the search term and the sort.
  const clearFilters = () =>
    setFilters({ diets: [], cuisine: '', meals: [], priceUnder: null, maxTime: null })
  // The empty state's way out: drops the search term and the sort too.
  const browseAll = () => navigate(RECIPES_PATH)

  const browse = browseQuery(filters)
  const recipesQuery = useInfiniteQuery({
    ...browse,
    // A new sort or filter keeps the old results on screen, dimmed, until its own
    // arrive. An empty result isn't kept: its message names the search it was for.
    placeholderData: previous =>
      previous?.pages[0]?.total_results ? previous : undefined,
  })
  const { data, isFetching, isPlaceholderData, error, fetchNextPage, hasNextPage } =
    recipesQuery

  // Falls back to the full curated list if the request hasn't resolved (or
  // failed) — better to over-offer than show none.
  const { data: facets } = useQuery(facetsQuery)
  const availableCuisines = facets
    ? cuisinesList.filter(c =>
        facets.cuisines.some(fc => fc.toLowerCase() === c.toLowerCase())
      )
    : cuisinesList

  const recipeList = data?.pages.flatMap(p => p.recipeList) ?? []
  const totalResults = data?.pages[0]?.total_results ?? null
  // The ones in the drawer. The price and time buttons show their own state.
  const activeFilterCount = diets.length + meals.length + (cuisine ? 1 : 0)
  const isFiltered = activeFilterCount > 0 || !!priceUnder || !!maxTime
  const hasResults = recipeList.length > 0
  const { failed, retrying } = loadErrorView(recipesQuery)
  const isInitialLoading = !data && !failed
  // Hold the skeleton grid behind a short delay (docs/design/loading-states.md)
  // so a cache hit resolves into cards without a one-frame flash. The empty state
  // is gated on totalResults === 0 (null while loading), so it can't flash here.
  const showInitialSkeleton = useDelayedLoading(isInitialLoading)

  return (
    <>
      <Helmet>
        <meta charSet='utf-8' />
        <title>Recipes · Prepify</title>
        <meta
          name='description'
          content="Find healthy and budget-friendly recipes on Prepify's search page. Get meal prices and nutrition info for easy meal planning. Cook delicious meals with our flavorful recipes."
        />
        <link rel='canonical' href={`${SITE_URL}/recipes`} />
        {/* Sole live-head meta source for this route (static index.html copies
            are stripped on JS boot). */}
        <meta property='og:type' content='website' />
        <meta property='og:title' content='Recipes · Prepify' />
        <meta
          property='og:description'
          content="Find healthy, budget-friendly recipes on Prepify — every recipe includes meal price and nutrition info."
        />
        <meta property='og:image' content={DEFAULT_OG_IMAGE} />
        <meta property='og:url' content={`${SITE_URL}/recipes`} />
        <meta name='twitter:card' content='summary_large_image' />
        <meta name='twitter:title' content='Recipes · Prepify' />
        <meta
          name='twitter:description'
          content="Find healthy, budget-friendly recipes on Prepify — every recipe includes meal price and nutrition info."
        />
        <meta name='twitter:image' content={DEFAULT_OG_IMAGE} />
      </Helmet>
      <div className='page recipes-page'>
        <header className='recipes-header'>
          <div className='recipes-header__row'>
            <h1>Recipes</h1>
            {/* Always here, so screen readers hear the count change. */}
            <span className='recipes-header__count' role='status'>
              {totalResults !== null &&
                !failed &&
                `${totalResults} ${totalResults === 1 ? 'recipe' : 'recipes'}`}
            </span>
          </div>
          <p>Healthy, budget-friendly meals with real prices per serving.</p>
        </header>

        <div className='recipes-toolbar'>
          <SearchRecipesInput defaultVal={query} autoComplete={true} />
          <button
            type='button'
            className='recipes-filters-btn'
            onClick={() => setDrawerOpen(true)}
          >
            <SlidersIcon /> Filters
            {activeFilterCount > 0 && (
              <span className='recipes-filters-btn__badge'>
                {activeFilterCount}
              </span>
            )}
          </button>

          <SortDropdown
            className='recipes-sort'
            options={SORT_OPTIONS}
            value={sort}
            onChange={changeSort}
          />
        </div>

        <div className='recipes-quick' role='group' aria-label='Price and time'>
          {withCurrent(PRICE_LIMITS, priceUnder).map(cents => (
            <button
              key={`price-${cents}`}
              type='button'
              className={`recipes-chip ${priceUnder === cents ? 'is-active' : ''}`}
              aria-pressed={priceUnder === cents}
              onClick={() => setFilters({ priceUnder: priceUnder === cents ? null : cents })}
            >
              Under {formatPrice(cents).replace('.00', '')}
            </button>
          ))}
          {withCurrent(TIME_LIMITS, maxTime).map(minutes => (
            <button
              key={`time-${minutes}`}
              type='button'
              className={`recipes-chip ${maxTime === minutes ? 'is-active' : ''}`}
              aria-pressed={maxTime === minutes}
              onClick={() => setFilters({ maxTime: maxTime === minutes ? null : minutes })}
            >
              {minutes} min or less
            </button>
          ))}
        </div>

        {activeFilterCount > 0 && (
          <div className='recipes-active'>
            {cuisine && (
              <button
                className='recipes-active__chip'
                onClick={() => changeCuisine(cuisine)}
              >
                {cuisine} ✕
              </button>
            )}
            {diets.map(d => (
              <button
                key={d}
                className='recipes-active__chip'
                onClick={() => toggleDiet(d)}
              >
                {dietLabelOf(d)} ✕
              </button>
            ))}
            {meals.map(m => (
              <button
                key={m}
                className='recipes-active__chip'
                onClick={() => toggleMeal(m)}
              >
                {m} ✕
              </button>
            ))}
            <button className='recipes-active__clear' onClick={clearFilters}>
              Clear all
            </button>
          </div>
        )}

        {failed ? (
          <LoadError
            // One tray per query: its remembered message can't carry over to
            // another sort or filter.
            key={JSON.stringify(browse.queryKey)}
            error={error}
            retrying={retrying}
            onRetry={
              recipesQuery.isFetchNextPageError ? () => void fetchNextPage() : undefined
            }
            className='recipes-load-error'
            ghost={
              <div className='recipes-grid'>
                {Array.from({ length: 4 }).map((_, i) => (
                  <RecipeCard key={i} recipe={null} loading={true} />
                ))}
              </div>
            }
          />
        ) : totalResults === 0 ? (
          <div className='recipes-empty'>
            <div className='recipes-empty__icon' aria-hidden='true'>
              <SearchOffIcon />
            </div>
            <h2 className='recipes-empty__title'>No recipes found</h2>
            <p className='recipes-empty__msg'>
              {query ? (
                <>
                  Nothing matched <strong>“{query}”</strong>
                  {isFiltered ? ' with these filters' : ''}. Try a
                  different search{isFiltered ? ' or loosen your filters' : ''}.
                </>
              ) : (
                'No recipes match these filters. Try removing one to see more.'
              )}
            </p>
            <div className='recipes-empty__actions'>
              {isFiltered && (
                <button
                  className='recipes-empty__btn recipes-empty__btn--ghost'
                  onClick={clearFilters}
                >
                  Clear filters
                </button>
              )}
              <button
                className='recipes-empty__btn recipes-empty__btn--primary'
                onClick={browseAll}
              >
                Browse all recipes
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Gives the results grid a heading so the card <h3>s don't skip a
                level under the page <h1> (visually hidden). */}
            <h2 className='sr-only'>Recipe results</h2>
            <div
              className={`recipes-grid ${isPlaceholderData ? 'is-stale' : ''}`.trim()}
              aria-busy={isPlaceholderData || undefined}
            >
              {showInitialSkeleton
                ? Array.from({ length: 8 }).map((_, i) => (
                    <RecipeCard key={i} recipe={null} loading={true} />
                  ))
                : recipeList.map(recipe => (
                    <RecipeCard key={recipe._id} recipe={recipe} />
                  ))}
            </div>

            {hasNextPage && hasResults && (
              <div className='recipes-load-more'>
                <button
                  className='load-more-btn'
                  onClick={() => fetchNextPage()}
                  disabled={isFetching}
                >
                  {isFetching ? (
                    <TailSpin
                      height='22'
                      width='22'
                      color={spinnerColor}
                      ariaLabel='loading'
                    />
                  ) : (
                    <>
                      Load more recipes <ChevronDownIcon />
                    </>
                  )}
                </button>
              </div>
            )}
          </>
        )}

        {drawerOpen && (
          <div className='recipes-drawer'>
            <div className='recipes-drawer__backdrop' onClick={closeDrawer} />
            <div
              ref={drawerPanelRef}
              tabIndex={-1}
              className='recipes-drawer__panel'
              role='dialog'
              aria-modal='true'
              aria-label='Filters'
            >
              <div className='recipes-drawer__head'>
                <h2>Filters</h2>
                <button onClick={closeDrawer} aria-label='Close filters'>
                  ✕
                </button>
              </div>
              <div className='recipes-drawer__body'>
                <section>
                  <h3>Diet</h3>
                  <div className='recipes-drawer__chips'>
                    {dietLabelsOptions.map(o => (
                      <button
                        key={o.value}
                        className={`recipes-chip ${
                          diets.includes(o.value) ? 'is-active' : ''
                        }`}
                        onClick={() => toggleDiet(o.value)}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </section>
                <section>
                  <h3>Cuisine</h3>
                  <div className='recipes-drawer__chips'>
                    {availableCuisines.map(c => (
                      <button
                        key={c}
                        className={`recipes-chip ${
                          cuisine === c ? 'is-active' : ''
                        }`}
                        onClick={() => changeCuisine(c)}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </section>
                <section>
                  <h3>Meal</h3>
                  <div className='recipes-drawer__chips'>
                    {mealTypesList.map(m => (
                      <button
                        key={m}
                        className={`recipes-chip ${
                          meals.includes(m) ? 'is-active' : ''
                        }`}
                        onClick={() => toggleMeal(m)}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </section>
              </div>
              <div className='recipes-drawer__foot'>
                <button
                  className='recipes-drawer__reset'
                  onClick={clearFilters}
                >
                  Reset
                </button>
                <button className='recipes-drawer__apply' onClick={closeDrawer}>
                  Show recipes
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  )
}

export default Recipes
