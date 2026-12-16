import React, { FC, ReactNode } from 'react'
import Modal from 'react-modal'
import { CloseIcon } from 'src/Components/icons'
import { panelModalStylesWith } from 'src/util/modalStyles'
import './PublishWarningModal.scss'

type PublishWarningAction = { label: string; onClick: () => void }
export type PublishWarningRow = { marker: ReactNode; text: string }

type PublishWarningModalProps = {
  // What the warning is about, each drawn like its row in the form. Null keeps
  // the modal closed.
  rows: PublishWarningRow[] | null
  heading: string
  contentLabel: string
  children?: ReactNode
  primary: PublishWarningAction
  secondary: PublishWarningAction
  // Goes back to the form: the X, Escape, and a click outside.
  onClose: () => void
  onAfterClose?: () => void
}

// Safari can't scroll a list from the keyboard unless the list takes focus. Only
// a list that scrolls gets the extra Tab stop.
const focusableIfScrolls = (list: HTMLUListElement | null) => {
  if (list && list.scrollHeight > list.clientHeight) list.tabIndex = 0
}

// The shared shell of the questions asked between "Create Recipe" and the
// publish itself: what's wrong, the rows it applies to, and the ways out.
const PublishWarningModal: FC<PublishWarningModalProps> = ({
  rows,
  heading,
  contentLabel,
  children,
  primary,
  secondary,
  onClose,
  onAfterClose,
}) => (
  <Modal
    isOpen={rows !== null}
    onRequestClose={onClose}
    onAfterClose={onAfterClose}
    style={panelModalStylesWith({
      // Count the padding in the width, or a phone loses the 16px side margins.
      boxSizing: 'border-box',
      maxWidth: '440px',
      width: 'calc(100% - 32px)',
      maxHeight: 'calc(100% - 32px)',
      display: 'flex',
      flexDirection: 'column',
      overflowY: 'auto',
      padding: undefined,
      borderRadius: undefined,
    })}
    className='publish-warning-modal'
    contentLabel={contentLabel}
  >
    <button
      type='button'
      className='close btn btn--icon btn--ghost'
      aria-label='Go back'
      onClick={onClose}
    >
      <CloseIcon aria-hidden='true' />
    </button>
    <h2 className='heading'>{heading}</h2>
    {children && <p className='text'>{children}</p>}
    <ul className='rows' ref={focusableIfScrolls}>
      {rows?.map(({ marker, text }, i) => (
        <li key={`${i}-${text}`}>
          {marker}
          <span className='row-text'>{text}</span>
        </li>
      ))}
    </ul>
    <div className='options'>
      <button
        type='button'
        className='btn btn--primary btn--block'
        onClick={primary.onClick}
      >
        {primary.label}
      </button>
      <button
        type='button'
        className='btn btn--outline btn--block'
        onClick={secondary.onClick}
      >
        {secondary.label}
      </button>
    </div>
  </Modal>
)

// The row markers, matching the two lists in the form.
export const IngredientMarker: FC<{ children: ReactNode }> = ({ children }) => (
  <span className='marker marker--ingredient'>{children}</span>
)
export const StepMarker: FC<{ step: number }> = ({ step }) => (
  <span className='marker marker--step'>
    <span className='sr-only'>Step </span>
    {step}
  </span>
)

export default PublishWarningModal
