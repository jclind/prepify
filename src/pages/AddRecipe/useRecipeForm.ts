import React, {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react'
import axios from 'axios'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'react-hot-toast'
import { v4 as uuidv4 } from 'uuid'
import {
  AddRecipeErrorType,
  IngredientsType,
  InstructionsType,
  RecipeDraftContent,
  RecipeDraftType,
  RecipeEditFormType,
  RecipeFormType,
  RecipeType,
} from 'types'
import { ClockIcon } from 'src/Components/icons'
import { hrMinToMin } from 'src/util/hrMinToMin'
import { minToHrMin, prepMinToHrMin } from 'src/util/minToHrMin'
import { checkAchievements } from 'src/util/gamificationQuery'
import { isStep, numberSteps } from 'src/util/numberSteps'
import { servingsCount } from 'src/util/servingsCount'
import { unconfirmedPublish } from 'src/util/unconfirmedPublish'
import { unpricedIngredientLines } from 'src/util/unpricedIngredients'
import RecipeAPI, { type NutritionProblem } from 'src/api/recipes'
import DraftAPI from 'src/api/drafts'
import { toastUnreachable } from 'src/api/http-common'
import { useAuth } from 'src/context/AuthContext'
import { usePreloadSaveCode } from 'src/util/saveCode'
import {
  useDraftAutosave,
  hasDraftableContent,
  DraftStatus,
} from 'src/pages/AddRecipe/useDraftAutosave'
import {
  IngredientStatus,
  missingDataStatuses,
  withIngredientStatus,
} from 'src/pages/AddRecipe/Ingredients/ingredientEnrichment'
import { goTo } from 'src/pages/AddRecipe/goTo'
import type { IngredientListHandle } from 'src/pages/AddRecipe/Ingredients/IngredientsContainer/IngredientsContainer'
import type { AddBoxHandle } from 'src/pages/AddRecipe/lists/AddBox'
import { withRowIds, withTypedText } from 'src/pages/AddRecipe/typedText'
import { PhotoCrop, preparePhoto } from 'src/util/preparePhoto'
import {
  validateRecipeForm,
  isRecipeFormValid,
  TimeVal,
} from 'src/pages/AddRecipe/recipeFormValidation'

export type { TimeVal }

// A publish the server refused because the account has no username (DV-P3).
// The first sends the user to pick one, the second keeps them on the form
// because their recipe couldn't be saved as a draft to come back to.
export const USERNAME_REQUIRED_MESSAGE =
  "Pick a username to publish your recipe. When you're back, add the photo again."
export const USERNAME_REQUIRED_UNSAVED_MESSAGE =
  "Your draft couldn't be saved. Keep this tab open, pick a username in a new tab, then publish again."

// Same auth-expiry message on both the update and publish paths below.
const SESSION_EXPIRED =
  'Your session has expired — please sign in again and retry.'

// Shown when a recipe saves but is held by automated moderation for an admin to
// review before it appears publicly. Longer-lived than a normal toast (and not
// styled as an error — nothing went wrong) so the owner doesn't miss it.
const notifyPendingReview = () =>
  toast(
    'Your recipe was submitted and is pending review. It will appear publicly once approved.',
    { icon: React.createElement(ClockIcon), duration: 7000 }
  )

// DV-20: the recipe saved, but without fresh nutrition facts. Shown after the
// usual toast so the author knows why the facts are missing and how to add them.
const NUTRITION_NOTICES: Record<'add' | 'edit', string> = {
  add: "Nutrition facts couldn't be added this time. Edit the recipe later to try again.",
  edit: "Nutrition facts couldn't be updated this time. Edit the recipe later to try again.",
}
const notifyNutritionProblem = (mode: 'add' | 'edit', problem?: NutritionProblem) => {
  if (!problem) return
  // A plain toast, which gets the info icon.
  toast(NUTRITION_NOTICES[mode], { duration: 7000 })
}

// ─── Form-field state (useReducer) ──────────────────────────────────────────
// The recipe payload the user is building. Ancillary UI/status state (loading,
// errors, draft bookkeeping) stays as useState below — the reducer owns only the
// fields that make up the recipe/draft body.
export type RecipeFormState = {
  title: string
  recipeImage: File | undefined
  // Edit mode only: the recipe's current image URL, kept when the user doesn't
  // pick a new file. Cleared if they remove the image (forcing a new pick).
  existingImageUrl: string | undefined
  description: string
  // The raw servings field string ('' until typed). ServingsInput stores what was
  // typed; the numeric coercion lives at submit time (`Number(servings)` below)
  // and in the validator — so the type is honestly `string`, not a `number` that
  // a DOM string only pretends to be.
  servings: string
  prepTime: TimeVal
  cookTime: TimeVal
  fridgeLife: number
  freezerLife: number
  ingredients: IngredientsType[]
  instructions: InstructionsType[]
  cuisine: string
  mealTypes: string[]
  nutritionLabels: string[]
}

type SetFieldAction = {
  [K in keyof RecipeFormState]: {
    type: 'SET_FIELD'
    key: K
    value: React.SetStateAction<RecipeFormState[K]>
  }
}[keyof RecipeFormState]

type RecipeFormAction =
  | SetFieldAction
  | { type: 'LOAD_DRAFT'; draft: Partial<RecipeFormState> }

function recipeFormReducer(
  state: RecipeFormState,
  action: RecipeFormAction
): RecipeFormState {
  switch (action.type) {
    case 'SET_FIELD': {
      const key = action.key
      const prev = state[key]
      // Support both a direct value and the useState-style updater function, so
      // child setters keep their React.Dispatch<SetStateAction<T>> contract
      // (IngredientsContainer/InstructionsContainer rely on functional updates).
      const next =
        typeof action.value === 'function'
          ? (
              action.value as (
                p: RecipeFormState[typeof key]
              ) => RecipeFormState[typeof key]
            )(prev)
          : action.value
      return { ...state, [key]: next }
    }
    // Merged here, where updates queued just before it (a price coming back) are
    // already in.
    case 'LOAD_DRAFT':
      return { ...state, ...mergeDraft(state, action.draft) }
    default:
      return state
  }
}

function initFormState(initialRecipe?: RecipeType): RecipeFormState {
  return {
    title: initialRecipe?.title ?? '',
    recipeImage: undefined,
    existingImageUrl: initialRecipe?.recipeImage,
    description: initialRecipe?.description ?? '',
    servings: String(initialRecipe?.servings ?? ''),
    prepTime: initialRecipe ? prepMinToHrMin(initialRecipe.prepTime) : null,
    cookTime: initialRecipe ? minToHrMin(initialRecipe.cookTime) : null,
    fridgeLife: initialRecipe?.fridgeLife ?? 0,
    freezerLife: initialRecipe?.freezerLife ?? 0,
    ingredients: initialRecipe?.ingredients ?? [],
    instructions: initialRecipe?.instructions ?? [],
    cuisine: initialRecipe?.cuisine ?? '',
    mealTypes: initialRecipe?.mealTypes ?? [],
    // Author-selected diet tags (optional). In edit mode this pre-fills from the
    // recipe's existing nutritionLabels — including ones Edamam set on older
    // recipes — so the author can keep or correct them.
    nutritionLabels: initialRecipe?.nutritionLabels ?? [],
  }
}

// Fresh create-form defaults, used to detect which fields the user has already
// touched when a resumed draft lands mid-load. A field whose live value still
// equals its default here is "untouched" and safe to hydrate; one that differs
// was typed into during the async draft GET and must NOT be clobbered. See the
// merge guard in the resume-hydration effect.
const PRISTINE_FORM = initFormState()

const isUntouched = (live: RecipeFormState, key: keyof RecipeFormState) =>
  JSON.stringify(live[key]) === JSON.stringify(PRISTINE_FORM[key])

// Puts a loaded draft together with whatever was entered while it loaded. A
// field the user typed in wins over the draft's. A list keeps both, the draft's
// rows first, because a row added to what looked like an empty list isn't meant
// to replace the saved ones.
const mergeDraft = (live: RecipeFormState, draft: Partial<RecipeFormState>) => {
  const merged: Partial<RecipeFormState> = {
    ...Object.fromEntries(
      Object.entries(draft).filter(([key]) =>
        isUntouched(live, key as keyof RecipeFormState)
      )
    ),
    ingredients: [...(draft.ingredients ?? []), ...live.ingredients],
    instructions: numberSteps([...(draft.instructions ?? []), ...live.instructions]),
    mealTypes: [...new Set([...(draft.mealTypes ?? []), ...live.mealTypes])],
    nutritionLabels: [
      ...new Set([...(draft.nutritionLabels ?? []), ...live.nutritionLabels]),
    ],
  }
  return merged
}

// When `initialRecipe` is supplied the form runs in edit mode: every field is
// pre-populated from the existing recipe and submitting updates it (preserving
// ratings/saves) instead of creating a new one.
// `startOver` swaps this form for a new one (see the draft-loading effect).
export function useRecipeForm(
  initialRecipe?: RecipeType,
  startOver?: () => void
) {
  const isEditMode = !!initialRecipe

  const [state, dispatch] = useReducer(
    recipeFormReducer,
    initialRecipe,
    initFormState
  )
  const {
    title,
    recipeImage,
    existingImageUrl,
    description,
    servings,
    prepTime,
    cookTime,
    fridgeLife,
    freezerLife,
    ingredients,
    instructions,
    cuisine,
    mealTypes,
    nutritionLabels,
  } = state

  // Live mirror of the reducer state. The resume-hydration effect below runs its
  // HYDRATE dispatch inside an async `.then`, long after its closure captured the
  // state at effect time; it reads this ref to see whether the user typed into a
  // field during the sub-second draft load (the reducer state only changes on an
  // edit) and, if so, skips clobbering that field.
  const stateRef = useRef(state)
  stateRef.current = state

  // Stable per-field setters that preserve the useState dispatch contract, so
  // child components (and their React.memo boundaries) see an unchanging setter
  // reference. `dispatch` is stable, so these are built once.
  const setters = useMemo(() => {
    const make =
      <K extends keyof RecipeFormState>(
        key: K
      ): React.Dispatch<React.SetStateAction<RecipeFormState[K]>> =>
      value =>
        dispatch({ type: 'SET_FIELD', key, value } as RecipeFormAction)
    return {
      setTitle: make('title'),
      setRecipeImage: make('recipeImage'),
      setExistingImageUrl: make('existingImageUrl'),
      setDescription: make('description'),
      setServings: make('servings'),
      setPrepTime: make('prepTime'),
      setCookTime: make('cookTime'),
      setFridgeLife: make('fridgeLife'),
      setFreezerLife: make('freezerLife'),
      setIngredients: make('ingredients'),
      setInstructions: make('instructions'),
      setCuisine: make('cuisine'),
      setMealTypes: make('mealTypes'),
      setNutritionLabels: make('nutritionLabels'),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const [addRecipeLoading, setAddRecipeLoading] = useState(false)
  const [loadingProgress, setLoadingProgress] = useState(0)
  const addRecipeFormRef = useRef<HTMLDivElement>(null)
  // How the chosen photo is framed. Null until the author adjusts it.
  const [photoCrop, setPhotoCrop] = useState<PhotoCrop | null>(null)
  // Counts submits stopped by a field error, so each one scrolls to the first.
  const [failedSubmits, setFailedSubmits] = useState(0)
  const [errors, setErrors] = useState<Partial<AddRecipeErrorType>>({})
  const [isFormValid, setIsFormValid] = useState(false)
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false)
  // The lines of ingredients with no price, while the "publish without these
  // prices?" warning is open. Null when it's closed.
  const [unpricedWarning, setUnpricedWarning] = useState<string[] | null>(null)
  const [priceNextAfterClose, setPriceNextAfterClose] = useState(false)

  // What's typed in the add boxes and not in the lists yet. It's saved with the
  // draft as it's typed, and publishing adds it.
  const [ingredientText, setIngredientText] = useState('')
  const [stepText, setStepText] = useState('')
  // For the draft load below, which finishes long after it started.
  const typedRef = useRef('')
  typedRef.current = ingredientText + stepText
  const ingredientListRef = useRef<IngredientListHandle>(null)
  const stepListRef = useRef<AddBoxHandle>(null)
  // Publish was pressed and goes ahead by itself: 'added' once the text it took
  // from the add boxes is in the lists, 'priced' once every price is in. See the
  // effect below submit.
  const [publishOnce, setPublishOnce] = useState<'added' | 'priced' | null>(null)

  // Per-row ingredient enrichment status, lifted here (rather than living in
  // IngredientsContainer) so submission can be gated while any row's
  // nutrition/price lookup is still in flight — a submit inside that window
  // would persist the ingredient as ingredientData:null forever and understate
  // the stored serving price. Edit mode seeds rows already stored without data
  // (persisted before this gate existed) as errored, so they surface the retry
  // affordance instead of rendering settled.
  const [ingredientStatusById, setIngredientStatusById] = useState<
    Record<string, IngredientStatus>
  >(() => missingDataStatuses(state.ingredients))
  const setIngredientStatus = useCallback(
    (id: string, status: IngredientStatus | null) =>
      setIngredientStatusById(prev => withIngredientStatus(prev, id, status)),
    []
  )
  // Only rows still in the list count — a stale map entry for a removed row
  // must not wedge the form.
  const enrichmentPending = ingredients.some(
    ingr => ingredientStatusById[ingr.id] === 'loading'
  )

  usePreloadSaveCode()

  const navigate = useNavigate()
  const queryClient = useQueryClient()
  // Drafts are per-user; a signed-out visitor can still open /add-recipe (it's
  // not auth-guarded), so autosave must know when there's nobody to save for —
  // it then shows calm "sign in to save" copy instead of erroring.
  const uid = useAuth()?.user?.uid
  const isSignedIn = !!uid

  // ─── Draft autosave (create flow only) ────────────────────────────────────
  // Edit mode never touches drafts. In create mode the form is autosaved to a
  // server-side draft so unfinished recipes survive a refresh or navigating
  // away. The image is intentionally not part of a draft — it's re-picked on
  // resume (publish validation still requires one).
  const [searchParams, setSearchParams] = useSearchParams()
  const urlDraftId = isEditMode ? null : searchParams.get('draftId')
  const [draftId, setDraftId] = useState<string | null>(urlDraftId)
  // The `updatedAt` of the draft version currently on screen — set alongside
  // `draftId` (on resume-load below, and from the create response) so
  // useDraftAutosave has a base version to condition its first update on. See
  // useDraftAutosave's own tracking of subsequent saves.
  const [draftUpdatedAt, setDraftUpdatedAt] = useState<string | null>(null)
  // "Hydrated" gates autosave: true for a fresh create, briefly false while a
  // resumed draft loads into the fields.
  const [hydrated, setHydrated] = useState(!urlDraftId)
  // Something was entered while a draft loaded, so the form already holds more
  // than the draft does and needs saving.
  const [addedWhileLoading, setAddedWhileLoading] = useState(false)
  // Draft ids whose content is already on screen — either just loaded here, or
  // just created by autosave. The hydration effect skips these so our own URL
  // updates (and a resume of the draft we're already editing) don't trigger a
  // redundant reload.
  const ownedDraftsRef = useRef<Set<string>>(new Set())
  // True once a draft was resumed (loaded from the server) this session, used to
  // remind the user to re-add the image — drafts don't persist it. Not set for
  // drafts created in the current session (the user never had an image to lose).
  const [resumedFromDraft, setResumedFromDraft] = useState(false)

  // The draft in the URL couldn't be loaded, though it probably still exists.
  // The page shows an error with Try again in place of the form until it loads:
  // whatever the user typed into an empty form would win over the draft's own
  // content once it arrived (see the merge below), and be saved over it.
  const [failedDraft, setFailedDraft] = useState<{
    id: string
    retrying: boolean
  } | null>(null)
  const draftLoadError =
    failedDraft && failedDraft.id === urlDraftId ? failedDraft : null
  // Bumped to load the draft again.
  const [hydrationRetry, setHydrationRetry] = useState(0)
  const retryDraftLoad = () => {
    if (!draftLoadError || draftLoadError.retrying) return
    setFailedDraft({ ...draftLoadError, retrying: true })
    setHydrationRetry(n => n + 1)
  }

  // Load the draft named in the URL. The drafts menu and Back change it on the
  // same route, with no remount. If it now names another draft, or this form's
  // own never loaded, start over: what's on screen would be saved over the wrong
  // draft, or not at all. The same when it names none while a draft is on screen:
  // that's "Create Recipe" in the nav, or Back, and the next recipe typed would
  // replace this one.
  const firstUrlDraftId = useRef(urlDraftId)
  useEffect(() => {
    if (isEditMode) return
    const owned = !!urlDraftId && ownedDraftsRef.current.has(urlDraftId)
    if (
      (!urlDraftId && draftId) ||
      (urlDraftId !== firstUrlDraftId.current && !owned && (urlDraftId || !hydrated))
    ) {
      startOver?.()
      return
    }
    if (!urlDraftId || owned) return
    let cancelled = false
    setHydrated(false)
    DraftAPI.getDraft(urlDraftId)
      .then(draft => {
        if (cancelled) return
        ownedDraftsRef.current.add(urlDraftId)
        if (draft) {
          setDraftId(urlDraftId)
          setDraftUpdatedAt(draft.updatedAt)
          const hydrateValues: Partial<RecipeFormState> = {
            title: draft.title ?? '',
            description: draft.description ?? '',
            servings: String(draft.servings ?? ''),
            prepTime: draft.prepTime != null ? prepMinToHrMin(draft.prepTime) : null,
            cookTime: draft.cookTime != null ? minToHrMin(draft.cookTime) : null,
            fridgeLife: draft.fridgeLife ?? 0,
            freezerLife: draft.freezerLife ?? 0,
            ingredients: withRowIds(draft.ingredients ?? []),
            instructions: withRowIds(draft.instructions ?? []),
            cuisine: draft.cuisine ?? '',
            mealTypes: draft.mealTypes ?? [],
            nutritionLabels: draft.nutritionLabels ?? [],
          }
          // The form stays usable while the draft loads, so neither side may
          // overwrite the other.
          dispatch({ type: 'LOAD_DRAFT', draft: hydrateValues })
          const live = stateRef.current
          setAddedWhileLoading(
            !!typedRef.current.trim() ||
            (Object.keys(hydrateValues) as (keyof RecipeFormState)[]).some(
              key => !isUntouched(live, key)
            )
          )
          // A draft autosaved while a row's lookup was still in flight persists
          // that row as ingredientData:null. Nothing re-enriches on resume, so
          // without a status the row would render settled and the submit gate
          // would never see it — mark such rows errored (retryable) instead.
          setIngredientStatusById(prev => ({
            ...missingDataStatuses(hydrateValues.ingredients ?? []),
            ...prev,
          }))
          setResumedFromDraft(true)
        }
        setFailedDraft(null)
        setHydrated(true)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        const status = axios.isAxiosError(err) ? err.response?.status : undefined
        if (status === 404 || status === 403) {
          // The draft is genuinely gone or not the caller's. Drop only the
          // draftId param (preserving any other query params) and let the user
          // start a fresh draft.
          toast.error("Couldn't load that draft — starting a new one.")
          setFailedDraft(null)
          setDraftId(null)
          const next = new URLSearchParams(searchParams)
          next.delete('draftId')
          setSearchParams(next, { replace: true })
          setHydrated(true)
        } else {
          // Network trouble or a 5xx. hydrated stays false, so autosave stays
          // off and can't write over the draft.
          setFailedDraft({ id: urlDraftId, retrying: false })
        }
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlDraftId, hydrationRetry])

  // Serializable draft content mirrored from form state. Times are stored as
  // minutes (matching the recipe shape); empty values are omitted.
  const draftContent: RecipeDraftContent = useMemo(
    () => ({
      title,
      description,
      // Send explicit null (not undefined) when empty so clearing a field is
      // persisted rather than silently dropped from the payload — see
      // RecipeDraftContent.
      servings: servingsCount(servings),
      prepTime: prepTime ? hrMinToMin(prepTime) : null,
      cookTime: cookTime ? hrMinToMin(cookTime) : null,
      fridgeLife,
      freezerLife,
      ...withTypedText({ ingredients, instructions, ingredientText, stepText }),
      cuisine,
      mealTypes,
      nutritionLabels,
    }),
    [
      title,
      description,
      servings,
      prepTime,
      cookTime,
      fridgeLife,
      freezerLife,
      ingredients,
      instructions,
      ingredientText,
      stepText,
      cuisine,
      mealTypes,
      nutritionLabels,
    ]
  )

  // Names a publish the server hasn't confirmed, so it can tell another try from
  // another recipe. Kept with the draft too, for a try after a reload.
  const submitIdRef = useRef<string | null>(null)
  const draftIdRef = useRef(draftId)
  draftIdRef.current = draftId
  // The draft can be created after the first try.
  useEffect(() => {
    if (draftId && submitIdRef.current) {
      unconfirmedPublish.set(draftId, submitIdRef.current)
    }
  }, [draftId])

  // A brand-new draft is created once the form holds any real content, not just
  // a title (see hasDraftableContent). An all-default form still never creates
  // one, keeping the Drafts list and the per-user draft count clean; updating
  // an existing draft is unaffected.
  const canCreateDraft = hasDraftableContent(draftContent)

  // True once the form has unmounted. Before the autosave hook, so it's set by the
  // time that saves on the way out.
  const goneRef = useRef(false)
  useEffect(() => {
    goneRef.current = false
    return () => {
      goneRef.current = true
    }
  }, [])

  const { status: draftStatus, clearDraft, saveAndGetId, saveAll } = useDraftAutosave({
    content: draftContent,
    enabled: !isEditMode && hydrated,
    startsUnsaved: addedWhileLoading,
    isSignedIn,
    canCreate: canCreateDraft,
    draftId,
    draftUpdatedAt,
    onDraftCreated: (draft: RecipeDraftType) => {
      // Mark as owned before the URL sync below points the URL at it, so the
      // hydration effect doesn't reload the draft we just created.
      ownedDraftsRef.current.add(draft._id)
      setDraftId(draft._id)
      setDraftUpdatedAt(draft.updatedAt)
      queryClient.invalidateQueries({ queryKey: ['drafts'] })
    },
    onLimitReached: (message: string) => toast.error(message),
    onConflict: (message: string) => toast.error(message),
    onDeletedElsewhere: (message: string) => {
      // The URL belongs to another page by now.
      if (goneRef.current) return
      // The draft we were autosaving into was deleted elsewhere (another tab's
      // Drafts list, or the per-user cap trim evicting the oldest). Drop the dead
      // id + URL param — mirroring the hydration-404 recovery above — so the next
      // edit re-creates a fresh draft instead of retrying a doomed PUT. Current
      // work isn't lost: it re-creates on the next change.
      // Another tab may have published it, so the next try is a new recipe.
      submitIdRef.current = null
      setDraftId(null)
      setDraftUpdatedAt(null)
      const next = new URLSearchParams(searchParams)
      next.delete('draftId')
      setSearchParams(next, { replace: true })
      toast.error(message)
    },
    onEmptied: (id: string) => {
      queryClient.setQueryData<RecipeDraftType[]>(['drafts'], drafts =>
        drafts?.filter(draft => draft._id !== id)
      )
      queryClient.invalidateQueries({ queryKey: ['drafts'] })
      // The URL belongs to another page by now.
      if (goneRef.current) return
      submitIdRef.current = null
      setDraftId(null)
      setDraftUpdatedAt(null)
      // The form is blank again, so there's no photo to add back.
      setResumedFromDraft(false)
      const next = new URLSearchParams(searchParams)
      next.delete('draftId')
      setSearchParams(next, { replace: true })
    },
    onSavedOnLeave: () => {
      // On the way to pick a username, that message already covers it.
      if (!leavingRef.current) toast.success('Draft saved.')
    },
  })

  // Set when the form sends the user to another page. A draft created on the
  // way out must not pull them back by writing its id into this page's URL.
  const leavingRef = useRef(false)

  // Reflect the active draft id in the URL (replace) so a refresh resumes the
  // same draft rather than starting a second one.
  useEffect(() => {
    if (isEditMode || !draftId || leavingRef.current) return
    if (searchParams.get('draftId') === draftId) return
    const next = new URLSearchParams(searchParams)
    next.set('draftId', draftId)
    setSearchParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftId])

  // Leaves for another draft, or the list of them, once everything here is saved. A
  // save that failed after leaving would lose what was typed.
  const isPublishingRef = useRef(false)
  isPublishingRef.current = addRecipeLoading || publishOnce !== null
  const saveAndGoTo = async (path: string) => {
    const hasWork = hydrated && (!!draftId || canCreateDraft)
    const isSaved = !hasWork || (await saveAll())
    // Publish, or another way out, was clicked while this saved.
    if (isPublishingRef.current || leavingRef.current || goneRef.current) return
    if (!isSaved) {
      toast.error("This recipe couldn't be saved as a draft, so it's still open.")
      return
    }
    leavingRef.current = true
    queryClient.invalidateQueries({ queryKey: ['drafts'] })
    navigate(path)
  }

  const [unreadablePrep, setUnreadablePrep] = useState(false)
  const [unreadableCook, setUnreadableCook] = useState(false)
  const validate = () =>
    validateRecipeForm({
      title,
      recipeImage,
      existingImageUrl,
      description,
      servings,
      prepTime,
      unreadablePrep,
      unreadableCook,
      ingredients,
      instructions,
      mealTypes,
    })
  useEffect(() => {
    const newErrors = validate()
    setIsFormValid(isRecipeFormValid(newErrors))
    // Before the first submit we only compute validity, never surface errors.
    // After it, keep the shown errors in sync as fields are fixed, so a corrected
    // field clears its message instead of holding it until the next submit.
    if (!hasAttemptedSubmit) return
    setErrors(newErrors)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    title,
    recipeImage,
    existingImageUrl,
    description,
    servings,
    prepTime,
    ingredients,
    instructions,
    mealTypes,
    unreadablePrep,
    unreadableCook,
    hasAttemptedSubmit,
  ])

  // The submit button is a long way below the first fields. Bring the first error
  // into view once it has rendered.
  useEffect(() => {
    if (!failedSubmits) return
    goTo(addRecipeFormRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]'))
  }, [failedSubmits])

  // Each skip is the author answering that warning with "go on anyway". Every
  // other caller goes through handleSubmit.
  const submit = async ({ skipPriceCheck = false } = {}) => {
    if (addRecipeLoading) return
    setHasAttemptedSubmit(true)
    // Text still in an add box belongs in the recipe.
    const addedStep = stepListRef.current?.add()
    const addedIngredient = ingredientListRef.current?.add()
    if (addedIngredient === 'kept' || addedStep === 'kept') {
      // Too long, or the list is full. The box says which.
      ;(addedIngredient === 'kept' ? ingredientListRef : stepListRef).current?.focus()
      return
    }
    if (addedIngredient === 'added' || addedStep === 'added') {
      setPublishOnce('added')
      return
    }
    const submitErrors = validate()
    setErrors(submitErrors)
    if (!isRecipeFormValid(submitErrors)) {
      setFailedSubmits(count => count + 1)
      return
    }
    // Lookups end on their own, so wait for the last ones instead of asking the
    // author to press Publish again.
    if (enrichmentPending) {
      setPublishOnce('priced')
      return
    }

    // A row with no price adds $0, so the published per-serving price would be
    // low and nothing on the recipe page says so. Ask before publishing rather
    // than blocking: some authors won't know a price either.
    if (!skipPriceCheck) {
      const unpriced = unpricedIngredientLines(ingredients)
      if (unpriced.length > 0) {
        setUnpricedWarning(unpriced)
        return
      }
    }

    setAddRecipeLoading(true)
    let photo = recipeImage
    try {
      if (recipeImage) photo = await preparePhoto(recipeImage, photoCrop)
    } catch {
      toast.error("That photo couldn't be opened. Please try another one.")
      setters.setRecipeImage(undefined)
      setAddRecipeLoading(false)
      return
    }
    // Shared form-state → payload mapping; the two branches differ only in the
    // image field (optional on edit, required on create) and which API they call.
    const formData = {
      // Persist the trimmed title so surrounding whitespace can't render a
      // blank/mis-aligned <h1> (validation already rejects an all-blank title).
      title: title.trim(),
      prepTime: hrMinToMin(prepTime),
      cookTime: hrMinToMin(cookTime),
      servings: servingsCount(servings) ?? 0,
      fridgeLife,
      freezerLife,
      description,
      ingredients,
      // Recipes and drafts saved before labels stopped taking a number carry
      // wrong step numbers, so number them again on every save.
      instructions: numberSteps(instructions.filter(row => !isStep(row) || row.content.trim())),
      cuisine,
      mealTypes,
      nutritionLabels,
    }
    if (isEditMode && initialRecipe) {
      const editData: RecipeEditFormType = { ...formData, recipeImage: photo }
      const result = await RecipeAPI.editRecipe(
        initialRecipe._id,
        editData,
        initialRecipe,
        setLoadingProgress
      )
      if (result.status === 'auth-error') {
        toast.error(SESSION_EXPIRED)
      } else if (result.status === 'success') {
        // Write the server's updated recipe straight into the cache rather than
        // invalidating: invalidation would refetch GET /getRecipe (which bumps
        // the public view counter) and briefly flash stale data. The created
        // list still needs a refetch to reorder/relabel.
        queryClient.setQueryData(['recipe', initialRecipe._id], result.recipe)
        queryClient.invalidateQueries({ queryKey: ['created-recipes'] })
        // A medium-confidence moderation hold saves the edit but withholds it from
        // public reads until an admin clears it; tell the owner instead of the
        // usual "updated" so a silently-hidden recipe isn't a surprise.
        if (result.recipe.status === 'pending_review') {
          notifyPendingReview()
        } else {
          toast.success('Recipe updated.')
        }
        // "Added" when the recipe had no facts to update.
        notifyNutritionProblem(
          initialRecipe.nutritionData ? 'edit' : 'add',
          result.nutritionProblem
        )
        navigate(`/recipes/${initialRecipe._id}`)
      } else {
        if (result.unreachable) toastUnreachable(result.message)
        else toast.error(result.message)
      }
    } else {
      const recipeData: RecipeFormType = { ...formData, recipeImage: photo! }
      // With a draft, only the stored id counts: another tab may have published
      // this draft since the last try here.
      const submitId =
        (draftId ? unconfirmedPublish.get(draftId) : submitIdRef.current) ?? uuidv4()
      submitIdRef.current = submitId
      if (draftId) unconfirmedPublish.set(draftId, submitId)
      const result = await RecipeAPI.addRecipe(recipeData, setLoadingProgress, submitId)
      if (result.status === 'success') {
        submitIdRef.current = null
        if (draftIdRef.current) unconfirmedPublish.clear(draftIdRef.current)
      }
      if (result.status === 'auth-error') {
        toast.error(SESSION_EXPIRED)
      } else if (result.status === 'username-required') {
        // Only an account whose onboarding check never got an answer gets here.
        // Save the draft first and link back to it: the draftId in this render
        // can predate a draft autosave created while the publish ran. The
        // username page sends the user back. Drafts don't keep the photo. If
        // the draft can't be saved, leaving would lose the recipe, so stay.
        const savedDraftId = await saveAndGetId()
        if (savedDraftId) {
          toast(USERNAME_REQUIRED_MESSAGE, { duration: 7000 })
          leavingRef.current = true
          navigate('/create-username', {
            replace: true,
            state: {
              from: {
                pathname: '/add-recipe',
                search: `?draftId=${savedDraftId}`,
                hash: '',
              },
            },
          })
        } else {
          toast.error(USERNAME_REQUIRED_UNSAVED_MESSAGE, { duration: 12000 })
        }
      } else if (result.status === 'success') {
        // Recipe is saved — remove the now-redundant draft (and stop autosave
        // from recreating it on unmount) before navigating away. Only when the
        // form is hydrated: if a resumed draft failed to load (transient error),
        // draftId still points at that draft but its real content was never on
        // screen, so clearing it would silently delete an untouched draft that is
        // unrelated to what we just published.
        // Not awaited: the recipe is already live, so a delete that never answers
        // mustn't hold the page. The drafts list refreshes once it finishes.
        void (hydrated ? clearDraft() : Promise.resolve()).then(() =>
          queryClient.invalidateQueries({ queryKey: ['drafts'] })
        )
        if (result.pendingReview) {
          notifyPendingReview()
        } else {
          toast.success('Recipe published.')
          // Only a public recipe counts, so a held one has nothing to check.
          void checkAchievements(queryClient, uid)
        }
        notifyNutritionProblem(result.keptNutrition ? 'edit' : 'add', result.nutritionProblem)
        navigate(`/recipes/${result.id}`)
      } else {
        if (result.unreachable) toastUnreachable(result.message)
        else toast.error(result.message)
      }
    }
    setAddRecipeLoading(false)
    setLoadingProgress(100)
  }

  const handleSubmit = () => submit()
  // An ordinary submit from here, so it still checks the form and asks about an
  // ingredient that came back without a price.
  useEffect(() => {
    if (!publishOnce || (publishOnce === 'priced' && enrichmentPending)) return
    setPublishOnce(null)
    void submit()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publishOnce, enrichmentPending])
  const publishWithoutPrices = () => {
    setUnpricedWarning(null)
    return submit({ skipPriceCheck: true })
  }
  // Takes the author to the first price box to fill in.
  const addPrices = () => {
    setUnpricedWarning(null)
    setPriceNextAfterClose(true)
  }
  const afterUnpricedClose = () => {
    if (priceNextAfterClose) ingredientListRef.current?.priceNext()
    setPriceNextAfterClose(false)
    return priceNextAfterClose
  }

  return {
    isEditMode,
    // field values
    title,
    recipeImage,
    existingImageUrl,
    description,
    servings,
    prepTime,
    cookTime,
    fridgeLife,
    freezerLife,
    ingredients,
    instructions,
    cuisine,
    mealTypes,
    nutritionLabels,
    // setters
    ...setters,
    // status / derived
    errors,
    isFormValid,
    ingredientStatusById,
    setIngredientStatus,
    addRecipeLoading: addRecipeLoading || publishOnce !== null,
    loadingProgress,
    setLoadingProgress,
    draftStatus,
    draftId,
    draftLoadError,
    retryDraftLoad,
    isDraftLoaded: hydrated,
    saveAndGoTo,
    resumedFromDraft,
    addRecipeFormRef,
    // handlers
    setUnreadablePrep,
    setUnreadableCook,
    ingredientListRef,
    stepListRef,
    ingredientText,
    setIngredientText,
    stepText,
    setStepText,
    photoCrop,
    setPhotoCrop,
    handleSubmit,
    unpricedWarning,
    publishWithoutPrices,
    addPrices,
    afterUnpricedClose,
  }
}

export type { DraftStatus }
