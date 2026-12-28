import { MapPinIcon, UserIcon } from 'src/Components/icons'
import React, { ChangeEvent, FC, useEffect, useRef, useState } from 'react'
import { Helmet } from 'react-helmet-async'
import '../../Components/Form/FormStyles.scss'
import './CreateUsername.scss'
import { TailSpin } from 'src/Components/TailSpin/TailSpin'
import { spinnerColor } from 'src/util/loadingStyles'
import { useLocation, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import UsernameInput from 'src/Components/Form/UsernameInput'
import FormInput from 'src/Components/Form/FormInput'
import AuthAPI from 'src/api/auth'
import DefaultAvatar from 'src/Components/DefaultAvatar/DefaultAvatar'
import { getApiErrorMessage } from 'src/util/getApiErrorMessage'
import { useAuth } from 'src/context/AuthContext'
import { returnPath } from 'src/util/returnPath'

const BIO_MAX = 300
const LOCATION_MAX = 80

const CreateUsername: FC = () => {
  const [currUsername, setCurrUsername] = useState('')
  const [isUsernameAvailable, setIsUsernameAvailable] = useState<
    boolean | null
  >(null)

  // Optional profile details — username is the only required field. A Google
  // account arrives with a name and photo: the form shows both, and only what the
  // user leaves in place goes public.
  const [displayName, setDisplayName] = useState('')
  const [keepPhoto, setKeepPhoto] = useState(true)
  // Prefill the name once, so a later auth refresh can't undo the user's edit.
  const prefilled = useRef(false)
  const [bio, setBio] = useState('')
  const [location, setLocation] = useState('')

  const [loadingCreateUsername, setLoadingCreateUsername] = useState(false)
  // Block rendering the form until we've confirmed the user actually needs it,
  // so a user who already has a username never sees a flash of the form.
  const [checkingExisting, setCheckingExisting] = useState(true)

  const [error, setError] = useState('')

  const navigate = useNavigate()
  // Where the user was headed before this step.
  const doneTo = returnPath(useLocation().state)

  const auth = useAuth()
  const user = auth?.user ?? null
  const authLoading = auth?.authLoading ?? false
  const photoURL = user?.photoURL ?? ''

  // Guard the page: only username-less, signed-in users belong here. Send
  // everyone else away rather than letting them set/overwrite a username.
  useEffect(() => {
    if (authLoading) return
    if (!user) {
      navigate('/login', { replace: true })
      return
    }
    let cancelled = false
    const showForm = () => {
      if (!prefilled.current) {
        prefilled.current = true
        setDisplayName(user.displayName ?? '')
      }
      setCheckingExisting(false)
    }
    AuthAPI.getUsername()
      .then(username => {
        if (cancelled) return
        if (username) navigate(doneTo, { replace: true })
        else showForm()
      })
      .catch(() => {
        // If we can't confirm, let them proceed — setting a username is
        // idempotent and the server still enforces uniqueness.
        if (!cancelled) showForm()
      })
    return () => {
      cancelled = true
    }
  }, [authLoading, user, navigate, doneTo])

  const handleSubmit = (e: ChangeEvent<HTMLFormElement>) => {
    e.preventDefault()

    if (!user?.uid) {
      setError('You must be signed in to continue.')
      return
    }
    if (!isUsernameAvailable) return

    setLoadingCreateUsername(true)
    setError('')

    const name = displayName.trim()
    // Username first (the required identity); optional details only when filled.
    // Each step is independent so a failure surfaces its own message.
    ;(async () => {
      try {
        // The server screens and publishes the account's photo only when kept.
        await AuthAPI.setUsername(currUsername, { keepPhoto: !!photoURL && keepPhoto })
        if (photoURL && !keepPhoto) await AuthAPI.updatePhoto('')
        // A name goes public only from this box. Clearing the Google name also
        // removes it from the account, so Settings shows the box as left.
        if (name || user.displayName) {
          // Moderated server-side before it's set on the Firebase Auth profile
          // (a rejected name throws and surfaces below).
          await AuthAPI.updateDisplayName(name)
        }
        if ((photoURL && !keepPhoto) || name || user.displayName) await user.reload()
        if (bio.trim() || location.trim()) {
          await AuthAPI.updateProfile({
            bio: bio.trim(),
            location: location.trim(),
          })
        }
        setLoadingCreateUsername(false)
        // A toast (rendered at the app root) survives the redirect, unlike an
        // inline message on a page we immediately navigate away from.
        toast.success('Welcome to Prepify!')
        navigate(doneTo, { replace: true })
      } catch (err: unknown) {
        // Some steps may have saved (a removed photo is gone from the account),
        // so show the account as it now is before the user tries again.
        await user.reload().catch(() => {})
        setLoadingCreateUsername(false)
        // Prefer the server's reason (e.g. a 422 moderation block on the
        // username) over axios's generic "Request failed with status code 422".
        setError(getApiErrorMessage(err, 'Something went wrong. Please try again.'))
      }
    })()
  }

  if (authLoading || checkingExisting) {
    return (
      <div className='create-username-page form-format'>
        <div className='login-form-container loading-state'>
          <TailSpin height='50' width='50' color={spinnerColor} ariaLabel='loading' />
        </div>
      </div>
    )
  }

  return (
    <div className='create-username-page form-format'>
      <Helmet>
        <title>Choose a Username · Prepify</title>
        <meta name='robots' content='noindex' />
      </Helmet>
      <div className='login-form-container'>
        <div className='brand-mark'>P</div>
        <form onSubmit={handleSubmit} className='form'>
          <h1 className='title'>Finish your profile</h1>
          <p className='prompt'>
            Pick a username to get started — everything else is optional and you
            can change it anytime.
          </p>
          <div aria-live='polite'>
            {error ? <div className='error'>{error}</div> : null}
          </div>
          <div className='input-fields'>
            <UsernameInput
              username={currUsername}
              setUsername={setCurrUsername}
              setSuccess={() => {}}
              setError={setError}
              isUsernameAvailable={isUsernameAvailable}
              setIsUsernameAvailable={setIsUsernameAvailable}
            />

            <div className='optional-divider'>
              <span>Optional</span>
            </div>

            {photoURL ? (
              <div className='form-input form-input--md'>
                <span className='label-title'>Profile photo</span>
                <div className='signup-photo'>
                  <div className='signup-photo-avatar'>
                    {keepPhoto ? (
                      <img src={photoURL} alt='' referrerPolicy='no-referrer' />
                    ) : (
                      <DefaultAvatar
                        seed={currUsername || user?.uid}
                        className='signup-photo-initial'
                        ariaHidden
                      />
                    )}
                  </div>
                  <button
                    type='button'
                    className='btn btn--ghost btn--sm'
                    onClick={() => setKeepPhoto(k => !k)}
                  >
                    {keepPhoto ? 'Remove' : 'Undo'}
                  </button>
                </div>
              </div>
            ) : null}
            <FormInput
              icon={<UserIcon className='icon' />}
              type='text'
              name='display-name'
              label='Display name'
              autoComplete='name'
              required={false}
              val={displayName}
              setVal={setDisplayName}
              placeholder='John Smith'
            />
            <FormInput
              icon={<MapPinIcon className='icon' />}
              type='text'
              name='location'
              label='Location'
              autoComplete='off'
              required={false}
              maxLength={LOCATION_MAX}
              val={location}
              setVal={setLocation}
              placeholder='Toronto, Canada'
            />
            <label className='form-input form-input--md'>
              <span className='label-title'>Bio</span>
              <textarea
                className='form-textarea'
                value={bio}
                onChange={e => setBio(e.target.value)}
                placeholder='Tell others a little about yourself'
                maxLength={BIO_MAX}
                rows={3}
              />
              <span className='input-hint input-hint--ok'>
                {bio.length}/{BIO_MAX}
              </span>
            </label>
          </div>
          <button
            className='form-action-btn btn'
            disabled={loadingCreateUsername || !isUsernameAvailable}
          >
            {loadingCreateUsername ? (
              <TailSpin
                height='28'
                width='28'
                color='white'
                ariaLabel='loading'
              />
            ) : (
              'Continue'
            )}
          </button>
          <button
            type='button'
            className='logout-prompt'
            onClick={() => auth?.logout()}
          >
            Cancel and log out
          </button>
        </form>
      </div>
    </div>
  )
}

export default CreateUsername
