import { LogOutIcon } from 'src/Components/icons'
import React, { FC, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { NavMenuData } from './types'
import DefaultAvatar from 'src/Components/DefaultAvatar/DefaultAvatar'

type AccountCardProps = Pick<
  NavMenuData,
  'isLoggedIn' | 'authLoading' | 'username' | 'email' | 'photoURL' | 'logout'
> & {
  onClose: () => void
}

/**
 * Logged-in: profile identity (avatar + name + email) and a logout button.
 * Logged-out: prominent Login / Signup CTAs. Skinned via CSS variables in NavMenu.scss.
 */
const AccountCard: FC<AccountCardProps> = ({
  isLoggedIn,
  authLoading,
  username,
  email,
  photoURL,
  logout,
  onClose,
}) => {
  // Fall back to the default avatar if the profile image fails to load.
  const [imgFailed, setImgFailed] = useState(false)
  const location = useLocation()

  if (!isLoggedIn) {
    return (
      <div
        className='account-card account-card--logged-out'
        // Probably signed in: keep the room, but don't offer a log-in.
        style={authLoading ? { visibility: 'hidden' } : undefined}
      >
        <NavLink
          to='/login'
          state={{ from: location }}
          className='account-cta account-cta--login'
          onClick={onClose}
        >
          Log in
        </NavLink>
        <NavLink
          to='/signup'
          state={{ from: location }}
          className='account-cta account-cta--signup'
          onClick={onClose}
        >
          Sign up
        </NavLink>
      </div>
    )
  }

  return (
    <div className='account-card'>
      <NavLink
        to='/account'
        className='account-card__identity'
        onClick={onClose}
      >
        {photoURL && !imgFailed ? (
          <img
            src={photoURL}
            alt='Profile'
            className='account-card__avatar'
            onError={() => setImgFailed(true)}
          />
        ) : (
          <DefaultAvatar
            seed={username || email}
            className='account-card__avatar account-card__avatar--initial'
            ariaHidden
          />
        )}
        <div className='account-card__meta'>
          <span className='account-card__name'>{username || 'Your account'}</span>
          {email && <span className='account-card__email'>{email}</span>}
        </div>
      </NavLink>
      <button
        className='account-card__logout'
        onClick={() => {
          onClose()
          logout()
        }}
      >
        <LogOutIcon className='icon' />
        <span>Log out</span>
      </button>
    </div>
  )
}

export default AccountCard
