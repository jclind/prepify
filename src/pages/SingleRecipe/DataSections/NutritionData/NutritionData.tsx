import React, { FC } from 'react'
import { NutritionDataType } from 'types'
import {
  getQuantity,
  nutritionSource,
  percentDailyValue,
  safeNutrientMap,
} from 'src/util/nutrition'

type NutritionDataProps = {
  data: NutritionDataType
  servings: number
}

// The four people plan meals around get a bar. The rest are listed beside them.
const MACROS = [
  { key: 'PROCNT', label: 'Protein', unit: 'g' },
  { key: 'CHOCDF', label: 'Carbs', unit: 'g' },
  { key: 'FAT', label: 'Fat', unit: 'g' },
  { key: 'FIBTG', label: 'Fiber', unit: 'g' },
]
const OTHERS = [
  { key: 'FASAT', label: 'Saturated fat', unit: 'g' },
  { key: 'SUGAR', label: 'Sugars', unit: 'g' },
  { key: 'CHOLE', label: 'Cholesterol', unit: 'mg' },
  { key: 'NA', label: 'Sodium', unit: 'mg' },
]

const NutritionData: FC<NutritionDataProps> = ({ data, servings }) => {
  const nutrients = safeNutrientMap(data.totalNutrients)
  const calories = getQuantity(data.calories, servings)

  // Only the ones with a value: older recipes can be missing some, or all.
  const withValues = (rows: typeof MACROS) =>
    rows.flatMap(({ key, label, unit }) => {
      const total = nutrients[key]?.quantity
      const amount = getQuantity(total, servings)
      if (amount == null) return []
      const percent = percentDailyValue(key, total, servings)
      return [{ label, amount: `${amount.toLocaleString('en-US')} ${unit}`, percent }]
    })
  const macros = withValues(MACROS)
  const others = withValues(OTHERS)
  const source = nutritionSource(data)

  // Nothing usable, so no empty card.
  if (calories == null && !macros.length && !others.length) return null

  return (
    <section className='card nutrition-card'>
      <div className='recipe-nutrition-data'>
        <div className='nd-head'>
          <h3>Nutrition</h3>
          <span className='nd-per'>
            Per serving{macros.length || others.length ? ' · % daily value' : ''}
          </span>
        </div>
        {calories != null && (
          <div className='nd-cal'>
            <strong>{calories}</strong> calories
          </div>
        )}
        {(macros.length > 0 || others.length > 0) && (
          <div className='nd-grid'>
            {macros.length > 0 && (
              <div className='nd-macros'>
                {macros.map(({ label, amount, percent }) => (
                  <div className='nd-macro' key={label}>
                    <div className='nd-macro-top'>
                      <span>{label}</span>
                      <span>
                        {amount} <span className='nd-dv'>{percent}%</span>
                      </span>
                    </div>
                    <div className='nd-track'>
                      <div
                        className='nd-fill'
                        style={{ width: `${Math.min(percent ?? 0, 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
            {others.length > 0 && (
              <table className='nd-facts'>
                <tbody>
                  {others.map(({ label, amount, percent }) => (
                    <tr key={label}>
                      <th scope='row'>{label}</th>
                      <td>
                        {amount}{' '}
                        <span className='nd-dv'>{percent != null && `${percent}%`}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
        {source && <p className='nd-source'>{source}</p>}
      </div>
    </section>
  )
}

export default NutritionData
