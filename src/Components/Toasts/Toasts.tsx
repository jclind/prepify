import { FC } from 'react'
import toast, { ToastBar, Toaster, ToastType } from 'react-hot-toast'
import {
  AlertCircleIcon,
  CheckCircleIcon,
  CloseIcon,
  IconType,
  InfoIcon,
} from 'src/Components/icons'
import { useIsMobile } from 'src/Components/Navbar/menu/useIsMobile'

import './Toasts.scss'

const ICONS: Partial<Record<ToastType, IconType>> = {
  success: CheckCircleIcon,
  error: AlertCircleIcon,
}

// The app's one toaster. A toast's type (success, error, or plain) picks the
// color and icon of its block; pass `icon` to toast() to use another icon.
//
// Top right on desktop is the one spot that's empty on nearly every page. Phones
// have no empty spot, so there it's the bottom, near the thumb.
const Toasts: FC = () => {
  const position = useIsMobile() ? 'bottom-center' : 'top-right'
  return (
    <Toaster
      position={position}
      containerClassName='toasts'
      toastOptions={{ duration: 5000 }}
    >
      {t => {
        const Icon = ICONS[t.type] ?? InfoIcon
        return (
          <ToastBar
            toast={{ ...t, className: `toast toast--${t.type}` }}
            position={position}
          >
            {({ message }) => (
              <>
                <span className='toast__icon' aria-hidden='true'>
                  {t.icon ?? <Icon />}
                </span>
                {message}
                <button
                  type='button'
                  className='toast__close'
                  aria-label='Dismiss'
                  onClick={() => toast.dismiss(t.id)}
                >
                  <CloseIcon />
                </button>
              </>
            )}
          </ToastBar>
        )
      }}
    </Toaster>
  )
}

export default Toasts
