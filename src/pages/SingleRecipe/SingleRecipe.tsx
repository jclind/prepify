import { ArrowLeftIcon, CheckCircleIcon, ClockIcon, GroupAddIcon, MinusIcon, PlusIcon, ShareIcon, ShoppingBasketIcon, StarFilledIcon, StarOutlineIcon, TagIcon } from 'src/Components/icons'
import React, { FC, useState, useEffect, useMemo, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation, useParams, Link } from 'react-router-dom'
import { isAxiosError } from 'axios'
import { Helmet } from 'react-helmet-async'
import Skeleton from 'react-loading-skeleton'
import { skeletonBase as skeletonColor } from 'src/util/loadingStyles'
import 'react-loading-skeleton/dist/skeleton.css'

import './SingleRecipe.scss'

import NutritionData from 'src/pages/SingleRecipe/DataSections/NutritionData/NutritionData'
import RecipeControls from 'src/pages/SingleRecipe/DataSections/RecipeControls/RecipeControls'
import MadeRecipeBtn from 'src/pages/SingleRecipe/Buttons/MadeRecipeBtn'
import SaveControl from 'src/Components/AddToCollection/SaveControl'
import AddRatingBtn from 'src/pages/SingleRecipe/Buttons/AddRatingBtn'
import PrintRecipeBtn from 'src/pages/SingleRecipe/Buttons/PrintRecipeBtn'
import RatingsAndReviews from 'src/pages/SingleRecipe/DataSections/RatingsAndReviews/RatingsAndReviews'
import ReviewCardSkeleton from 'src/pages/SingleRecipe/DataSections/RatingsAndReviews/Reviews/ReviewCardSkeleton'
import RecipeNotFound from 'src/pages/SingleRecipe/RecipeNotFound/RecipeNotFound'
import PrintableRecipe from 'src/pages/SingleRecipe/PrintableRecipe/PrintableRecipe'
import ReportControl from 'src/Components/ReportControl/ReportControl'
import AdminRecipeControls from 'src/Components/AdminRecipeControls/AdminRecipeControls'
import { SITE_URL, DEFAULT_OG_IMAGE } from 'src/util/seo'
import { shareLink } from 'src/util/shareLink'
import UserAvatar from 'src/Components/UserAvatar/UserAvatar'

import { useDelayedLoading } from 'src/hooks/useDelayedLoading'
import { updateIngredients } from 'src/util/updateIngredients'
import { getPrefetchedRecipe, getRecipePreview } from 'src/util/recipePrefetch'
import { capitalize } from 'src/util/capitalize'
import { formatRating } from 'src/util/formatRating'
import { formatMonthYear } from 'src/util/formatDate'
import { formatPrice } from 'src/util/formatPrice'
import { formatIngredientQuantity } from 'src/util/formatQuantity'
import { MAX_SERVINGS } from 'src/util/recipeLimits'
import { readRememberedServings, rememberServings } from 'src/util/servingsMemory'
import { RECIPES_PATH } from 'src/routes'
import { useRecipeImageSrcSet } from 'src/hooks/useRecipeImageSrcSet'
import { HERO_IMAGE_SIZES } from 'src/util/recipeImageVariants'

import { IngredientsType, InstructionsType, RecipeType } from 'types'
import RecipeAPI from 'src/api/recipes'
import { useUid } from 'src/hooks/useUid'
import { serializeRecipeJsonLd } from 'src/pages/SingleRecipe/buildRecipeJsonLd'


// Keyed by recipe, so going straight from one to another starts over: the servings,
// the checked ingredients, the reviews, and a half-written one all belong to the
// recipe they were for.
const SingleRecipe: FC = () => {
  const { recipeId } = useParams<{ recipeId: string }>()
  return <RecipePage key={recipeId} recipeId={recipeId} />
}

