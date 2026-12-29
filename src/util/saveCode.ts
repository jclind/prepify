import { useEffect } from 'react'

// Code only a save needs. Every page imports src/api/recipes.ts and AuthContext,
// so there it's loaded on use.
export const loadIngredientParser = () => import('@jclind/ingredient-parser')
export const loadStorage = () => import('firebase/storage')

// For forms that save. A deploy replaces these files, so a tab left open across
// one couldn't fetch them when the user presses Save. Opening the form gets them.
export const usePreloadSaveCode = (): void => {
  useEffect(() => {
    // If it fails here, the save tries again.
    loadIngredientParser().catch(() => {})
    loadStorage().catch(() => {})
  }, [])
}
