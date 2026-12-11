import { InstructionsType } from 'types'

type Step = Extract<InstructionsType, { content: string }>

export const isStep = (instr: InstructionsType): instr is Step =>
  'content' in instr

// Number the steps 1, 2, 3... in list order. Section labels take no number.
export const numberSteps = (list: InstructionsType[]): InstructionsType[] => {
  let count = 0
  return list.map(instr => {
    if (!isStep(instr)) return instr
    count++
    return { ...instr, index: count }
  })
}
