import React, { FC } from 'react'
import { ingredientText } from 'src/util/ingredientText'
import { ParsedIngredient } from 'types'
import './IngredientItemText.scss'

const IngredientItemText: FC<{ parsed: ParsedIngredient }> = ({ parsed }) => {
  const { amount, name } = ingredientText(parsed)
  return (
    <div className='ingredient-item-text'>
      <p>
        {amount && (
          <>
            <strong>{amount}</strong>{' '}
          </>
        )}
        <span>{name}</span>
      </p>
    </div>
  )
}

export default IngredientItemText
