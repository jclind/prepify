import React, { FC, useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ChevronDownIcon } from 'src/Components/icons'
import DraftAPI from 'src/api/drafts'
import { ACCOUNT_DRAFTS_PATH } from 'src/routes'
import './DraftsMenu.scss'

// The rest are on the Drafts page.
const MAX_ROWS = 5

const draftName = (title?: string) => title?.trim() || 'Untitled draft'

const editedOn = (updatedAt: string) => {
  const date = new Date(Number(updatedAt))
  if (Number.isNaN(date.getTime())) return ''
  const now = new Date()
  if (date.toDateString() === now.toDateString()) return 'Today'
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    // Without the year, a date this old could be read as a recent one.
    year: now.getTime() - date.getTime() > 300 * 86_400_000 ? 'numeric' : undefined,
  })
}

type DraftsMenuProps = {
  // The draft on screen, if there is one yet, and its name as typed so far.
  currentId: string | null
  currentTitle: string
  disabled: boolean
  onOpen: (id: string) => void
}

// The button beside the create page's heading that lists the user's drafts.
// Nothing shows until there's a draft to switch to. It's a button with a panel of
// links, not an ARIA menu, for the same reasons as DesktopAccountMenu.
const DraftsMenu: FC<DraftsMenuProps> = ({ currentId, currentTitle, disabled, onOpen }) => {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()

  const { data: drafts = [] } = useQuery({
    queryKey: ['drafts'],
    queryFn: () => DraftAPI.listDrafts(),
  })

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      buttonRef.current?.focus()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  // Newest first, as the server sends them.
  const others = drafts.filter(draft => draft._id !== currentId)
  if (others.length === 0) return null

  // The typed name is empty while the draft loads.
  const currentName = currentTitle || drafts.find(draft => draft._id === currentId)?.title
  const count = others.length + (currentId ? 1 : 0)
  const isOpen = open && !disabled

  return (
    <div
      className='cr-drafts'
      ref={ref}
      // Tabbing out closes it. A click on nothing focusable has no relatedTarget.
      onBlur={e => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <button
        ref={buttonRef}
        type='button'
        className='cr-drafts-button'
        aria-expanded={isOpen}
        aria-controls={panelId}
        disabled={disabled}
        onClick={() => setOpen(o => !o)}
      >
        {count} {count === 1 ? 'draft' : 'drafts'}
        <ChevronDownIcon aria-hidden='true' />
      </button>
      <div className='cr-drafts-panel' id={panelId} hidden={!isOpen}>
        <ul>
          {currentId && (
            <li className='current' aria-current='true'>
              <span className='name'>{draftName(currentName)}</span>{' '}
              <span className='when'>Open now</span>
            </li>
          )}
          {others.slice(0, currentId ? MAX_ROWS - 1 : MAX_ROWS).map(draft => (
            <li key={draft._id}>
              <Link
                to={`/add-recipe?draftId=${draft._id}`}
                onClick={e => {
                  // A new tab leaves this page as it is.
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
                  e.preventDefault()
                  setOpen(false)
                  onOpen(draft._id)
                }}
              >
                <span className='name'>{draftName(draft.title)}</span>{' '}
                <span className='when'>{editedOn(draft.updatedAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
        <Link to={ACCOUNT_DRAFTS_PATH} className='all'>
          All drafts
        </Link>
      </div>
    </div>
  )
}

export default DraftsMenu
