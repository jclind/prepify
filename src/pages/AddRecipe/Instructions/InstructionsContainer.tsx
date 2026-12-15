import React, { FC, useState } from 'react'
import { InstructionsType } from 'types'
import FormInput from 'src/Components/Form/FormInput'
import { v4 as uuidv4 } from 'uuid'
import AddLabel from 'src/pages/AddRecipe/AddLabel/AddLabel'
import InstructionList from 'src/pages/AddRecipe/Instructions/InstructionList/InstructionList'
import { isStep, numberSteps } from 'src/util/numberSteps'
import { INSTRUCTION_MAX_LENGTH } from 'src/util/recipeLimits'

type InstructionsContainerProps = {
  instructions: InstructionsType[]
  setInstructions: React.Dispatch<React.SetStateAction<InstructionsType[]>>
}

const InstructionsContainer: FC<InstructionsContainerProps> = ({
  instructions,
  setInstructions,
}) => {
  const [inputVal, setInputVal] = useState('')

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
    if (!inputVal) return
    setInputVal('')
    addInstruction({ content: inputVal })
  }

  const stepCount = instructions.filter(isStep).length

  return (
    <div className='ingredients-container'>
      <FormInput
        size='compact'
        placeholder='Add instruction for your recipe.'
        val={inputVal}
        setVal={setInputVal}
        onEnter={handleEnter}
        characterLimit={INSTRUCTION_MAX_LENGTH}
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
