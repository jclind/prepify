import { ClockIcon, CloseIcon, SearchIcon } from 'src/Components/icons'
import React, { FC, useState, useEffect, useRef, useId } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import './SearchRecipesInput.scss'
import { formatDuration } from 'src/util/formatDuration'
import { formatPrice } from 'src/util/formatPrice'
import { capitalize } from 'src/util/capitalize'
import RecipeRating from 'src/Components/RecipeRating/RecipeRating'
import RecipeAPI from 'src/api/recipes'
import { useDebounce } from 'src/hooks/useDebounce'
import { useScrollToTopOnFocus } from 'src/hooks/useScrollToTopOnFocus'
import { useRecipeImageSrcSet } from 'src/hooks/useRecipeImageSrcSet'
import { usePrefetchRecipe } from 'src/util/recipePrefetch'
import { RecipeSearchResponseType } from 'types'
import Skeleton from 'react-loading-skeleton'
import { skeletonBase as skeletonColor } from 'src/util/loadingStyles'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { RECIPES_PATH } from 'src/routes'
import { formatDietLabel } from 'src/recipeData/dietLabels'
import { TITLE_MAX_LENGTH } from 'src/util/recipeLimits'


function useOutsideAlerter(
  ref: React.RefObject<HTMLFormElement | null>,
  setVal: (val: boolean) => void
) {
  useEffect(() => {
    /**
     * Alert if clicked on outside of element
     */
    function handleClickOutside(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node | null)) {
        setVal(true)
      }
    }

    // Bind the event listener
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      // Unbind the event listener on clean up
      document.removeEventListener('mousedown', handleClickOutside)
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref])
}

// The thumb is about 50 px, so the smallest copy is plenty.
const ResultPhoto: FC<{ url: string }> = ({ url }) => {
  const { srcSet, onVariantError } = useRecipeImageSrcSet(url, 400)
  return (
    <img
      src={url}
      srcSet={srcSet}
      sizes={srcSet && '56px'}
      alt=''
      decoding='async'
      onError={onVariantError}
    />
  )
}

type SearchRecipesInputProps = {
  defaultVal?: string
  autoComplete: boolean
  /** On a phone, move the box to the top of the screen when it's tapped. */
  scrollToTopOnFocus?: boolean
}

