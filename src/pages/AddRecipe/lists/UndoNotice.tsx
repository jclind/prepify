import React, { FC } from 'react'

type UndoNoticeProps = { text: string; onUndo: () => void }

const UndoNotice: FC<UndoNoticeProps> = ({ text, onUndo }) => (
  <div className='cr-undo'>
    <span role='status'>{text}</span>
    <button type='button' onClick={onUndo}>
      Undo
    </button>
  </div>
)

export default UndoNotice