const RecipePage: FC<{ recipeId: string | undefined }> = ({ recipeId }) => {
  // The filters on the browse page, when that's where the user came from (RecipeCard).
  const recipesSearch: string = useLocation().state?.recipesSearch ?? ''

  const queryClient = useQueryClient()
  const { data: fetchedRecipe, isPending, isError } = useQuery({
    queryKey: ['recipe', recipeId],
    // Map a 404 to null instead of throwing: a missing recipe is a definitive
    // "not found", not a transient failure, so it should render RecipeNotFound
    // immediately rather than burning the query's retry budget (~7s) and then
    // showing a generic error. Other failures still throw → normal retry path.
    queryFn: async () => {
      try {
        return await RecipeAPI.getRecipe(recipeId!)
      } catch (err) {
        if (isAxiosError(err) && err.response?.status === 404) return null
        throw err
      }
    },
    enabled: !!recipeId,
    // Fetched while the pointer was on the link. This request still runs, to
    // count the view and pick up anything newer.
    placeholderData: () => getPrefetchedRecipe(queryClient, recipeId),
    // Each fetch counts a view, and coming back to the tab isn't one.
    refetchOnWindowFocus: false,
  })

  const loading = isPending
  // Per docs/design/loading-states.md: gate the body skeletons behind a short
  // delay so a warm/cached recipe fills in without a one-frame skeleton flash.
  // The `!loading &&` content-reveal guards below stay on `loading` itself — only
  // the skeleton-vs-content swaps read `showSkeleton`. All content branches are
  // null-safe (ingredients/instructions `?? []`, `currRecipe?.…`), so the brief
  // blank frame before the skeleton is due renders cleanly.
  const showSkeleton = useDelayedLoading(isPending)
  const recipe404 =
    !isPending && !isError && (!fetchedRecipe || !fetchedRecipe.title)
  const recipeError = isError ? 'Failed to load recipe. Please try again.' : null
  const currRecipe: RecipeType | null =
    !isPending && fetchedRecipe && fetchedRecipe.title ? fetchedRecipe : null

  // The top of the page, which fills in from the card that was clicked while the
  // rest loads.
  const top = currRecipe ?? (loading ? getRecipePreview(queryClient, recipeId) : undefined)

  const [servingSize, setServingSize] = useState(0)
  // Draft string for the servings input so the field can be cleared or hold an
  // in-progress value while typing; the committed numeric value is servingSize.
  const [servDraft, setServDraft] = useState('')
  const [checked, setChecked] = useState<Set<string>>(new Set())
  // Hero image: hold the skeleton until the image has actually decoded (onLoad),
  // not just until the recipe JSON arrives. Otherwise the skeleton clears the
  // instant `loading` flips and you watch the image paint in top-down over an
  // empty box. Reset when the image URL changes (navigating between recipes).
  const [heroLoaded, setHeroLoaded] = useState(false)
  useEffect(() => {
    setHeroLoaded(false)
  }, [top?.recipeImage])
  const { srcSet: heroSrcSet, onVariantError: onHeroVariantError } =
    useRecipeImageSrcSet(top?.recipeImage)
  const printedRef = useRef<HTMLDivElement>(null)

  // Derived, not stored: a copy in state only recomputed when servingSize
  // changed, so moving between two recipes with the same servings kept the
  // first recipe's ingredients on screen.
  const ingredients = useMemo<IngredientsType[]>(() => {
    if (!currRecipe) return []
    if (servingSize <= 0) return currRecipe.ingredients ?? []
    return updateIngredients(currRecipe.ingredients ?? [], currRecipe.servings, servingSize)
  }, [currRecipe, servingSize])

  useEffect(() => {
    if (fetchedRecipe && fetchedRecipe.title) {
      setServingSize(
        readRememberedServings(fetchedRecipe._id, fetchedRecipe.servings) ??
          fetchedRecipe.servings
      )
    }
  }, [fetchedRecipe])

  // Keep the input's draft in sync when servingSize changes elsewhere (initial
  // load, the +/− steppers) without clobbering what the user is typing.
  useEffect(() => {
    setServDraft(servingSize ? String(servingSize) : '')
  }, [servingSize])

  const toggleChecked = (id: string) => {
    setChecked(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }
  // The only place a serving size is remembered: the reader changed it (D8).
  const changeServings = (n: number) => {
    if (n < 1 || n > MAX_SERVINGS) return
    setServingSize(n)
    if (currRecipe) rememberServings(currRecipe._id, currRecipe.servings, n)
  }

  const hold = showSkeleton ? '' : 'sk-hold'
  const textSkeleton = (width: string) => (
    <Skeleton inline baseColor={skeletonColor} width={width} containerClassName={hold} />
  )

  const eyebrow = top
    ? [top.cuisine, top.mealTypes?.[0]].filter(Boolean).join(' · ')
    : ''
  const ratingCount = top?.rating?.rateCount ?? 0
  const servPrice = top?.servingPrice ?? 0
  const hasPrice = servPrice > 0
  const currUID = useUid()
  const isOwner = !!currUID && !!currRecipe?.userId && currUID === currRecipe.userId
  const instructions = currRecipe?.instructions ?? []

  const pageUrl =
    typeof window !== 'undefined' ? window.location.href : ''
  // Pre-serialized (and `</script>`-escaped) so the raw string can go straight into
  // the ld+json script tag below — see serializeRecipeJsonLd for why the escape matters.
  const recipeJsonLd = currRecipe ? serializeRecipeJsonLd(currRecipe, pageUrl) : null

  // Social/meta values for this recipe. Canonical is built from the production
  // origin (not window.location, which is localhost in dev) so crawlers resolve it.
  const recipeName = currRecipe?.title ? capitalize(currRecipe.title) : ''
  const recipeTitleTag = loading && !top
    ? 'Loading recipe… · Prepify'
    : top?.title
    ? `${capitalize(top.title)} · Prepify`
    : 'Recipe not found · Prepify'
  const recipeCanonical = currRecipe
    ? `${SITE_URL}/recipes/${currRecipe._id}`
    : ''
  const recipeOgImage = currRecipe?.recipeImage || DEFAULT_OG_IMAGE

  const renderIngredient = (ingr: IngredientsType) => {
    if ('parsedIngredient' in ingr) {
      const { quantity, minQty, maxQty, unit, ingredient, comment } =
        ingr.parsedIngredient
      const isChecked = checked.has(ingr.id)
      const image = ingr.ingredientData?.imagePath
      return (
        // The checkbox role/keyboard handler lives on an inner <div>, not the
        // <li>: `role="checkbox"` isn't allowed on a list item and stripping the
        // <li>'s implicit listitem role breaks the parent <ul>. The `.ing`
        // styling stays on the interactive element, so layout is unchanged.
        <li key={ingr.id}>
          <div
            className={`ing ${isChecked ? 'checked' : ''}`}
            role='checkbox'
            aria-checked={isChecked}
            tabIndex={0}
            onClick={() => toggleChecked(ingr.id)}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                toggleChecked(ingr.id)
              }
            }}
          >
            <span className='box'>{isChecked ? <CheckCircleIcon /> : null}</span>
            <span className='thumb'>
              {image ? (
                <img src={image} alt={ingredient ?? ''} loading='lazy' />
              ) : (
                <ShoppingBasketIcon className='no-img' />
              )}
            </span>
            <span className='ing-text'>
              <span className='qty'>
                {formatIngredientQuantity(quantity, minQty, maxQty)}
                {unit ? ` ${unit}` : ''}
              </span>{' '}
              <span className='name'>
                {ingredient}
                {comment ? `, ${comment}` : ''}
              </span>
            </span>
          </div>
        </li>
      )
    }
    return (
      <li key={ingr.id} className='ing-group-label'>
        {ingr.label.replace(/:/g, '')}
      </li>
    )
  }

  const renderInstruction = (instr: InstructionsType) => {
    if ('content' in instr) {
      return (
        <li key={instr.id} className='step'>
          <span className='num'>{instr.index}</span>
          <p>{instr.content}</p>
        </li>
      )
    }
    return (
      <li key={instr.id} className='step-group-label'>
        {instr.label.replace(/:/g, '')}
      </li>
    )
  }

  return (
    <>
      <Helmet>
        <meta charSet='utf-8' />
        <title>{recipeTitleTag}</title>
        {currRecipe?.description && (
          <meta name='description' content={currRecipe.description} />
        )}
        {/*
          Per-recipe Open Graph / Twitter. This is the sole live-head meta source
          for the route once the static index.html fallbacks (data-rh-default)
          are stripped on JS boot — React 19 hoists these natively and does not
          merge across <Helmet> instances, so there's exactly one of each tag.

          Each tag is its own conditional (rather than one fragment) on purpose:
          react-helmet-async expects direct, valid head-element children, so a
          wrapping <>…</> fragment here is not reliably handled.
        */}
        {currRecipe && <meta property='og:type' content='article' />}
        {currRecipe && <link rel='canonical' href={recipeCanonical} />}
        {currRecipe && <meta property='og:url' content={recipeCanonical} />}
        {currRecipe && (
          <meta name='twitter:card' content='summary_large_image' />
        )}
        {recipeName && (
          <meta property='og:title' content={`${recipeName} · Prepify`} />
        )}
        {recipeName && (
          <meta name='twitter:title' content={`${recipeName} · Prepify`} />
        )}
        {currRecipe?.description && (
          <meta property='og:description' content={currRecipe.description} />
        )}
        {currRecipe?.description && (
          <meta name='twitter:description' content={currRecipe.description} />
        )}
        {currRecipe && (
          <meta property='og:image' content={recipeOgImage} />
        )}
        {currRecipe && (
          <meta name='twitter:image' content={recipeOgImage} />
        )}
        {recipeJsonLd && (
          <script type='application/ld+json'>{recipeJsonLd}</script>
        )}
      </Helmet>

      {recipeError ? (
        <div className='recipe-fetch-error'>{recipeError}</div>
      ) : recipe404 ? (
        <RecipeNotFound />
      ) : (
        <div className='page single-recipe-page'>
          <div className='sr-controls'>
            <Link
              to={{ pathname: RECIPES_PATH, search: recipesSearch }}
              className='sr-back'
            >
              <ArrowLeftIcon /> All recipes
            </Link>
            {/* Quick-access report kebab (the quiet footer link below stays too).
                Hidden for the owner; logged-out clicks nudge to log in. */}
            {currRecipe && (
              <div className='sr-corner'>
                {/* A recipe held for review or taken down is "not found" for
                    everyone the link would go to. */}
                {(currRecipe.status ?? 'active') === 'active' && (
                  <button
                    type='button'
                    className='sr-share'
                    onClick={() =>
                      shareLink(
                        {
                          title: recipeTitleTag,
                          url: `${window.location.origin}/recipes/${currRecipe._id}`,
                        },
                        'Recipe link copied.'
                      )
                    }
                  >
                    <ShareIcon /> Share
                  </button>
                )}
                {!isOwner && (
                  <ReportControl
                    variant='menu'
                    target={{ targetType: 'recipe', recipeId: currRecipe._id }}
                  />
                )}
              </div>
            )}
          </div>

          {currRecipe && (
            <RecipeControls
              recipeId={currRecipe._id}
              recipeUserId={currRecipe.userId}
              recipeTitle={currRecipe.title}
              views={currRecipe.views}
              numTimesSaved={currRecipe.numTimesSaved}
              numTimesMade={currRecipe.numTimesMade}
            />
          )}

          <header className='hero'>
            <div className='hero-img'>
              {top?.recipeImage && (
                <img
                  src={top.recipeImage}
                  srcSet={heroSrcSet}
                  sizes={heroSrcSet ? HERO_IMAGE_SIZES : undefined}
                  alt={top.title}
                  title={top.title}
                  loading='eager'
                  fetchPriority='high'
                  decoding='async'
                  // `heroLoaded` is reset in a passive effect when the recipe
                  // image changes (navigating between recipes). If the new image
                  // is cached, its load can fire before that effect resets — or
                  // be missed entirely — leaving the skeleton stuck over a decoded
                  // image. Re-check `complete` on each commit to close that race.
                  ref={node => {
                    if (node?.complete && node.naturalWidth > 0 && !heroLoaded) {
                      setHeroLoaded(true)
                    }
                  }}
                  onLoad={() => setHeroLoaded(true)}
                  onError={onHeroVariantError}
                  className={heroLoaded ? 'is-loaded' : ''}
                />
              )}
              {(!top?.recipeImage || !heroLoaded) && (
                <Skeleton baseColor={skeletonColor} className='img-skeleton' />
              )}
            </div>
            <div className='hero-text'>
              {/* The rating sits on the label's line, so a rated recipe is no taller
                  than its loading skeleton. The full breakdown still lives in
                  Ratings & Reviews. Only shown once rated. */}
              {(loading || eyebrow || ratingCount > 0) && (
                <div className='eyebrow-row'>
                  {loading && !eyebrow && (
                    <div className='eyebrow'>{textSkeleton('9rem')}</div>
                  )}
                  {eyebrow && <div className='eyebrow'>{eyebrow}</div>}
                {ratingCount > 0 && (
                  <div className='hero-rating' aria-label={`Rated ${formatRating(top?.rating?.rateValue ?? 0, ratingCount)} out of 5 from ${ratingCount} ratings`}>
                    <StarFilledIcon className='hr-star' aria-hidden='true' />
                    <span className='hr-val'>
                      {formatRating(top?.rating?.rateValue ?? 0, ratingCount)}
                    </span>
                    <span className='hr-count'>
                      · {ratingCount} {ratingCount === 1 ? 'rating' : 'ratings'}
                    </span>
                  </div>
                )}
                </div>
              )}
              <h1>
                {/* Render the skeletons through the whole load so the text is
                    reserved from frame 1; the flash-guard delay only holds them
                    invisible (sk-hold). Their line counts match most recipes at
                    each width, so the action bar below stays put. */}
                {!top && loading ? (
                  <span data-testid='header-loading'>
                    <span className='title-skeleton'>{textSkeleton('90%')}</span>
                    <span className='title-skeleton'>{textSkeleton('55%')}</span>
                  </span>
                ) : (
                  capitalize(top?.title || '')
                )}
              </h1>
              {loading ? (
                <div className='description'>
                  {['100%', '95%', '100%', '60%'].map((width, i) => (
                    <div key={i}>{textSkeleton(width)}</div>
                  ))}
                </div>
              ) : (
                <p className='description'>{currRecipe?.description}</p>
              )}
              {loading && (
                <div className='author-row'>
                  <Skeleton
                    baseColor={skeletonColor}
                    inline
                    circle
                    width={28}
                    height={28}
                    containerClassName={`avatar-skeleton ${hold}`}
                  />
                  {textSkeleton('10rem')}
                </div>
              )}
              {currRecipe && (
                <Link
                  to={`/u/${currRecipe.authorUsername}`}
                  className='author-row'
                  aria-label={`View @${currRecipe.authorUsername}'s profile`}
                >
                  <UserAvatar
                    photoURL={currRecipe.authorPhotoURL}
                    seed={currRecipe.authorUsername}
                    className='avatar'
                    ariaHidden
                  />
                  <span className='author-text'>
                    by <strong>@{currRecipe.authorUsername}</strong>
                    {currRecipe.createdAt && formatMonthYear(currRecipe.createdAt) && (
                      <> · {formatMonthYear(currRecipe.createdAt)}</>
                    )}
                  </span>
                </Link>
              )}
            </div>
          </header>

          <div className='action-bar'>
            <div className='meta'>
              <div className='m-item'>
                <span className='m-top'>
                  <ClockIcon className='m-ic' />
                  <span className='m-v'>
                    {!top && loading ? textSkeleton('3.9em') : `${top?.totalTime ?? '—'} min`}
                  </span>
                </span>
                <span className='m-l'>Total time</span>
              </div>
              <div className='m-item'>
                <span className='m-top'>
                  <GroupAddIcon className='m-ic' />
                  <span className='m-v'>
                    {loading ? textSkeleton('0.65em') : servingSize || currRecipe?.servings || '—'}
                  </span>
                </span>
                <span className='m-l'>Servings</span>
              </div>
              {(!top && loading) || hasPrice ? (
                <div className='m-item m-cost'>
                  <span className='m-top'>
                    <TagIcon className='m-ic' />
                    <span className='m-v'>
                      {hasPrice ? formatPrice(servPrice) : textSkeleton('2.9em')}
                    </span>
                  </span>
                  <span className='m-l'>Per serving</span>
                </div>
              ) : (
                <div className='m-item'>
                  <span className='m-top'>
                    <StarOutlineIcon className='m-ic' />
                    <span className='m-v'>
                      {ratingCount > 0
                        ? formatRating(top?.rating?.rateValue ?? 0, ratingCount)
                        : '—'}
                    </span>
                  </span>
                  <span className='m-l'>{ratingCount > 0 ? `(${ratingCount})` : 'No ratings'}</span>
                </div>
              )}
            </div>
            <div
              className={`sr-actions ${
                loading && !showSkeleton ? 'sk-hold' : ''
              }`}
            >
              {loading ? (
                // Reserve the Save/Rate/Print row from frame 1 so the action bar
                // doesn't grow (and the buttons don't pop in) when the recipe
                // resolves. Held invisible until the flash-guard delay elapses.
                // Widths/height match the real Save/Rate/Print buttons (107/106/
                // 109 × 43) so the row is pixel-identical on swap. `inline` drops
                // react-loading-skeleton's trailing <br> (whose line-box otherwise
                // inflates the wrapper to ~62px and grows the whole action bar);
                // the class goes on the wrapper (the flex item) via containerClassName.
                [107, 106, 109].map((w, i) => (
                  <Skeleton
                    key={i}
                    baseColor={skeletonColor}
                    inline
                    containerClassName='action-btn-skeleton'
                    width={w}
                    height='100%'
                    borderRadius={12}
                  />
                ))
              ) : (
                currRecipe && (
                  <>
                    <SaveControl
                      recipeId={currRecipe._id}
                      variant='button'
                      className='save-recipe'
                      triggerClassName='save-recipe-btn btn'
                      align='left'
                    />
                    <AddRatingBtn recipeId={currRecipe._id} />
                    <PrintRecipeBtn printedRef={printedRef} />
                  </>
                )
              )}
            </div>
          </div>

          {currRecipe && <AdminRecipeControls recipe={currRecipe} />}

          <div className='body'>
            <section className='card ingredients-card'>
              <div className='sec-head'>
                <h2>Ingredients</h2>
                {loading ? (
                  // Placeholder for the servings stepper so the head row keeps
                  // its height and the pill doesn't pop in on load. Held until
                  // the flash-guard delay elapses.
                  <Skeleton
                    baseColor={skeletonColor}
                    inline
                    containerClassName={`servings-pill-skeleton ${
                      showSkeleton ? '' : 'sk-hold'
                    }`}
                    width={145}
                    height={38}
                    borderRadius={999}
                  />
                ) : (
                  <div className='servings-pill'>
                    <button
                      type='button'
                      className='step-btn'
                      aria-label='Decrease servings'
                      onClick={() => changeServings((servingSize || 1) - 1)}
                    >
                      <MinusIcon aria-hidden />
                    </button>
                    <input
                      type='tel'
                      className='serv-input'
                      aria-label='Servings'
                      maxLength={4}
                      // The pill is sized for two digits.
                      style={
                        servDraft.length > 2
                          ? { width: `calc(${servDraft.length}ch + 6px)` }
                          : undefined
                      }
                      value={servDraft}
                      onChange={e => {
                        const raw = e.target.value
                        setServDraft(raw)
                        const v = Number(raw)
                        if (raw !== '' && Number.isInteger(v)) changeServings(v)
                      }}
                      onBlur={() =>
                        setServDraft(servingSize ? String(servingSize) : '')
                      }
                    />
                    <span className='serv-unit'>serv</span>
                    <button
                      type='button'
                      className='step-btn'
                      aria-label='Increase servings'
                      onClick={() => changeServings((servingSize || 0) + 1)}
                    >
                      <PlusIcon aria-hidden />
                    </button>
                  </div>
                )}
              </div>
              <ul
                className={`ing-list ${
                  loading && !showSkeleton ? 'sk-hold' : ''
                }`}
              >
                {loading
                  ? // About as many as most recipes have, so Instructions doesn't jump.
                    Array.from({ length: 12 }).map((_, i) => (
                      // Mirror the real `.ing` row (checkbox · thumb · text) so the
                      // grid columns and row height match and nothing shifts on load.
                      <li key={i} aria-hidden='true'>
                        <div className='ing'>
                          <span className='box' />
                          <span className='thumb'>
                            <Skeleton
                              baseColor={skeletonColor}
                              className='thumb-skeleton'
                            />
                          </span>
                          <span className='ing-text'>
                            <Skeleton
                              baseColor={skeletonColor}
                              width={`${78 - (i % 3) * 14}%`}
                            />
                          </span>
                        </div>
                      </li>
                    ))
                  : ingredients.map(renderIngredient)}
              </ul>
              {loading ? (
                // Reserve the price line from frame 1 so Instructions/Tags below
                // don't get shoved down when the real estimate arrives. Held
                // invisible until the flash-guard delay elapses.
                <div className={`price-line ${showSkeleton ? '' : 'sk-hold'}`}>
                  <Skeleton baseColor={skeletonColor} inline width={240} />
                </div>
              ) : currRecipe?.servingPrice ? (
                <div className='price-line'>
                  Estimated{' '}
                  <strong>
                    {formatPrice(currRecipe.servingPrice * (servingSize || currRecipe.servings))}
                  </strong>{' '}
                  total · {formatPrice(currRecipe.servingPrice)}/serving
                </div>
              ) : null}
            </section>

            <section className='card instructions-card'>
              <h2>Instructions</h2>
              <ol
                className={`step-list ${
                  loading && !showSkeleton ? 'sk-hold' : ''
                }`}
              >
                {loading
                  ? Array.from({ length: 5 }).map((_, i) => (
                      <li className='step' key={i}>
                        <span className='num'>{i + 1}</span>
                        <Skeleton baseColor={skeletonColor} count={2} />
                      </li>
                    ))
                  : instructions.map(renderInstruction)}
              </ol>
            </section>

            {!loading && currRecipe?.nutritionLabels && currRecipe.nutritionLabels.length > 0 && (
              <section className='card tags-card'>
                <h2>Tags</h2>
                <div className='tag-list'>
                  {currRecipe.nutritionLabels.map(tag => (
                    <Link key={tag} className='tag' to={`/recipes?dietTags=${tag}`}>
                      {tag}
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {recipeId && <MadeRecipeBtn recipeId={recipeId} />}

            {currRecipe?.nutritionData && (
              <NutritionData
                data={currRecipe.nutritionData}
                servings={currRecipe.servings}
              />
            )}

          </div>

          {loading
            ? (
                // Page-load skeleton for the whole Ratings & Reviews block —
                // reuses `.recipe-ratings` so the divider, header, and review
                // cards land in the same place as the real subsystem below.
                // Reserved from frame 1, held invisible until the delay elapses.
                <div
                  className={`recipe-ratings rr-skeleton ${
                    showSkeleton ? '' : 'sk-hold'
                  }`}
                  aria-hidden='true'
                >
                  {/* Title (243×28, the fixed "Ratings & Reviews" width), then
                      the invitation-card slot, then review cards — mirroring
                      the loaded section's shape so nothing shifts on swap. */}
                  <Skeleton
                    baseColor={skeletonColor}
                    className='title'
                    width={243}
                    height={28}
                  />
                  <Skeleton
                    baseColor={skeletonColor}
                    containerClassName='rr-invite-skeleton'
                    height={190}
                    borderRadius={16}
                  />
                  <ReviewCardSkeleton count={2} />
                </div>
              )
            : currRecipe && (
                <RatingsAndReviews
                  recipeId={currRecipe._id}
                  rating={currRecipe.rating}
                  isOwner={isOwner}
                />
              )}

          {!loading && currRecipe && !isOwner && (
            <div className='sr-report-foot'>
              <span>See something wrong with this recipe?</span>
              <ReportControl
                target={{ targetType: 'recipe', recipeId: currRecipe._id }}
              />
            </div>
          )}

          {!loading && currRecipe && (
            <PrintableRecipe
              ref={printedRef}
              recipe={currRecipe}
              ingredients={ingredients}
              instructions={instructions}
              servingSize={servingSize}
            />
          )}
        </div>
      )}
    </>
  )
}

export default SingleRecipe
