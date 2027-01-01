import React, { FC, Ref, useImperativeHandle, useRef, useState } from 'react'
import { InstructionsType } from 'types'
import FormInput from 'src/Components/Form/FormInput'
import { v4 as uuidv4 } from 'uuid'
import AddLabel from 'src/pages/AddRecipe/AddLabel/AddLabel'
import InstructionList from 'src/pages/AddRecipe/Instructions/InstructionList/InstructionList'
import { AddBoxHandle, goToBox } from 'src/pages/AddRecipe/leftoverText'
import { isStep, numberSteps } from 'src/util/numberSteps'
import { INSTRUCTION_MAX_LENGTH } from 'src/util/recipeLimits'

type InstructionsContainerProps = {
  instructions: InstructionsType[]
  setInstructions: React.Dispatch<React.SetStateAction<InstructionsType[]>>
  addBoxRef?: Ref<AddBoxHandle>
}

const InstructionsContainer: FC<InstructionsContainerProps> = ({
  instructions,
  setInstructions,
  addBoxRef,
}) => {
  const [inputVal, setInputVal] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const addInstructionToList = (data: InstructionsType) => {
    setInstructions((prev: InstructionsType[]) => {
      const update: InstructionsType[] = [...prev, data]
      return update
    })
  }
  const removeInstruction = (removeId: string) => {
    setInstructions(prev => numberSteps(prev.filter(instr => instr.id !== removeId)))
  }

  const addInstruction = (data: { label: string } | { content: string }) => {
    setInstructions(prev => {
      const id = uuidv4().toString()
      const instructionData: InstructionsType =
        'label' in data
          ? { ...data, id }
          : { ...data, index: prev.filter(isStep).length + 1, id }
      return [...prev, instructionData]
    })
  }

  const handleEnter = () => {
    const content = inputVal.trim()
    if (!content) return false
    setInputVal('')
    addInstruction({ content })
    return true
  }

  useImperativeHandle(addBoxRef, () => ({
    text: inputVal.trim(),
    add: handleEnter,
    clear: () => setInputVal(''),
    focus: () => goToBox(inputRef.current),
  }))

  const stepCount = instructions.filter(isStep).length

  return (
    <div className='ingredients-container'>
      <FormInput
        size='compact'
        ariaLabel='Add a step'
        placeholder='e.g. Boil the rice, press Enter'
        val={inputVal}
        setVal={setInputVal}
        onEnter={handleEnter}
        characterLimit={INSTRUCTION_MAX_LENGTH}
        inputRef={inputRef}
      />
      <InstructionList
        instructions={instructions}
        setInstructions={setInstructions}
        removeInstruction={removeInstruction}
      />
      <div className='ingredients-footer'>
        <AddLabel addToList={addInstructionToList} />
        {stepCount > 0 && (
          <span className='footer-meta'>
            {stepCount} {stepCount === 1 ? 'step' : 'steps'}
          </span>
        )}
      </div>
    </div>
  )
}

export default InstructionsContainer
