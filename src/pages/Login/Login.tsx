import { EmailIcon, GoogleColorIcon, LockIcon } from 'src/Components/icons'
import React, { FC, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import './Login.scss'
import '../../Components/Form/FormStyles.scss'
import FormInput from 'src/Components/Form/FormInput'
import { useAuth } from 'src/context/AuthContext'
import RouteFallback from 'src/Components/RouteFallback/RouteFallback'
import { useGooglePopup } from 'src/util/googlePopup'
import SignedInRedirect from 'src/Components/SignedInRedirect/SignedInRedirect'
import { TailSpin } from 'src/Components/TailSpin/TailSpin'
import { Helmet } from 'react-helmet-async'

const Login: FC = () => {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)

  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const authRes = useAuth()
  const googleReady = useGooglePopup(!authRes?.authPending && !authRes?.user)
  const location = useLocation()

  const handleEmailAndPasswordFormSubmit = (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault()
    setError('')
    authRes?.signInDefault(email, password, remember, setLoading, setError)
  }

  // Probably signed in already, so don't flash the form.
  if (authRes?.authPending) return <RouteFallback />

  return authRes?.user ? (
    <SignedInRedirect />
  ) : (
    <>
      <Helmet>
        <meta charSet='utf-8' />
        <title>Log In · Prepify</title>
      </Helmet>
      <main className='login-page form-format'>
        <div className='form-container'>
          <Link to='/' className='brand-mark' aria-label='Prepify home'>
            P
          </Link>
          <form onSubmit={handleEmailAndPasswordFormSubmit} className='form'>
            <h1 className='title'>Welcome back</h1>
            <div aria-live='polite'>
              {error ? <div className='error'>{error}</div> : null}
            </div>
            <div className='input-fields'>
              <FormInput
                icon={<EmailIcon className='icon' />}
                type='email'
                name='email'
                label='Email'
                autoComplete='email'
                val={email}
                setVal={setEmail}
                placeholder='name@example.com'
              />
              <FormInput
                icon={<LockIcon className='icon' />}
                type='password'
                name='password'
                label='Password'
                autoComplete='current-password'
                val={password}
                setVal={setPassword}
                placeholder='Your password'
              />
            </div>
            <div className='form-meta'>
              <label className='remember'>
                <input
                  type='checkbox'
                  checked={remember}
                  onChange={e => setRemember(e.target.checked)}
                />
                Remember me
              </label>
              <Link to='/forgot-password' className='forgot-password-prompt'>
                Forgot password?
              </Link>
            </div>
            <button className='form-action-btn btn' disabled={loading}>
              {loading ? (
                <TailSpin
                  height='28'
                  width='28'
                  color='white'
                  ariaLabel='loading'
                />
              ) : (
                'Log in'
              )}
            </button>
          </form>
          <div className='divider'>or</div>
          <button
            className='google-btn btn'
            disabled={!googleReady}
            onClick={() => {
              setError('')
              authRes?.signInWithGoogle(setError)
            }}
          >
            <GoogleColorIcon className='icon' /> Continue with Google
          </button>
          <p className='switch-prompt'>
            New to Prepify?{' '}
            <Link
              to='/signup'
              replace
              state={location.state}
              className='prompt-btn'
            >
              Sign up
            </Link>
          </p>
        </div>
      </main>
    </>
  )
}

export default Login
