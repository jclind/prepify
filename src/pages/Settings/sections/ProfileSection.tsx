import React, { FC, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from 'src/context/AuthContext'
import { useSeededField } from 'src/hooks/useSeededField'
import { usePreloadSaveCode } from 'src/util/saveCode'
import AuthAPI, { type UserProfile } from 'src/api/auth'
import { toastSaveError } from 'src/api/http-common'
import { getApiErrorMessage } from 'src/util/getApiErrorMessage'
import { preparePhoto } from 'src/util/preparePhoto'
import {
  EMAIL_IN_USE,
  IMAGE_TOO_LARGE,
} from 'src/util/toastMessages'
import { AvatarField, TextField, TextArea, LoadError, SaveBar } from '../components/controls'
import { useSettingsDirty } from '../SettingsDirtyContext'
import './sections.scss'

const MAX_FILE_SIZE = 5000 * 1024
const BIO_MAX_LENGTH = 300
const LOCATION_MAX_LENGTH = 80
// Mirror the server's bounds (validateUsername in server/routes/auth.js) so the
// limit is enforced inline instead of bouncing off a 400 as a toast.
const USERNAME_MIN_LENGTH = 3
const USERNAME_MAX_LENGTH = 30
const USERNAME_ALLOWED = /^[a-zA-Z0-9._-]+$/

type UsernameStatus = 'idle' | 'checking' | 'available' | 'taken' | 'invalid'

// Profile = the user's public identity. Account fields (display name, username,
// avatar — stored in Firebase + the usernames collection) and profile fields
// (bio/location — stored in userProfiles) live in separate stores, so the save
// routes each side independently: editing only your bio never re-writes your
// avatar, and vice versa.
const ProfileForm: FC = () => {
  const authRes = useAuth()
  usePreloadSaveCode()
  const uid = AuthAPI.getUID()
  const queryClient = useQueryClient()

  const {
    data: fetchedUsername,
    isLoadingError: usernameFailed,
    refetch: refetchUsername,
  } = useQuery({
    queryKey: ['username', uid],
    queryFn: () => AuthAPI.getUsername(),
    enabled: !!uid,
  })
  const {
    data: fetchedProfile,
    isLoadingError: profileFailed,
    refetch: refetchProfile,
  } = useQuery({
    queryKey: ['profile', uid],
    queryFn: () => AuthAPI.getProfile(),
    enabled: !!uid,
  })

  const [imgFile, setImgFile] = useState<File | null>(null)
  const [imgURL, setImgURL] = useState('')
  const [avatarRemoved, setAvatarRemoved] = useState(false)
  // The display name comes straight from the Firebase user, not from the queries
  // below it, so it doesn't wait for them.
  const [displayName, setDisplayName] = useSeededField<string>(
    authRes?.user ? authRes.user.displayName || '' : undefined,
    ''
  )
  const [username, setUsername] = useSeededField<string>(
    fetchedUsername === undefined ? undefined : fetchedUsername || '',
    ''
  )
  const [bio, setBio] = useSeededField<string>(
    fetchedProfile === undefined ? undefined : fetchedProfile?.bio || '',
    ''
  )
  const [location, setLocation] = useSeededField<string>(
    fetchedProfile === undefined ? undefined : fetchedProfile?.location || '',
    ''
  )
  const [saving, setSaving] = useState(false)
  const [usernameStatus, setUsernameStatus] = useState<UsernameStatus>('idle')

  // Seed the avatar straight from the Firebase user as soon as it resolves — NOT
  // gated on the username/profile queries. Coupling them made the avatar flash
  // from the fallback initial to the real photo, and briefly read the form as
  // dirty, on every refresh.
  useEffect(() => {
    if (authRes?.user) {
      setImgURL(authRes.user.photoURL || '')
      setImgFile(null)
      setAvatarRemoved(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authRes?.user])

  // Live availability — only when the name differs from the saved one (your own
  // current username must never read as "taken"). The check ignores case, so a
  // change of case alone would read as taken too; the server allows it.
  useEffect(() => {
    if (!username || username.toLowerCase() === fetchedUsername?.toLowerCase()) {
      setUsernameStatus('idle')
      return
    }
    if (
      !USERNAME_ALLOWED.test(username) ||
      username.length < USERNAME_MIN_LENGTH ||
      username.length > USERNAME_MAX_LENGTH
    ) {
      setUsernameStatus('invalid')
      return
    }
    setUsernameStatus('checking')
    let cancelled = false
    const timeout = setTimeout(() => {
      AuthAPI.checkUsernameAvailability(username)
        .then(ok => {
          if (!cancelled) setUsernameStatus(ok ? 'available' : 'taken')
        })
        .catch(() => {
          if (!cancelled) setUsernameStatus('idle')
        })
    }, 500)
    return () => {
      cancelled = true
      clearTimeout(timeout)
    }
  }, [username, fetchedUsername])

  const handleFileSelected = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file && /\.(jpe?g|png)$/i.test(file.name)) {
      if (file.size > MAX_FILE_SIZE) {
        toast.error(IMAGE_TOO_LARGE)
        return
      }
      setImgFile(file)
      setImgURL(URL.createObjectURL(file))
      setAvatarRemoved(false)
    }
  }
  const triggerUpload = () =>
    document.getElementById('settings-avatar-input')?.click()
  const handleRemoveAvatar = () => {
    setImgFile(null)
    setImgURL('')
    setAvatarRemoved(true)
  }

  // Each field counts once its own saved value is in, so one that fails to load
  // doesn't keep the others from being saved.
  const avatarChanged = !!imgFile || avatarRemoved
  const displayNameChanged =
    !!authRes?.user && displayName !== (authRes.user.displayName || '')
  const usernameLoaded = fetchedUsername !== undefined
  const usernameChanged = usernameLoaded && username !== (fetchedUsername || '')
  const accountFieldsChanged =
    avatarChanged || displayNameChanged || usernameChanged
  const profileChanged =
    fetchedProfile !== undefined &&
    (bio !== (fetchedProfile?.bio ?? '') ||
      location !== (fetchedProfile?.location ?? ''))
  const dirty = accountFieldsChanged || profileChanged

  // Report unsaved changes to the shell so it can warn before navigating away.
  const { setDirty } = useSettingsDirty()
  useEffect(() => {
    setDirty(dirty)
    return () => setDirty(false)
  }, [dirty, setDirty])

  const usernameError =
    usernameStatus === 'taken'
      ? `${username} is already taken`
      : usernameStatus === 'invalid'
      ? `Usernames are ${USERNAME_MIN_LENGTH}–${USERNAME_MAX_LENGTH} characters: letters, numbers, and . _ -`
      : undefined
  const usernameHint =
    usernameStatus === 'checking'
      ? 'Checking availability…'
      : usernameStatus === 'available'
      ? `${username} is available`
      : undefined

  const reset = () => {
    setUsername(fetchedUsername || '')
    setDisplayName(authRes?.user?.displayName || '')
    setImgURL(authRes?.user?.photoURL || '')
    setImgFile(null)
    setAvatarRemoved(false)
    setBio(fetchedProfile?.bio ?? '')
    setLocation(fetchedProfile?.location ?? '')
  }

  const handleSave = () => {
    if (!dirty) return
    // Identity fields are only validated when the account side is actually being
    // written. The display name is optional: a blank one removes it, and the
    // public profile shows the @username alone.
    if (accountFieldsChanged && usernameLoaded) {
      if (!username) return toast.error('Username is required.')
      if (usernameError) return toast.error(usernameError)
    }

    setSaving(true)
    // One field at a time, stopping at the first that fails, so the error can say
    // what saved before it. Account fields go first: a taken username then leaves
    // bio and location unsaved.
    const saved: string[] = []
    const runSave = async () => {
      if (avatarChanged) {
        // A File uploads, null clears (see updateProfileData).
        await authRes?.updateProfileData({
          imgFile: imgFile && (await preparePhoto(imgFile, null)),
        })
        // Unless another photo was picked while this one was uploading.
        setImgFile(current => (current === imgFile ? null : current))
        setAvatarRemoved(current => (imgFile ? current : false))
        saved.push('photo')
      }
      if (usernameChanged) {
        await authRes?.updateProfileData({ username })
        // Known now, so the form doesn't wait on the refetch to stop reading as
        // unsaved. Same for the profile below. A read that's already on its way
        // could still bring the old value back, so it's stopped first.
        await queryClient.cancelQueries({ queryKey: ['username', uid] })
        queryClient.setQueryData(['username', uid], username)
        saved.push('username')
      }
      if (displayNameChanged) {
        // The server trims these three, so the form does too. Left alone, a
        // trailing space would read as an unsaved change after the save.
        const name = displayName.trim()
        await authRes?.updateProfileData({ displayName: name })
        setDisplayName(current => (current === displayName ? name : current))
        saved.push('display name')
      }
      if (profileChanged) {
        const next = { bio: bio.trim(), location: location.trim() }
        await AuthAPI.updateProfile(next)
        setBio(current => (current === bio ? next.bio : current))
        setLocation(current => (current === location ? next.location : current))
        await queryClient.cancelQueries({ queryKey: ['profile', uid] })
        queryClient.setQueryData<UserProfile>(['profile', uid], latest =>
          latest && { ...latest, ...next }
        )
        queryClient.invalidateQueries({ queryKey: ['profile', uid] })
      }
    }

    runSave()
      .then(() => toast.success('Profile updated.'))
      .catch(err => {
        // Prefer the server's reason (e.g. a 422 moderation block on the
        // username, bio, or location) over axios's generic "Request failed…".
        const reason =
          err.code === 'auth/email-already-in-use'
            ? EMAIL_IN_USE
            : getApiErrorMessage(err, 'Could not save your profile.')
        const list =
          saved.length > 2
            ? `${saved.slice(0, -1).join(', ')}, and ${saved[saved.length - 1]}`
            : saved.join(' and ')
        toastSaveError(
          err,
          saved.length === 0
            ? reason
            : `${reason.replace(/\.$/, '')}. Your ${list} ${
                saved.length === 1 ? 'was' : 'were'
              } saved.`
        )
      })
      .finally(() => {
        queryClient.invalidateQueries({ queryKey: ['username', uid] })
        setSaving(false)
      })
  }

  return (
    <div className='sr-form'>
      <input
        id='settings-avatar-input'
        type='file'
        accept='.jpg,.jpeg,.png'
        onChange={handleFileSelected}
        style={{ display: 'none' }}
      />
      <AvatarField
        imgUrl={imgURL}
        name={displayName || username}
        seed={username}
        onUpload={triggerUpload}
        onRemove={handleRemoveAvatar}
      />
      <div className='sr-grid-2'>
        <TextField
          label='Display name'
          value={displayName}
          onChange={setDisplayName}
        />
        <TextField
          label='Username'
          value={username}
          onChange={setUsername}
          disabled={fetchedUsername === undefined}
          prefix='@'
          error={usernameError}
          hint={usernameHint}
          hintTone={usernameStatus === 'available' ? 'success' : 'default'}
          maxLength={USERNAME_MAX_LENGTH}
        />
      </div>
      <TextField
        label='Location'
        value={location}
        onChange={setLocation}
        disabled={fetchedProfile === undefined}
        placeholder='e.g. Portland, OR'
        maxLength={LOCATION_MAX_LENGTH}
      />
      <TextArea
        label='Bio'
        value={bio}
        onChange={setBio}
        disabled={fetchedProfile === undefined}
        placeholder='Tell others about your cooking…'
        maxLength={BIO_MAX_LENGTH}
      />
      {(usernameFailed || profileFailed) && (
        <LoadError
          what='profile'
          onRetry={() => {
            if (usernameFailed) refetchUsername()
            if (profileFailed) refetchProfile()
          }}
        />
      )}
      <SaveBar
        dirty={dirty}
        loading={saving}
        onSave={handleSave}
        onReset={reset}
      />
    </div>
  )
}

// A new form for each account, so unsaved text never carries over to the next
// person who signs in.
const ProfileSection: FC = () => <ProfileForm key={useAuth()?.user?.uid} />

export default ProfileSection
