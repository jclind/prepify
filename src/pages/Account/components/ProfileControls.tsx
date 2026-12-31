import { EditIcon, SettingsIcon, ShareIcon } from 'src/Components/icons'
import React, { FC } from 'react'
import { useNavigate } from 'react-router-dom'
import { shareLink } from 'src/util/shareLink'
import { PROFILE_LINK_COPIED } from 'src/util/toastMessages'

// ProfileControls — the header action cluster: a subtle Edit button plus icon
// buttons for Settings and Share. Edit + Settings both route to the existing
// /settings page (per the chosen design). Share sends the user's public profile
// link (/u/<username>), and does nothing in the moment before the username loads.
type ProfileControlsProps = {
  username?: string
}

const ProfileControls: FC<ProfileControlsProps> = ({ username }) => {
  const navigate = useNavigate()

  const onShare = () => {
    if (!username) return
    shareLink(
      {
        title: `@${username} on Prepify`,
        url: `${window.location.origin}/u/${username}`,
      },
      PROFILE_LINK_COPIED
    )
  }

  return (
    <div className='acct-controls'>
      <button
        className='btn acct-btn acct-edit'
        onClick={() => navigate('/settings')}
        title='Edit profile'
      >
        <EditIcon />
        <span>Edit profile</span>
      </button>
      <button
        className='btn btn--icon acct-btn acct-iconbtn'
        onClick={() => navigate('/settings')}
        aria-label='Account settings'
        title='Settings'
      >
        <SettingsIcon />
      </button>
      <button
        className='btn btn--icon acct-btn acct-iconbtn'
        onClick={onShare}
        aria-label='Share profile'
        title='Share'
      >
        <ShareIcon />
      </button>
    </div>
  )
}

export default ProfileControls
