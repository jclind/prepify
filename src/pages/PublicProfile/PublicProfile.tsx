import { AlertCircleIcon, BookOpenIcon, BookmarkIcon, ChevronDownIcon, ClockIcon, MapPinIcon, ShareIcon, StarOutlineIcon } from 'src/Components/icons'
import React, { FC, useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import RecipeImage from 'src/Components/RecipeImage/RecipeImage'
import { Helmet } from 'react-helmet-async'
import { useQuery } from '@tanstack/react-query'
import Skeleton from 'react-loading-skeleton'
import { skeletonBase as skeletonColor } from 'src/util/loadingStyles'
import { useDelayedLoading } from 'src/hooks/useDelayedLoading'
import toast from 'react-hot-toast'
import './PublicProfile.scss'
import PublicProfileAPI from 'src/api/publicProfile'
import AuthAPI from 'src/api/auth'
import { useUid } from 'src/hooks/useUid'
import ReportControl from 'src/Components/ReportControl/ReportControl'
import EmptyState from 'src/Components/EmptyState/EmptyState'
import DefaultAvatar from 'src/Components/DefaultAvatar/DefaultAvatar'
import { formatRating } from 'src/util/formatRating'
import { formatCompactCount } from 'src/util/formatCompactCount'
import { formatPrice } from 'src/util/formatPrice'
import {
  PROFILE_LINK_COPIED,
  PROFILE_LINK_COPY_ERROR,
} from 'src/util/toastMessages'
import { SITE_URL, DEFAULT_OG_IMAGE } from 'src/util/seo'
import { RecipeCardType } from 'types'

// Page size for "load more". Matches the server's initial-batch limit so the
// first extra page (page 1) picks up exactly where the profile payload ended.
const PROFILE_PAGE_SIZE = 12

// Number of placeholder tiles to reserve while the profile loads. Half a page —
// enough to fill the fold without over-reserving for cooks with few recipes.
const SKELETON_TILE_COUNT = 6

// The rank every cook starts with. It says nothing about them yet, so the header
// leaves it out until they earn the next one.
const STARTING_RANK = 'New Cook'

// One recipe tile, mirroring `.pp-tile`'s real markup so the skeleton→content
// swap is the same height: a square media fill, a 2-line title, and a meta row.
const PpTileSkeleton: FC = () => (
  <div className='pp-tile pp-tile--sk' aria-hidden='true'>
    <div className='pp-tile-media'>
      <Skeleton className='pp-tile-media-sk' baseColor={skeletonColor} />
    </div>
    <div className='pp-tile-body'>
      <h2 className='pp-tile-title pp-tile-title--sk'>
        <Skeleton height={13} count={2} baseColor={skeletonColor} />
      </h2>
      <div className='pp-tile-meta'>
        <Skeleton inline width={42} height={12} baseColor={skeletonColor} />
        <Skeleton inline width={34} height={12} baseColor={skeletonColor} />
        <Skeleton inline width={38} height={12} baseColor={skeletonColor} />
      </div>
    </div>
  </div>
)

// Full-page profile skeleton: the centered identity header (avatar, name, handle,
// location/rank line, divided counts) plus the tile grid — same wrappers as the
// loaded page so the layout box is reserved from frame 1 (see
// docs/design/loading-states.md).
const ProfileSkeleton: FC = () => (
  <>
    {/* Each bar sits INSIDE the real element (`.pp-title`, `.pp-handle`, `b`,
        `span`, `.pp-line`) so it inherits that element's font-size/line-height —
        the line-box that sets the row's height. A free-floating bar with a fixed
        pixel height reserves a shorter line than the real text and the row below
        it drops on load (measured the counts row jumping 9px before this). */}
    <header className='pp-head'>
      <Skeleton
        circle
        containerClassName='pp-avatar-sk'
        baseColor={skeletonColor}
      />
      <h1 className='pp-title'>
        <Skeleton inline width={150} baseColor={skeletonColor} />
      </h1>
      <p className='pp-handle'>
        <Skeleton inline width={120} baseColor={skeletonColor} />
      </p>
      <p className='pp-line'>
        <Skeleton inline width={140} baseColor={skeletonColor} />
      </p>
      <div className='pp-counts'>
        <div>
          <b>
            <Skeleton inline width={28} baseColor={skeletonColor} />
          </b>
          <span>
            <Skeleton inline width={46} baseColor={skeletonColor} />
          </span>
        </div>
        <div className='pp-div' />
        <div>
          <b>
            <Skeleton inline width={28} baseColor={skeletonColor} />
          </b>
          <span>
            <Skeleton inline width={36} baseColor={skeletonColor} />
          </span>
        </div>
        <div className='pp-div' />
        <div>
          <b>
            <Skeleton inline width={28} baseColor={skeletonColor} />
          </b>
          <span>
            <Skeleton inline width={36} baseColor={skeletonColor} />
          </span>
        </div>
      </div>
    </header>

    <section className='pp-recipes'>
      <div className='pp-grid'>
        {Array.from({ length: SKELETON_TILE_COUNT }).map((_, i) => (
          <PpTileSkeleton key={i} />
        ))}
      </div>
    </section>
  </>
)

const PublicProfile: FC = () => {
  const { username } = useParams<{ username: string }>()
  // Fall back to the initial if the avatar URL fails to load (e.g. a stale or
  // CDN-blocked photoURL) rather than showing a broken image.
  const [avatarError, setAvatarError] = useState(false)

  // Recipes loaded beyond the profile payload's initial batch, keyed by server
  // page number. Keying by page (rather than blindly appending) makes the
  // accumulation idempotent: a re-fetch of a page overwrites its slot instead of
  // duplicating recipes. `extraPage` is the next page to request (0 = none yet;
  // the profile payload is effectively page 0).
  const [extraPages, setExtraPages] = useState<Record<number, RecipeCardType[]>>({})
  const [extraPage, setExtraPage] = useState(0)

  // The viewer's own handle, so we can hide the "report" control on their own
  // profile. Only fetched when signed in; logged-out visitors still see the
  // control (clicking it prompts them to log in).
  const currentUid = useUid()
  const { data: currentUsername } = useQuery({
    queryKey: ['username', currentUid],
    queryFn: () => AuthAPI.getUsername(),
    enabled: !!currentUid,
  })

  const {
    data,
    isLoading: isFirstFetch,
    isPaused,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['public-profile', username],
    queryFn: () => PublicProfileAPI.getPublicProfile(username as string),
    enabled: !!username,
    retry: false,
    // A profile is static within a viewing session; don't refetch on window
    // focus (which would also churn the recipe accumulation below).
    refetchOnWindowFocus: false,
  })

  // Offline, react-query pauses the fetch (no request, no error) and resumes it
  // on reconnect. Keep the skeleton up rather than reading "no data" as not found.
  const isLoading = isFirstFetch || (isPaused && !data)
  const showSkeleton = useDelayedLoading(isLoading)

  // Reset the avatar fallback when the profile (and its photo) changes.
  useEffect(() => setAvatarError(false), [data?.photoURL])

  // Reset paging whenever the username changes — e.g. navigating to a different
  // profile — so we don't carry one cook's extra recipes onto another's page.
  useEffect(() => {
    setExtraPages({})
    setExtraPage(0)
  }, [username])

  const {
    data: moreData,
    isLoading: isFirstFetchMore,
    isFetching: isFetchingMore,
    isPaused: isPausedMore,
    isError: isErrorMore,
    refetch: refetchMore,
  } = useQuery({
    queryKey: ['public-profile-recipes', username, extraPage],
    queryFn: () =>
      PublicProfileAPI.getPublicProfileRecipes(
        username as string,
        extraPage,
        PROFILE_PAGE_SIZE
      ),
    enabled: !!username && extraPage > 0,
    refetchOnWindowFocus: false,
  })

  useEffect(() => {
    if (moreData?.recipes) {
      setExtraPages(prev => ({ ...prev, [extraPage]: moreData.recipes }))
    }
  }, [moreData, extraPage])

  const moreOffline = extraPage > 0 && isPausedMore && !moreData
  const isLoadingMore = extraPage > 0 && (isFetchingMore || isPausedMore) && !moreData
  const moreFailed = extraPage > 0 && isErrorMore && !isFetchingMore && !moreData

  // Advance only once the requested page has landed. A page that failed is
  // retried instead of skipped, so its recipes aren't lost for good.
  const loadMore = () => {
    if (isFirstFetchMore || moreOffline) return
    if (extraPage > 0 && !extraPages[extraPage]) {
      refetchMore({ cancelRefetch: false })
      return
    }
    setExtraPage(extraPage + 1)
  }

  const handleShare = async () => {
    const url = window.location.href
    const title = data ? `${data.displayName} on Prepify` : 'Prepify'
    try {
      if (navigator.share) {
        await navigator.share({ title, url })
        return
      }
    } catch {
      // User dismissed the share sheet, or it failed — fall through to copy.
    }
    try {
      await navigator.clipboard.writeText(url)
      toast.success(PROFILE_LINK_COPIED)
    } catch {
      toast.error(PROFILE_LINK_COPY_ERROR)
    }
  }

  if (isLoading) {
    // Render the skeleton whenever loading so the page reserves its height from
    // frame 1; the flash-guard delay only hides it (sk-hold) until it's worth
    // drawing, so a fast cache hit fills in content without a skeleton flash.
    return (
      <div className='page public-profile'>
        <Helmet>
          <title>Profile · Prepify</title>
        </Helmet>
        <div className={`pp-skeleton ${showSkeleton ? '' : 'sk-hold'}`}>
          <ProfileSkeleton />
        </div>
      </div>
    )
  }

  // Error is not empty: a failed request isn't a missing user. Only a 404,
  // which the API maps to null, gets "Profile not found". A failed background
  // refetch (e.g. on reconnect) keeps the profile already on screen.
  if (isError && !data) {
    return (
      <div className='page public-profile pp-centered'>
        <Helmet>
          <title>Profile · Prepify</title>
          <meta name='robots' content='noindex' />
        </Helmet>
        <EmptyState
          icon={<AlertCircleIcon />}
          title='Couldn’t load this profile'
          description='Something went wrong. Please try again.'
          action={{ label: 'Try again', onClick: () => refetch() }}
        />
      </div>
    )
  }

  if (!data) {
    return (
      <div className='page public-profile pp-centered'>
        <Helmet>
          <title>Profile not found · Prepify</title>
          <meta name='robots' content='noindex' />
        </Helmet>
        <div className='pp-notfound'>
          <h1>Profile not found</h1>
          <p>We couldn’t find a cook with the username “{username}”.</p>
          <Link to='/recipes' className='pp-browse-btn btn btn--primary'>
            Browse recipes
          </Link>
        </div>
      </div>
    )
  }

  const profile = data

  // The grid shows the profile payload's initial batch plus any "load more"
  // pages, ordered by page number.
  const extraRecipes = Object.keys(extraPages)
    .map(Number)
    .sort((a, b) => a - b)
    .flatMap(p => extraPages[p])
  const shownRecipes = [...profile.recipes, ...extraRecipes]
  const hasMore = shownRecipes.length < profile.recipesTotalCount

  // The server sends the username as displayName when no name is set, so the
  // header shows only the @handle then instead of the same word twice.
  const hasName = profile.displayName !== profile.username

  const showRank = profile.rank !== STARTING_RANK

  // A zero says nothing a visitor can use, so only the counts above it show.
  const counts = [
    {
      label: profile.recipesTotalCount === 1 ? 'Recipe' : 'Recipes',
      value: profile.recipesTotalCount,
    },
    {
      label: profile.recipesSavesTotal === 1 ? 'Save' : 'Saves',
      value: profile.recipesSavesTotal,
    },
    { label: 'Made', value: profile.recipesMadeTotal },
  ].filter(({ value }) => value > 0)

  // Social/meta values for this profile.
  const profileTitle = hasName
    ? `${profile.displayName} (@${profile.username}) · Prepify`
    : `@${profile.username} · Prepify`
  const profileUrl = `${SITE_URL}/u/${profile.username}`
  const profileDescription =
    profile.bio?.trim() ||
    `${profile.displayName}'s budget-friendly, healthy recipes on Prepify — with meal price and nutrition info.`
  const profileImage = profile.photoURL || DEFAULT_OG_IMAGE

  return (
    <div className='page public-profile'>
      <Helmet>
        <meta charSet='utf-8' />
        <title>{profileTitle}</title>
        <meta name='description' content={profileDescription} />
        <link rel='canonical' href={profileUrl} />
        {/* Sole live-head meta source for this route (static index.html copies
            are stripped on JS boot). */}
        <meta property='og:type' content='profile' />
        <meta property='og:title' content={profileTitle} />
        <meta property='og:description' content={profileDescription} />
        <meta property='og:image' content={profileImage} />
        <meta property='og:url' content={profileUrl} />
        <meta name='twitter:card' content='summary_large_image' />
        <meta name='twitter:title' content={profileTitle} />
        <meta name='twitter:description' content={profileDescription} />
        <meta name='twitter:image' content={profileImage} />
      </Helmet>

      <header className='pp-head'>
        {profile.photoURL && !avatarError ? (
          <img
            src={profile.photoURL}
            alt='Profile avatar'
            className='pp-avatar'
            onError={() => setAvatarError(true)}
          />
        ) : (
          <DefaultAvatar
            seed={profile.username}
            className='pp-avatar not-set'
            title={`${profile.displayName} avatar`}
          />
        )}

        <h1 className='pp-title'>
          {hasName ? profile.displayName : `@${profile.username}`}
        </h1>
        {hasName && <p className='pp-handle'>@{profile.username}</p>}

        {profile.bio && <p className='pp-bio'>{profile.bio}</p>}

        {(profile.location || showRank) && (
          <p className='pp-line'>
            {profile.location && (
              <span>
                <MapPinIcon /> {profile.location}
              </span>
            )}
            {showRank && <span>{profile.rank}</span>}
          </p>
        )}

        {counts.length > 0 && (
          <div className='pp-counts'>
            {counts.map(({ label, value }, i) => (
              <React.Fragment key={label}>
                {i > 0 && <div className='pp-div' />}
                <div>
                  <b>{formatCompactCount(value)}</b>
                  <span>{label}</span>
                </div>
              </React.Fragment>
            ))}
          </div>
        )}

        {/* Pinned to the header's top-right corner, away from the name. */}
        <div className='pp-actions'>
          <button
            type='button'
            className='pp-share btn btn--icon btn--outline'
            onClick={handleShare}
            aria-label='Share this profile'
            title='Share this profile'
          >
            <ShareIcon />
          </button>
          {/* Kebab menu with "Report user" — hidden on the viewer's own profile. */}
          {currentUsername !== profile.username && (
            <ReportControl
              variant='menu'
              target={{
                targetType: 'user',
                reportedUsername: profile.username,
              }}
            />
          )}
        </div>
      </header>

      <section className='pp-recipes'>
        {shownRecipes.length > 0 ? (
          <>
            <div className='pp-grid'>
              {shownRecipes.map(recipe => {
                const rated = recipe.rating.rateCount > 0
                const cost =
                  recipe.servingPrice != null && recipe.servingPrice > 0
                    ? formatPrice(recipe.servingPrice)
                    : null
                return (
                  <Link
                    key={recipe._id}
                    to={`/recipes/${recipe._id}`}
                    className='pp-tile'
                  >
                    <div className='pp-tile-media'>
                      {recipe.recipeImage ? (
                        <RecipeImage
                          src={recipe.recipeImage}
                          sizes='(max-width: 450px) 45vw, 240px'
                          alt='' // the title below names the link
                          loading='lazy'
                          decoding='async'
                        />
                      ) : (
                        // No image on the recipe — show a neutral placeholder
                        // rather than a broken-image icon.
                        <div className='pp-tile-noimg'>
                          <BookOpenIcon />
                        </div>
                      )}
                      {(recipe.numTimesSaved ?? 0) > 0 && (
                        <span className='pp-tile-saves'>
                          <BookmarkIcon /> {formatCompactCount(recipe.numTimesSaved)}
                        </span>
                      )}
                    </div>
                    <div className='pp-tile-body'>
                      <h2 className='pp-tile-title'>{recipe.title}</h2>
                      <div className='pp-tile-meta'>
                        <span className='pp-tile-stat'>
                          <StarOutlineIcon />{' '}
                          {rated
                            ? formatRating(
                                recipe.rating.rateValue,
                                recipe.rating.rateCount
                              )
                            : 'New'}
                        </span>
                        <span className='pp-tile-stat'>
                          <ClockIcon /> {recipe.totalTime}m
                        </span>
                        {cost && (
                          <span className='pp-tile-stat pp-tile-cost'>
                            {cost}
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>
                )
              })}
            </div>
            {hasMore && (
              <div className='pp-more'>
                <button
                  type='button'
                  className='load-more-btn'
                  onClick={loadMore}
                  disabled={isLoadingMore}
                >
                  {moreOffline ? (
                    'You’re offline. More will load when you reconnect'
                  ) : isLoadingMore ? (
                    'Loading…'
                  ) : moreFailed ? (
                    'Couldn’t load more. Try again'
                  ) : (
                    <>
                      Load more recipes <ChevronDownIcon />
                    </>
                  )}
                </button>
                <p className='pp-more-count'>
                  Showing {shownRecipes.length} of {profile.recipesTotalCount}
                </p>
              </div>
            )}
          </>
        ) : (
          <EmptyState
            className='pp-empty'
            icon={<BookOpenIcon />}
            title='No recipes yet'
          />
        )}
      </section>
    </div>
  )
}

export default PublicProfile
