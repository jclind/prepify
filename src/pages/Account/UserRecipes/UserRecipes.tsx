import { AlertCircleIcon, BookOpenIcon, ChevronDownIcon } from 'src/Components/icons'
import React, { FC } from 'react'

import './UserRecipes.scss'
import EmptyState from 'src/Components/EmptyState/EmptyState'
import RecipeAPI from 'src/api/recipes'
import { CreatedRecipeCardType } from 'types'
import { usePaginatedLoadMore } from 'src/pages/Account/usePaginatedLoadMore'
import UserRecipeThumbnail from './UserRecipeThumbnail'

// Default order: newest first. (The sort control was removed for now; the query
// keeps this fixed order.)
const SORT = 'new'

const UserRecipes: FC = () => {
  // `showGrid` (the hook's showList) stays true across the one-frame gap where
  // the query has settled but the accumulator hasn't populated yet, so the
  // "no recipes" empty state can't flash before a genuine zero result.
  const {
    items: recipes,
    isLoading,
    isLoadingMore,
    loadMoreOffline,
    loadMoreError,
    showSkeleton,
    isError,
    refetch,
    isMore,
    showList: showGrid,
    loadMore,
  } = usePaginatedLoadMore<CreatedRecipeCardType>({
    queryKey: page => ['created-recipes', SORT, page],
    queryFn: page =>
      RecipeAPI.getCreatedRecipes(page, 6, SORT).then(
        d => d && { items: d.recipes, totalCount: d.totalCount }
      ),
  })

  return (
    <div className='user-recipes'>
      {showGrid ? (
        <>
          {/* On a first load, render the skeleton thumbnails right away so the
              grid reserves its height from frame 1; the flash-guard delay only
              hides them (sk-hold) until it's worth drawing. "Load more" keeps
              the loaded recipes and adds skeletons after them (#371). */}
          <div
            className={`thumbnails-container ${
              isLoading && !isLoadingMore && !showSkeleton ? 'sk-hold' : ''
            }`}
          >
            {isLoading && !isLoadingMore ? (
              <>
                <UserRecipeThumbnail recipe={null} loading={true} />
                <UserRecipeThumbnail recipe={null} loading={true} />
                <UserRecipeThumbnail recipe={null} loading={true} />
              </>
            ) : (
              <>
                {recipes.map(recipe => (
                  <UserRecipeThumbnail key={recipe._id} recipe={recipe} />
                ))}
                {isLoadingMore && showSkeleton && !loadMoreOffline && (
                  <>
                    <UserRecipeThumbnail recipe={null} loading={true} />
                    <UserRecipeThumbnail recipe={null} loading={true} />
                    <UserRecipeThumbnail recipe={null} loading={true} />
                  </>
                )}
              </>
            )}
          </div>
          {isMore && recipes.length > 0 ? (
            <button
              className='load-more-btn'
              onClick={loadMore}
              disabled={isLoadingMore}
            >
              {loadMoreOffline ? (
                'You’re offline. More will load when you reconnect'
              ) : loadMoreError ? (
                'Couldn’t load more. Try again'
              ) : (
                <>
                  Load more recipes <ChevronDownIcon />
                </>
              )}
            </button>
          ) : null}
        </>
      ) : isError ? (
        // Error is not empty: a failed fetch must never read as "no recipes" to
        // a user who has them. See docs/design/loading-states.md.
        <EmptyState
          icon={<AlertCircleIcon />}
          title='Couldn’t load your recipes'
          description='Something went wrong. Please try again.'
          action={{ label: 'Try again', onClick: () => refetch() }}
        />
      ) : (
        <EmptyState
          icon={<BookOpenIcon />}
          title='No Recipes Created Yet'
          description='Share your first recipe with the Prepify community!'
          action={{ label: 'Add a Recipe', to: '/add-recipe' }}
        />
      )}
    </div>
  )
}

export default UserRecipes
