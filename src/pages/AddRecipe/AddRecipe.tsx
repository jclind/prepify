import { AlertCircleIcon, InfoIcon } from 'src/Components/icons'
import React, { FC, useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { RecipeType } from 'types'
import LoadingBar from 'react-top-loading-bar'
import FormInput from 'src/Components/Form/FormInput'
import ImagePicker from 'src/pages/AddRecipe/ImagePicker/ImagePicker'
import './AddRecipe.scss'
import RecipeFormTextArea from 'src/pages/AddRecipe/RecipeFormTextArea'
import ServingsInput from 'src/pages/AddRecipe/ServingsInput/ServingsInput'
import TimeInput from 'src/pages/AddRecipe/TimeInput/TimeInput'
import IngredientsContainer from 'src/pages/AddRecipe/Ingredients/IngredientsContainer/IngredientsContainer'
import InstructionsContainer from 'src/pages/AddRecipe/Instructions/InstructionsContainer'
import CuisineSelector from 'src/pages/AddRecipe/CuisineSelector/CuisineSelector'
import MealTypeSelector from 'src/pages/AddRecipe/MealTypeSelector/MealTypeSelector'
import DietSelector from 'src/pages/AddRecipe/DietSelector/DietSelector'
import { TITLE_MAX_LENGTH, DESCRIPTION_MAX_LENGTH } from 'src/util/recipeLimits'
import styles from 'src/_exports.module.scss'
import EmptyState from 'src/Components/EmptyState/EmptyState'
import FormField from 'src/pages/AddRecipe/FormField'
import AddRecipeSummaryBar from 'src/pages/AddRecipe/AddRecipeSummaryBar'
import { Helmet } from 'react-helmet-async'
import DraftSaveStatus from 'src/pages/AddRecipe/DraftSaveStatus'
import DraftResumeBanner from 'src/pages/AddRecipe/DraftResumeBanner'
import { useRecipeForm } from 'src/pages/AddRecipe/useRecipeForm'
import LeftoverTextModal from 'src/pages/AddRecipe/LeftoverTextModal'
import UnpricedIngredientsModal from 'src/pages/AddRecipe/UnpricedIngredientsModal'

// When `initialRecipe` is supplied the form runs in edit mode: every field is
// pre-populated from the existing recipe and submitting updates it (preserving
// ratings/saves) instead of creating a new one. All form state, validation,
// draft autosave and submit orchestration live in useRecipeForm; this component
// is the presentation layer.
type AddRecipeProps = { initialRecipe?: RecipeType }

const RecipeForm: FC<AddRecipeProps & { startOver: () => void }> = ({
  initialRecipe,
  startOver,
}) => {
  const navigate = useNavigate()
  const {
    isEditMode,
    title,
    recipeImage,
    existingImageUrl,
    description,
    servings,
    prepTime,
    cookTime,
    ingredients,
    instructions,
    cuisine,
    mealTypes,
    nutritionLabels,
    setTitle,
    setRecipeImage,
    setExistingImageUrl,
    setDescription,
    setServings,
    setPrepTime,
    setCookTime,
    setIngredients,
    setInstructions,
    setCuisine,
    setMealTypes,
    setNutritionLabels,
    errors,
    isFormValid,
    ingredientStatusById,
    setIngredientStatus,
    addRecipeLoading,
    loadingProgress,
    setLoadingProgress,
    draftStatus,
    draftId,
    draftLoadError,
    retryDraftLoad,
    resumedFromDraft,
    addRecipeFormRef,
    ingredientBoxRef,
    instructionBoxRef,
    handleSubmit,
    leftoverText,
    addLeftoverText,
    discardLeftoverText,
    closeLeftoverText,
    focusLeftoverBox,
    nextStep,
    unpricedWarning,
    publishWithoutPrices,
    closeUnpricedWarning,
  } = useRecipeForm(initialRecipe, startOver)

  // After "Add and publish" the button is busy when the price warning opens, so
  // the modal has nothing to hand focus back to when it closes.
  const submitRef = useRef<HTMLButtonElement>(null)
  const refocusSubmit = () =>
    submitRef.current?.focus({ preventScroll: true })
  // Going busy also drops the button's focus. A save that failed gives it back.
  const questionOpen = leftoverText !== null || unpricedWarning !== null
  const wasLoading = useRef(false)
  useEffect(() => {
    const finished = wasLoading.current && !addRecipeLoading
    wasLoading.current = addRecipeLoading
    if (finished && !questionOpen && document.activeElement === document.body) {
      refocusSubmit()
    }
  }, [addRecipeLoading, questionOpen])

  // A new recipe starts in the title field. An edit or a resumed draft doesn't.
  const titleRef = useRef<HTMLInputElement>(null)
  const [searchParams] = useSearchParams()
  useEffect(() => {
    if (isEditMode || searchParams.get('draftId')) return
    titleRef.current?.focus({ preventScroll: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <>
      <Helmet>
        <title>{isEditMode ? 'Edit Recipe · Prepify' : 'Create a Recipe · Prepify'}</title>
        <link
          rel='canonical'
          href={
            isEditMode && initialRecipe
              ? `https://prepifymeals.com/recipes/${initialRecipe._id}`
              : 'https://prepifymeals.com/add-recipe'
          }
        />
        <meta
          name='description'
          content='Create your own healthy recipe on Prepify'
        />
        {/* The create/edit form is an authted app page, never something to
            index — matches the noindex on Account/Settings/CreateUsername. */}
        <meta name='robots' content='noindex' />
      </Helmet>
      <div className='add-recipe-page page'>
        <LoadingBar
          color={styles.primary}
          progress={loadingProgress}
          onLoaderFinished={() => setLoadingProgress(0)}
        />
        <div className='add-recipe-heading'>
          <h1>{isEditMode ? 'Edit Recipe' : 'Create New Recipe'}</h1>
          {!isEditMode && <DraftSaveStatus status={draftStatus} />}
        </div>
        {!isEditMode && !draftId && <DraftResumeBanner />}
        {draftLoadError && (
          <EmptyState
            icon={<AlertCircleIcon />}
            title='Couldn’t load your draft'
            description='Nothing in it has changed. Please try again.'
            action={{
              label: draftLoadError.retrying ? 'Trying again' : 'Try again',
              onClick: retryDraftLoad,
            }}
          />
        )}
        {/* Hidden, not removed, when a draft won't load: anything half-typed
            while it was loading stays. */}
        <div
          className='container'
          // Locked while it publishes, or while it waits for a price to publish:
          // an edit made now would be left out, or saved half done.
          inert={addRecipeLoading}
          style={draftLoadError ? { display: 'none' } : undefined}
        >
          <div className='container-inner' ref={addRecipeFormRef}>
            <FormField
              className='title'
              label='Title'
              required
              error={errors.title}
              errorId='error-title'
            >
              <FormInput
                size='compact'
                placeholder='Add a title to your recipe.'
                val={title}
                setVal={setTitle}
                inputRef={titleRef}
                characterLimit={TITLE_MAX_LENGTH}
                invalid={!!errors.title}
                describedBy={errors.title ? 'error-title' : undefined}
              />
            </FormField>
            <FormField
              className='image-picker'
              label='Select Image'
              required
              error={errors.image}
              errorId='error-image'
            >
              {resumedFromDraft && !recipeImage && (
                <p className='draft-image-hint' id='draft-image-hint'>
                  <InfoIcon className='icon' />
                  Drafts don't save your image — add it again before publishing.
                </p>
              )}
              <ImagePicker
                image={recipeImage}
                setImage={setRecipeImage}
                initialPreviewUrl={existingImageUrl}
                onRemove={() => setExistingImageUrl(undefined)}
                describedBy={
                  [
                    errors.image ? 'error-image' : null,
                    resumedFromDraft && !recipeImage ? 'draft-image-hint' : null,
                  ]
                    .filter(Boolean)
                    .join(' ') || undefined
                }
              />
            </FormField>
            <FormField
              className='description'
              label='Description'
              required
              error={errors.description}
              errorId='error-description'
            >
              <RecipeFormTextArea
                placeholder='Add a description to your recipe'
                val={description}
                setVal={setDescription}
                characterLimit={DESCRIPTION_MAX_LENGTH}
                invalid={!!errors.description}
                describedBy={errors.description ? 'error-description' : undefined}
              />
            </FormField>
            <FormField
              className='servings'
              label='Servings'
              required
              error={errors.servings}
              errorId='error-servings'
            >
              <ServingsInput
                servings={servings}
                setServings={setServings}
                invalid={!!errors.servings}
                describedBy={errors.servings ? 'error-servings' : undefined}
              />
            </FormField>
            <FormField
              className='prep-time'
              label='Prep Time'
              required
              error={errors.prepTime}
              errorId='error-prepTime'
            >
              <TimeInput
                label={'How long will your recipe take to prepare?'}
                val={prepTime}
                setVal={setPrepTime}
                invalid={!!errors.prepTime}
                describedBy={errors.prepTime ? 'error-prepTime' : undefined}
              />
            </FormField>
            <FormField className='cook-time' label='Cook Time'>
              <TimeInput
                label={'How long will your recipe take to cook?'}
                val={cookTime}
                setVal={setCookTime}
              />
            </FormField>
            <FormField
              className='ingredients'
              label='Ingredients'
              required
              error={errors.ingredients}
              errorId='error-ingredients'
            >
              <IngredientsContainer
                ingredients={ingredients}
                setIngredients={setIngredients}
                statusById={ingredientStatusById}
                setItemStatus={setIngredientStatus}
                addBoxRef={ingredientBoxRef}
              />
            </FormField>
            <FormField
              className='instructions'
              label='Instructions'
              required
              error={errors.instructions}
              errorId='error-instructions'
            >
              <InstructionsContainer
                instructions={instructions}
                setInstructions={setInstructions}
                addBoxRef={instructionBoxRef}
              />
            </FormField>
            <FormField className='cuisine' label='Cuisine'>
              <CuisineSelector cuisine={cuisine} setCuisine={setCuisine} />
            </FormField>
            <FormField
              className='course'
              label='Course'
              required
              error={errors.mealType}
              errorId='error-mealType'
            >
              <MealTypeSelector
                mealTypes={mealTypes}
                setMealTypes={setMealTypes}
                invalid={!!errors.mealType}
                errorMessageId='error-mealType'
              />
            </FormField>
            <FormField className='diet' label='Diet'>
              <DietSelector
                nutritionLabels={nutritionLabels}
                setNutritionLabels={setNutritionLabels}
              />
            </FormField>
          </div>
        </div>
        {!draftLoadError && (
          <AddRecipeSummaryBar
            servings={servings}
            prepTime={prepTime}
            cookTime={cookTime}
            ingredients={ingredients}
            isValid={isFormValid}
            loading={addRecipeLoading}
            submitRef={submitRef}
            onSubmit={handleSubmit}
            submitLabel={isEditMode ? 'Save Changes' : 'Create Recipe'}
            onCancel={
              isEditMode && initialRecipe
                ? () => navigate(`/recipes/${initialRecipe._id}`)
                : undefined
            }
          />
        )}
        <LeftoverTextModal
          leftover={leftoverText}
          nextStep={nextStep}
          isEditMode={isEditMode}
          onClose={closeLeftoverText}
          onAfterClose={focusLeftoverBox}
          onAdd={addLeftoverText}
          onDiscard={discardLeftoverText}
        />
        <UnpricedIngredientsModal
          lines={unpricedWarning}
          isEditMode={isEditMode}
          onAddPrices={closeUnpricedWarning}
          onPublishAnyway={publishWithoutPrices}
          onAfterClose={refocusSubmit}
        />
      </div>
    </>
  )
}

const AddRecipe: FC<AddRecipeProps> = ({ initialRecipe }) => {
  const [formKey, setFormKey] = useState(0)
  const startOver = useCallback(() => setFormKey(n => n + 1), [])
  return (
    <RecipeForm
      key={formKey}
      initialRecipe={initialRecipe}
      startOver={startOver}
    />
  )
}

export default AddRecipe
