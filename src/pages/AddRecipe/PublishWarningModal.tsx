import React, { FC, ReactNode } from 'react'
import Modal from 'react-modal'
import { panelModalStylesWith } from 'src/util/modalStyles'
import './PublishWarningModal.scss'

type PublishWarningAction = { label: string; onClick: () => void }

type PublishWarningModalProps = {
  // The rows or typed text the warning is about. Null keeps the modal closed.
  lines: string[] | null
  heading: string
  contentLabel: string
  children?: ReactNode
  secondary: PublishWarningAction
  primary: PublishWarningAction
  onClose: () => void
  // Adds a third button that only closes the modal. Leave it out when
  // `secondary` already goes back to the form.
  closeLabel?: string
}

// The shared shell of the questions asked between "Create Recipe" and the
// publish itself: what's wrong, the lines it applies to, and the ways out.
const PublishWarningModal: FC<PublishWarningModalProps> = ({
  lines,
  heading,
  contentLabel,
  children,
  secondary,
  primary,
  onClose,
  closeLabel,
}) => (
  <Modal
    isOpen={lines !== null}
    onRequestClose={onClose}
    style={panelModalStylesWith({
      // Count the padding in the width, or a phone loses the 16px side margins.
      boxSizing: 'border-box',
      maxWidth: '504px',
      width: 'calc(100% - 32px)',
    })}
    className='publish-warning-modal'
    contentLabel={contentLabel}
  >
    <h2 className='heading'>{heading}</h2>
    {children && <p className='text'>{children}</p>}
    <ul className='lines'>
      {lines?.map((line, i) => (
        <li key={`${i}-${line}`}>{line}</li>
      ))}
    </ul>
    <div className='options'>
      {closeLabel && (
        <button type='button' className='btn btn--outline' onClick={onClose}>
          {closeLabel}
        </button>
      )}
      <button
        type='button'
        className='btn btn--outline'
        onClick={secondary.onClick}
      >
        {secondary.label}
      </button>
      <button
        type='button'
        className='btn btn--primary'
        onClick={primary.onClick}
      >
        {primary.label}
      </button>
    </div>
  </Modal>
)

export default PublishWarningModal
