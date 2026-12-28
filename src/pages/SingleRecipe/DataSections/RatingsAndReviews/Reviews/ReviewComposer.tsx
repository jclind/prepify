import React, { FC, useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { TailSpin } from 'src/Components/TailSpin/TailSpin'
import StarRating from 'src/Components/StarRating/StarRating'
import UserAvatar from 'src/Components/UserAvatar/UserAvatar'
import AuthAPI from 'src/api/auth'
import RecipeAPI from 'src/api/recipes'
import { useAuth } from 'src/context/AuthContext'
import { checkAchievements } from 'src/util/gamificationQuery'
import { getApiErrorMessage } from 'src/util/getApiErrorMessage'
import { spinnerColor } from 'src/util/loadingStyles'
import { useOwnRating } from 'src/pages/SingleRecipe/DataSections/RatingsAndReviews/useOwnRating'
import ReviewTextarea, {
  REVIEW_MIN_LENGTH,
} from 'src/pages/SingleRecipe/DataSections/RatingsAndReviews/Reviews/ReviewTextarea'

type ReviewComposerProps = {
  recipeId: string
}

/**
 * The invitation card that leads the section for a signed-in user who hasn't
 * written a review yet: "How did it turn out?", their avatar beside the
 * interactive stars, and the review textarea. Stars are invited but optional —
 * a written review posts with or without a rating (the star itself saves the
 * moment it's tapped), and a rating needs no words.
 */
const ReviewComposer: FC<ReviewComposerProps> = ({ recipeId }) => {
  const queryClient = useQueryClient()
  const uid = AuthAPI.getUID()
  const authRes = useAuth()
  const { rating, changeRating, removeRating, ownReview } = useOwnRating(recipeId)
  // The stars update before the save finishes. Only the server's copy
  // (refetched after a save succeeds) proves the rating is stored.
  const ratingSaved = rating > 0 && ownReview?.rating === rating

  const [text, setText] = useState('')
  const [error, setError] = useState('')
  // A calm note, not an error: the star already saved when it was tapped.
  const [note, setNote] = useState('')
  // A new star, a removed one, or a failed save rolling back makes the note stale.
  useEffect(() => setNote(''), [rating])
  const [submitting, setSubmitting] = useState(false)

  // Handle for the DefaultAvatar seed; the same cached query the navbar uses.
  const { data: username } = useQuery({
    queryKey: ['username', uid],
    queryFn: () => AuthAPI.getUsername(),
    enabled: !!uid,
  })

  const handleSubmit = () => {
    setError('')
    setNote('')
    // The star saved on tap, so an empty box isn't a mistake. Say so instead
    // of asking for words, which read as if the rating didn't count.
    if (rating > 0 && !text.trim()) {
      // Still saving: say nothing rather than claim it's saved.
      if (ratingSaved) {
        setNote(
          'Your rating is saved. Write a few words if you want to share a review too.'
        )
      }
      return
    }
    if (text.length < REVIEW_MIN_LENGTH) {
      setError(
        `Reviews need at least ${REVIEW_MIN_LENGTH} characters — add a few more words.`
      )
      return
    }
    setSubmitting(true)
    RecipeAPI.newReview(recipeId, text)
      .then(() => {
        // The ['check-made'] refetch flips this slot to the own-review card.
        queryClient.invalidateQueries({ queryKey: ['check-made', recipeId] })
        queryClient.invalidateQueries({ queryKey: ['reviews', recipeId] })
        setText('')
        void checkAchievements(queryClient, uid)
      })
      .catch(err => {
        // Surface the server's reason (e.g. a 422 moderation block) inline so
        // the user can rephrase, falling back to the generic message.
        setError(
          getApiErrorMessage(
            err,
            'Something went wrong submitting your review. Please try again.'
          )
        )
      })
      .finally(() => setSubmitting(false))
  }

  return (
    <div className='rr-invite'>
      <h3 className='rr-invite-title'>How did it turn out?</h3>
      <p className='rr-invite-sub'>Rate it, write a few words, or both.</p>
      <div className='rr-irow'>
        <UserAvatar
          photoURL={authRes?.user?.photoURL}
          seed={username}
          className='rr-avatar'
          ariaHidden
        />
        <StarRating
          rating={rating}
          interactive
          onChange={changeRating}
          size={30}
          spacing={3}
          ariaLabel='Rate this recipe'
        />
        {rating > 0 ? (
          <>
            <span className='rr-rate-hint'>{rating} / 5</span>
            <button
              type='button'
              className='remove-rating btn btn--ghost'
              onClick={removeRating}
            >
              Remove rating
            </button>
          </>
        ) : (
          <span className='rr-rate-hint'>Tap a star — or just write</span>
        )}
      </div>
      {error && (
        <p className='rr-error' role='alert'>
          {error}
        </p>
      )}
      <ReviewTextarea
        value={text}
        onChange={setText}
        ariaLabel='Write a review'
      >
        <button
          type='button'
          className='rr-submit btn btn--primary'
          onClick={handleSubmit}
          disabled={submitting}
        >
          Share your review
          {submitting && (
            <span className='btn-overlay'>
              <TailSpin
                height='24'
                width='24'
                color={spinnerColor}
                ariaLabel='loading'
              />
            </span>
          )}
        </button>
      </ReviewTextarea>
      {/* Below the button, so showing it doesn't move the button under the pointer. */}
      {note && (
        <p className='rr-note' role='status'>
          {note}
        </p>
      )}
    </div>
  )
}

export default ReviewComposer
