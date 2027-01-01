import React, { FC, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toastSaveError } from 'src/api/http-common'
import AuthAPI, { type UserProfile } from 'src/api/auth'
import { useAuth } from 'src/context/AuthContext'
import { useSeededField } from 'src/hooks/useSeededField'
import { SITE_URL } from 'src/util/seo'
import { Toggle, SettingRow, LoadError, SaveBar } from '../components/controls'
import { useSettingsDirty } from '../SettingsDirtyContext'
import './sections.scss'

// Privacy gates the public /u/:username view. Seeds from the same getProfile
// query the Profile section uses (extended to carry isPublic + hideLocation).
const PrivacyForm: FC = () => {
  const uid = AuthAPI.getUID()
  const queryClient = useQueryClient()

  const {
    data: profile,
    isLoadingError: profileFailed,
    refetch: refetchProfile,
  } = useQuery({
    queryKey: ['profile', uid],
    queryFn: () => AuthAPI.getProfile(),
    enabled: !!uid,
  })

  const { data: username } = useQuery({
    queryKey: ['username', uid],
    queryFn: () => AuthAPI.getUsername(),
    enabled: !!uid,
  })

  const baseline = {
    isPublic: profile?.isPublic ?? true,
    hideLocation: profile?.hideLocation ?? false,
  }
  const [isPublic, setIsPublic] = useSeededField<boolean>(
    profile ? baseline.isPublic : undefined,
    true
  )
  const [hideLocation, setHideLocation] = useSeededField<boolean>(
    profile ? baseline.hideLocation : undefined,
    false
  )
  const [saving, setSaving] = useState(false)

  const dirty =
    !!profile &&
    (isPublic !== baseline.isPublic || hideLocation !== baseline.hideLocation)

  // Report unsaved changes to the shell so it can warn before navigating away.
  const { setDirty } = useSettingsDirty()
  useEffect(() => {
    setDirty(dirty)
    return () => setDirty(false)
  }, [dirty, setDirty])

  const handleSave = () => {
    if (!dirty) return
    setSaving(true)
    AuthAPI.updatePrivacy(isPublic, hideLocation)
      .then(async () => {
        // As in ProfileSection: a read on its way could bring the old value back.
        await queryClient.cancelQueries({ queryKey: ['profile', uid] })
        queryClient.setQueryData<UserProfile>(['profile', uid], latest =>
          latest && { ...latest, isPublic, hideLocation }
        )
        queryClient.invalidateQueries({ queryKey: ['profile', uid] })
        setSaving(false)
        toast.success('Privacy settings saved.')
      })
      .catch(err => {
        setSaving(false)
        toastSaveError(err, 'Could not save privacy settings. Please try again.')
      })
  }

  const reset = () => {
    setIsPublic(baseline.isPublic)
    setHideLocation(baseline.hideLocation)
  }

  const profileAddress = `${SITE_URL.replace('https://', '')}/u/${
    username || 'your-name'
  }`

  return (
    <div className='sr-form sr-rows'>
      <SettingRow
        label='Public profile'
        desc={`When on, anyone can view your profile and published recipes at ${profileAddress}.`}
        control={
          <Toggle
            checked={isPublic}
            onChange={setIsPublic}
            disabled={!profile || saving}
            label='Public profile'
          />
        }
      />
      <SettingRow
        label='Hide my location'
        desc='Keep your location off your public profile.'
        control={
          <Toggle
            checked={hideLocation}
            onChange={setHideLocation}
            disabled={!profile || saving}
            label='Hide location'
          />
        }
      />
      {profileFailed && (
        <LoadError what='privacy settings' onRetry={() => refetchProfile()} />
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

// A new form for each account, as in ProfileSection.
const PrivacySection: FC = () => <PrivacyForm key={useAuth()?.user?.uid} />

export default PrivacySection
