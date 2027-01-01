import React, { FC, useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { CameraIcon } from 'src/Components/icons'
import {
  ACCEPTED_PHOTOS,
  MAX_PHOTO_BYTES,
  PhotoCrop,
} from 'src/pages/AddRecipe/PhotoInput/preparePhoto'
import './PhotoInput.scss'

const CENTERED: PhotoCrop = { x: 50, y: 50, zoom: 1 }
const MAX_ZOOM = 3

type PhotoInputProps = {
  photo: File | undefined
  setPhoto: React.Dispatch<React.SetStateAction<File | undefined>>
  crop: PhotoCrop | null
  setCrop: (crop: PhotoCrop | null) => void
  // Edit mode: the photo the recipe already has.
  currentUrl?: string
  invalid?: boolean
  describedBy?: string
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

// The recipe photo, in the same 4:3 frame the recipe page uses. Choose one, drop
// one on the box, or paste one anywhere on the page. Adjust moves and zooms it.
const PhotoInput: FC<PhotoInputProps> = ({
  photo,
  setPhoto,
  crop,
  setCrop,
  currentUrl,
  invalid,
  describedBy,
}) => {
  const fileRef = useRef<HTMLInputElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const imageRef = useRef<HTMLImageElement>(null)
  const adjustRef = useRef<HTMLButtonElement>(null)
  const dragRef = useRef<{ x: number; y: number; from: PhotoCrop } | null>(null)
  const [isAdjusting, setIsAdjusting] = useState(false)
  const [isOver, setIsOver] = useState(false)

  const url = useMemo(() => (photo ? URL.createObjectURL(photo) : undefined), [photo])
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url)
  }, [url])

  const choose = (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = ''
    if (!file) return
    if (!ACCEPTED_PHOTOS.includes(file.type)) {
      toast.error('Please choose a JPEG, PNG, or WebP photo.', { id: 'recipe-photo' })
      return
    }
    if (file.size > MAX_PHOTO_BYTES) {
      toast.error('That photo is over 50 MB. Please choose a smaller one.', { id: 'recipe-photo' })
      return
    }
    setPhoto(file)
    setCrop(null)
    setIsAdjusting(false)
  }
  const chooseRef = useRef(choose)
  chooseRef.current = choose

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find(f => f.type.startsWith('image/'))
      // Text copied from a document can carry a picture of itself along.
      if (!file || e.clipboardData?.getData('text/plain')) return
      e.preventDefault()
      chooseRef.current(file)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [])

  const shown = crop ?? CENTERED
  // Dragging right shows more of the left side, so the percentage goes down. Only
  // the part of the photo outside the frame can be moved into it.
  const pan = (from: PhotoCrop, dx: number, dy: number) => {
    const frame = frameRef.current
    const image = imageRef.current
    if (!frame || !image?.naturalWidth) return
    const fill = Math.max(
      frame.clientWidth / image.naturalWidth,
      frame.clientHeight / image.naturalHeight
    )
    const hiddenX = image.naturalWidth * fill * from.zoom - frame.clientWidth
    const hiddenY = image.naturalHeight * fill * from.zoom - frame.clientHeight
    setCrop({
      ...from,
      x: hiddenX > 1 ? clamp(from.x - (dx / hiddenX) * 100, 0, 100) : from.x,
      y: hiddenY > 1 ? clamp(from.y - (dy / hiddenY) * 100, 0, 100) : from.y,
    })
  }

  const drop = {
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return
      e.preventDefault()
      setIsOver(true)
    },
    onDragLeave: () => setIsOver(false),
    onDrop: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return
      e.preventDefault()
      setIsOver(false)
      choose(e.dataTransfer.files[0])
    },
  }

  const fileInput = (
    <input
      ref={fileRef}
      type='file'
      className='sr-only'
      accept={ACCEPTED_PHOTOS.join(',')}
      aria-label='Recipe photo'
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      onChange={e => choose(e.target.files?.[0])}
    />
  )

  const src = url ?? currentUrl
  if (!src) {
    return (
      <label className={`cr-photo empty ${isOver ? 'over' : ''} ${invalid ? 'invalid' : ''}`} {...drop}>
        {fileInput}
        <CameraIcon />
        <span>Add a photo</span>
        <small>or drop one here</small>
      </label>
    )
  }

  return (
    <div
      ref={frameRef}
      className={`cr-photo ${isOver ? 'over' : ''} ${isAdjusting ? 'adjusting' : ''}`}
      {...drop}
    >
      <div
        className='cr-photo-pan'
        {...(isAdjusting && {
          tabIndex: 0,
          role: 'group',
          'aria-label': 'Photo position. Use the arrow keys to move it',
          onKeyDown: (e: React.KeyboardEvent) => {
            const step = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[
              e.key
            ]
            if (!step) return
            e.preventDefault()
            pan(shown, step[0] * 12, step[1] * 12)
          },
          onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
            dragRef.current = { x: e.clientX, y: e.clientY, from: shown }
            e.currentTarget.setPointerCapture(e.pointerId)
          },
          onPointerMove: (e: React.PointerEvent) => {
            const start = dragRef.current
            if (start) pan(start.from, e.clientX - start.x, e.clientY - start.y)
          },
          onPointerUp: () => {
            dragRef.current = null
          },
          onPointerCancel: () => {
            dragRef.current = null
          },
        })}
      >
        <img
          ref={imageRef}
          src={src}
          alt='Your recipe'
          draggable={false}
          style={{
            objectPosition: `${shown.x}% ${shown.y}%`,
            transformOrigin: `${shown.x}% ${shown.y}%`,
            transform: shown.zoom > 1 ? `scale(${shown.zoom})` : undefined,
          }}
          // A damaged file has the right type and still can't be shown.
          onError={() => {
            if (!photo) return
            setPhoto(current => (current === photo ? undefined : current))
            toast.error("That photo couldn't be opened. Please try another one.", {
              id: 'recipe-photo',
            })
          }}
        />
      </div>
      <div className='cr-photo-tools'>
        {isAdjusting ? (
          <>
            <input
              type='range'
              aria-label='Zoom'
              min={1}
              max={MAX_ZOOM}
              step={0.01}
              value={shown.zoom}
              onChange={e => setCrop({ ...shown, zoom: Number(e.target.value) })}
            />
            <button
              type='button'
              onClick={() => {
                setIsAdjusting(false)
                requestAnimationFrame(() => adjustRef.current?.focus())
              }}
            >
              Done
            </button>
          </>
        ) : (
          <>
            {/* A label, so the file box it opens is the real, focusable control. */}
            <label className='cr-photo-replace'>
              {fileInput}
              Replace
            </label>
            {/* A photo already on the site can't be redrawn here. */}
            {photo && (
              <button type='button' ref={adjustRef} onClick={() => setIsAdjusting(true)}>
                Adjust
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export default PhotoInput