const SearchRecipesInput: FC<SearchRecipesInputProps> = ({
  defaultVal,
  autoComplete,
  scrollToTopOnFocus = false,
}) => {
  const inputId = useId()
  const listboxId = useId()
  const optionId = (index: number) => `${listboxId}-option-${index}`
  const [searchRecipeVal, setSearchRecipeVal] = useState(defaultVal || '')
  // Follow the search in the URL when it changes, as on Back and Forward.
  useEffect(() => setSearchRecipeVal(defaultVal || ''), [defaultVal])
  const debouncedQuery = useDebounce(searchRecipeVal, 150)

  const trimmedQuery = debouncedQuery.trim()
  // No title is longer than TITLE_MAX_LENGTH, and the server 400s a longer
  // autocomplete query, so don't send one.
  const queryActive =
    autoComplete && trimmedQuery.length > 2 && trimmedQuery.length <= TITLE_MAX_LENGTH

  const { data, isFetching } = useQuery<RecipeSearchResponseType[]>({
    queryKey: ['recipe-autocomplete', trimmedQuery],
    queryFn: () => RecipeAPI.searchAutoCompleteRecipes(trimmedQuery),
    enabled: queryActive,
    // Going back over the same letters shows their results at once.
    staleTime: 60_000,
    // Keep the prior results visible while the next keystroke's query resolves,
    // so the dropdown doesn't blank-then-repopulate on every character.
    placeholderData: keepPreviousData,
  })

  const results = data ?? []
  // The server falls back to fuzzy matches when nothing contains the query
  // literally; detect that (no result contains the query) to show a gentle
  // "did you mean" affordance. Skipped mid-fetch to avoid a flash against the
  // previous query's results.
  const isCorrected =
    !isFetching &&
    results.length > 0 &&
    !results.some(r =>
      (r.title ?? '').toLowerCase().includes(trimmedQuery.toLowerCase())
    )

  const [isBlurred, setIsBlurred] = useState(true)

  // Whether the autocomplete popup is currently displayed. Drives the
  // conditional render below; keep them in lockstep so assistive tech and the
  // DOM never disagree. (`queryActive` already folds in the `autoComplete`
  // prop, so it isn't re-checked here.)
  const isOpen = !isBlurred && queryActive

  // True only while the popup actually contains the `role="listbox"` element —
  // i.e. we have results to navigate. Drives `aria-expanded`/`aria-controls`
  // together so we never claim an expanded combobox that owns no listbox (the
  // loading-skeleton and empty states render a popup but no listbox).
  const listboxOpen = isOpen && results.length > 0

  // Index of the option highlighted by keyboard navigation (-1 = none). The
  // active option is surfaced to AT via the input's `aria-activedescendant`
  // (focus stays on the input — the APG list-autocomplete combobox pattern),
  // not by moving DOM focus into the list.
  const [activeIndex, setActiveIndex] = useState(-1)

  const navigate = useNavigate()
  const { pathname, search } = useLocation()

  const wrapperRef = useRef<HTMLFormElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  useOutsideAlerter(wrapperRef, setIsBlurred)
  const scrollToTop = useScrollToTopOnFocus(wrapperRef, scrollToTopOnFocus)

  // Reset the keyboard highlight whenever the query changes or the popup
  // opens/closes, so a reopened dropdown never starts on a stale row.
  useEffect(() => {
    setActiveIndex(-1)
  }, [trimmedQuery, isOpen])

  // Clamp the highlight if a background refetch (same query) shrinks the result
  // set out from under it — otherwise `activeIndex` would point past the end,
  // leaving `aria-activedescendant` dangling at an id that's no longer in the
  // DOM. Only fires when actually out of range, so a same-size refetch keeps
  // the user's keyboard position.
  useEffect(() => {
    if (activeIndex >= results.length) setActiveIndex(-1)
  }, [results.length, activeIndex])

  // The highlighted result, by mouse or arrow keys, is the likely next page.
  const prefetchRecipe = usePrefetchRecipe()
  const activeRecipe = results[activeIndex]
  useEffect(
    () => (activeRecipe ? prefetchRecipe(activeRecipe) : undefined),
    [activeRecipe, prefetchRecipe]
  )

  // Keep the highlighted option scrolled into view within the (scrollable) list.
  useEffect(() => {
    if (activeIndex < 0 || !listRef.current) return
    const el = listRef.current.children[activeIndex] as HTMLElement | undefined
    el?.scrollIntoView?.({ block: 'nearest' })
  }, [activeIndex])

  // Combobox keyboard handling. Arrow/Home/End move the highlight via
  // `aria-activedescendant`; Enter activates the highlighted option (falling
  // back to a full search); Escape closes the popup.
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const count = results.length

    // The navigation keys share a guard (popup open with at least one option)
    // and all suppress the default; only the index math differs.
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      if (!isOpen || count === 0) return
      e.preventDefault()
      if (e.key === 'ArrowDown') setActiveIndex(i => (i + 1) % count)
      else if (e.key === 'ArrowUp') setActiveIndex(i => (i <= 0 ? count - 1 : i - 1))
      else if (e.key === 'Home') setActiveIndex(0)
      else setActiveIndex(count - 1)
      return
    }

    if (e.key === 'Enter') {
      if (isOpen && activeIndex >= 0 && results[activeIndex]) {
        // Preventing default suppresses the implicit form submit so we
        // navigate to the highlighted result instead of running a search.
        e.preventDefault()
        goToRecipe(results[activeIndex]._id)
      } else {
        handleSubmit(e)
      }
    } else if (e.key === 'Escape') {
      if (!isOpen) return
      setIsBlurred(true)
    }
  }

  // The single "activate a result" action, shared by the mouse-click and the
  // keyboard-Enter paths so the destination (and dropdown-close) can't drift
  // between them.
  const goToRecipe = (id: string) => {
    navigate(`/recipes/${id}`)
    setIsBlurred(true)
  }

  // Resolve the result row under a pointer event from its `data-recipe-id`.
  // Delegated to the stable results container rather than bound per-row: an
  // in-flight refetch (keepPreviousData, or a background refetch) can re-render
  // the list and replace the <li> mid-interaction, so a handler bound to a row
  // would fire on a node React has already detached. The container persists
  // across those swaps, so the bubbled event always lands. Returns the row's
  // id, or undefined for non-result targets (skeleton/empty/footer).
  const resolveRowId = (e: React.MouseEvent<HTMLDivElement>) =>
    (e.target as HTMLElement).closest<HTMLElement>('[data-recipe-id]')?.dataset
      .recipeId

  // Click (not mousedown) covers both mouse and keyboard (Enter/Space dispatches
  // a click); because activation is stateless it stays correct for the navbar's
  // SearchRecipesInput, which lives in the persistent <Layout> and is reused
  // across navigations.
  const handleResultActivate = (e: React.MouseEvent<HTMLDivElement>) => {
    const id = resolveRowId(e)
    if (id) goToRecipe(id)
  }

  // Sync the keyboard highlight to the hovered row so the mouse `:hover` and the
  // keyboard `.is-active` states (and `aria-activedescendant`) always name the
  // same option — never two highlighted rows at once.
  const handleResultHover = (e: React.MouseEvent<HTMLDivElement>) => {
    const id = resolveRowId(e)
    if (!id) return
    const index = results.findIndex(r => r._id === id)
    if (index >= 0) setActiveIndex(index)
  }

  const handleClear = () => {
    setSearchRecipeVal('')
    inputRef.current?.focus()
    // On the recipes page a search that's been run is in the URL. Take it off, or
    // the list stays filtered by words the box no longer shows.
    const params = new URLSearchParams(search)
    if (pathname === RECIPES_PATH && params.has('q')) {
      params.delete('q')
      navigate({ pathname, search: params.toString() })
    }
  }

  const handleSubmit = (e: React.SyntheticEvent) => {
    e.preventDefault()

    // Navigate with the *live* value, not the debounced `trimmedQuery` the
    // footer label quotes. This is intentional: submit is shared with Enter and
    // the top Search button, which must fire the freshest query — including
    // <3-char ones that never trigger the (debounced) autocomplete at all.
    // During the 150ms debounce window the footer can read the older query while
    // a click searches the newer one; that skew is one-directional (a click
    // always searches what's currently typed, never something staler) and
    // self-corrects, so it's preferred over making Enter search a stale value.
    // Send the text as typed. A slug round-trip used to strip hyphens, `&`,
    // apostrophes and accents, so "gluten-free" could never match its title.
    const q = searchRecipeVal.trim()
    // On the recipes page the filters are in the URL. Keep them, so searching
    // within a filter doesn't drop it.
    const params = new URLSearchParams(pathname === RECIPES_PATH ? search : '')
    params.delete('q')
    const parts = [q && `q=${encodeURIComponent(q)}`, params.toString()].filter(Boolean)
    navigate(parts.length ? `${RECIPES_PATH}?${parts.join('&')}` : RECIPES_PATH)
    setIsBlurred(true)
  }

  return (
    <form
      onSubmit={handleSubmit}
      className='search-recipes-form'
      ref={wrapperRef}
    >
      <label htmlFor={inputId} className='search-recipes-input-label'>
        <SearchIcon className='icon' />
        <input
          id={inputId}
          ref={inputRef}
          className='search-recipes-input'
          placeholder='Search All Recipes'
          aria-label='Search all recipes'
          role='combobox'
          aria-expanded={listboxOpen}
          aria-controls={listboxOpen ? listboxId : undefined}
          aria-autocomplete='list'
          aria-activedescendant={
            listboxOpen && activeIndex >= 0 ? optionId(activeIndex) : undefined
          }
          onChange={e => {
            setSearchRecipeVal(e.target.value)
            // Re-open after an Escape (or a prior submit): the user is typing
            // again, so suggestions should come back without a blur/refocus.
            setIsBlurred(false)
          }}
          value={searchRecipeVal}
          onFocus={() => {
            setIsBlurred(false)
            scrollToTop()
          }}
          onKeyDown={handleKeyDown}
        />
        {searchRecipeVal && (
          <div className='search-recipes-actions'>
            <button
              type='button'
              className='search-recipes-clear'
              aria-label='Clear search'
              onClick={handleClear}
            >
              <CloseIcon />
            </button>
            <button type='submit' className='search-recipes-btn btn btn--primary'>
              Search
            </button>
          </div>
        )}
      </label>
      {isOpen && (
        <div
          className='auto-complete-results'
          onClick={handleResultActivate}
          onMouseOver={handleResultHover}
        >
          {isFetching && results.length === 0 ? (
            <ul className='ac-list' aria-hidden='true'>
              {Array.from({ length: 4 }).map((_, i) => (
                // Loading placeholders deliberately do NOT use `.ac-item`: that
                // class is the interactive, navigable result row, and the
                // skeleton shares its `<ul>`. Selectors/tests (and a fast user)
                // targeting `.ac-item` must only ever hit a real result — never
                // a skeleton that looks clickable but isn't.
                <li className='ac-skeleton' key={i}>
                  <Skeleton
                    className='ac-skeleton__thumb'
                    baseColor={skeletonColor}
                  />
                  <div className='ac-skeleton__body'>
                    <Skeleton width='65%' baseColor={skeletonColor} />
                    <Skeleton width='40%' baseColor={skeletonColor} />
                  </div>
                </li>
              ))}
            </ul>
          ) : results.length === 0 ? (
            <div className='ac-empty'>
              <span className='ac-empty__title'>
                No matches for “{trimmedQuery}”
              </span>
              <span className='ac-empty__hint'>Press Enter to search anyway.</span>
            </div>
          ) : (
            <>
              {isCorrected && (
                <p className='ac-corrected'>
                  No exact match — showing similar recipes
                </p>
              )}
              <ul className='ac-list' role='listbox' id={listboxId} ref={listRef}>
                {results.map((recipe, index) => (
                  <li
                    key={recipe._id}
                    id={optionId(index)}
                    role='option'
                    aria-selected={index === activeIndex}
                    className={`ac-item${index === activeIndex ? ' is-active' : ''}`}
                    data-recipe-id={recipe._id}
                  >
                    <div className='ac-item__thumb'>
                      <Skeleton
                        className='ac-item__thumb-skeleton'
                        baseColor={skeletonColor}
                      />
                      <ResultPhoto url={recipe.recipeImage} />
                    </div>
                    <div className='ac-item__body'>
                      <span className='ac-item__title'>{capitalize(recipe.title)}</span>
                      <span className='ac-item__meta'>
                        <span className='ac-item__stat'>
                          <ClockIcon /> {formatDuration(recipe.totalTime)}
                        </span>
                        <RecipeRating rating={recipe.rating} />
                        {recipe.servingPrice > 0 && (
                          <span className='ac-item__stat'>
                            {formatPrice(recipe.servingPrice)}/serving
                          </span>
                        )}
                      </span>
                    </div>
                    <div className='ac-item__tags'>
                      {(recipe.nutritionLabels ?? []).slice(0, 2).map(tag => (
                        <span className='ac-item__tag' key={tag}>
                          {formatDietLabel(tag)}
                        </span>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
              <button
                type='button'
                className='ac-footer'
                onClick={handleSubmit}
              >
                <SearchIcon className='ac-footer__icon' />
                {/* Quote the *debounced* query, matching the results and the
                    empty-state above — the whole dropdown describes the query
                    that actually ran, so during the debounce window the footer
                    can't disagree with the "No matches for …" sibling. */}
                Search for “{trimmedQuery}”
              </button>
            </>
          )}
        </div>
      )}
    </form>
  )
}

export default SearchRecipesInput
