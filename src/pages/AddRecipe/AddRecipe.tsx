import { AlertCircleIcon, ChevronDownIcon, InfoIcon } from 'src/Components/icons'
import React, { FC, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { RecipeType } from 'types'
import LoadingBar from 'react-top-loading-bar'
import { Helmet } from 'react-helmet-async'
import { TITLE_MAX_LENGTH, DESCRIPTION_MAX_LENGTH } from 'src/util/recipeLimits'
import cuisinesList from 'src/recipeData/cuisinesList'
import { dietLabelsOptions, formatDietLabel } from 'src/recipeData/dietLabels'
import mealTypesList from 'src/recipeData/mealTypesList'
import { calculateServingPrice } from 'src/util/calculateServingPrice'
import { ingredientPriceCents } from 'src/util/ingredientPrice'
import { servingsCount } from 'src/util/servingsCount'
import { isUnpricedIngredient } from 'src/util/unpricedIngredients'
import { useMediaQuery } from 'src/hooks/useMediaQuery'
import styles from 'src/_exports.module.scss'
import EmptyState from 'src/Components/EmptyState/EmptyState'
import IngredientsContainer from 'src/pages/AddRecipe/Ingredients/IngredientsContainer/IngredientsContainer'
import InstructionsContainer from 'src/pages/AddRecipe/Instructions/InstructionsContainer'
import { goTo } from 'src/pages/AddRecipe/goTo'
import PhotoInput from 'src/pages/AddRecipe/PhotoInput/PhotoInput'
import Chips from 'src/pages/AddRecipe/fields/Chips'
import Field, { errorId, Problem } from 'src/pages/AddRecipe/fields/Field'
import ServingsField from 'src/pages/AddRecipe/fields/ServingsField'
import TimeField from 'src/pages/AddRecipe/fields/TimeField'
import GrowingTextarea from 'src/pages/AddRecipe/lists/GrowingTextarea'
import { Cost, Nutrition, Publish, StillNeeded } from 'src/pages/AddRecipe/RecipeSummary'
import DraftSaveStatus from 'src/pages/AddRecipe/DraftSaveStatus'
import DraftsMenu from 'src/pages/AddRecipe/DraftsMenu'
import UnpricedIngredientsModal from 'src/pages/AddRecipe/UnpricedIngredientsModal'
import { useLiveNutrition } from 'src/pages/AddRecipe/useLiveNutrition'
import { useRecipeForm } from 'src/pages/AddRecipe/useRecipeForm'
import './AddRecipe.scss'

const MEAL_TYPES = mealTypesList.map(name => ({ value: name, label: name }))
// The name's counter shows once it's close to the limit.
const COUNT_FROM = 40
// Below this the side panel doesn't fit, and its parts move into the page. The
// same width as $bp-3xl.
const ONE_COLUMN = '(max-width: 900px)'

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
  const form = useRecipeForm(initialRecipe, startOver)
  const { isEditMode, errors, ingredients, servings, cuisine, nutritionLabels } = form
  const isOneColumn = useMediaQuery(ONE_COLUMN)

  // After a warning closes, or a save fails, focus goes back to Publish.
  const publishRef = useRef<HTMLButtonElement>(null)
  const refocusPublish = () => publishRef.current?.focus({ preventScroll: true })
  const wasLoading = useRef(false)
  const isAsking = form.unpricedWarning !== null
  useEffect(() => {
    const finished = wasLoading.current && !form.addRecipeLoading
    wasLoading.current = form.addRecipeLoading
    if (finished && !isAsking && document.activeElement === document.body) refocusPublish()
  }, [form.addRecipeLoading, isAsking])

  // A new recipe starts in the name field. An edit or a resumed draft doesn't,
  // and a phone would open its keyboard over the page.
  const nameRef = useRef<HTMLTextAreaElement>(null)
  const [searchParams] = useSearchParams()
  useEffect(() => {
    if (isEditMode || isOneColumn || searchParams.get('draftId')) return
    nameRef.current?.focus({ preventScroll: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const count = servingsCount(servings)
  const nutrition = useLiveNutrition(ingredients, count ?? 0)
  const cost = useMemo(() => {
    const isPriced = ingredients.some(row => ingredientPriceCents(row) !== null)
    return {
      cents: count && isPriced ? calculateServingPrice(ingredients, count) : null,
      missingPrices: ingredients.filter(
        row => isUnpricedIngredient(row) && form.ingredientStatusById[row.id] !== 'loading'
      ).length,
      needsServings: !count && ingredients.length > 0,
    }
  }, [ingredients, count, form.ingredientStatusById])

  const cancel = initialRecipe
    ? () => navigate(`/recipes/${initialRecipe._id}`)
    : undefined

  const summary = (
    <>
      <Cost
        {...cost}
        onFix={() => {
          if (!cost.needsServings) return form.ingredientListRef.current?.priceNext()
          goTo(document.getElementById('recipe-servings'))
        }}
      />
      {!isOneColumn && <Nutrition {...nutrition} />}
      <StillNeeded errors={errors} />
      <Publish
        label={isEditMode ? 'Save changes' : 'Publish'}
        loading={form.addRecipeLoading}
        buttonRef={publishRef}
        onPublish={form.handleSubmit}
        onCancel={isOneColumn ? undefined : cancel}
      />
    </>
  )

  const needsPhotoAgain = form.resumedFromDraft && !form.recipeImage
  const photo = (
    <div className='cr-photo-field'>
      <PhotoInput
        photo={form.recipeImage}
        setPhoto={form.setRecipeImage}
        crop={form.photoCrop}
        setCrop={form.setPhotoCrop}
        currentUrl={form.existingImageUrl}
        invalid={!!errors.image}
        describedBy={
          [errors.image && errorId('recipe-photo'), needsPhotoAgain && 'draft-photo-hint']
            .filter(Boolean)
            .join(' ') || undefined
        }
      />
      <Problem id='recipe-photo' error={errors.image} />
      {needsPhotoAgain && (
        <p className='cr-photo-hint' id='draft-photo-hint'>
          <InfoIcon /> Drafts don't keep the photo. Add it again before you publish.
        </p>
      )}
    </div>
  )

  const isKnownCuisine = !cuisine || cuisinesList.includes(cuisine)
  const details = [cuisine, ...nutritionLabels.map(formatDietLabel)].filter(Boolean).join(', ')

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
          progress={form.loadingProgress}
          onLoaderFinished={() => form.setLoadingProgress(0)}
        />
        <div className='cr-heading'>
          <h1>{isEditMode ? 'Edit recipe' : 'Create recipe'}</h1>
          {!isEditMode && (
            <>
              <DraftSaveStatus status={form.draftStatus} />
              <DraftsMenu
                currentId={form.draftId}
                currentTitle={form.isDraftLoaded ? form.title : undefined}
                // Text typed while a draft loads isn't saved until it has.
                disabled={form.addRecipeLoading || (!form.isDraftLoaded && !form.draftLoadError)}
                onGo={form.saveAndGoTo}
              />
            </>
          )}
          {/* The bottom bar has no room for it. */}
          {isOneColumn && cancel && (
            <button
              type='button'
              className='btn btn--ghost'
              disabled={form.addRecipeLoading}
              onClick={cancel}
            >
              Cancel
            </button>
          )}
        </div>
        {form.draftLoadError && (
          <EmptyState
            icon={<AlertCircleIcon />}
            title='Couldn’t load your draft'
            description='Nothing in it has changed. Please try again.'
            action={{
              label: form.draftLoadError.retrying ? 'Trying again' : 'Try again',
              onClick: form.retryDraftLoad,
            }}
          />
        )}
        {/* Hidden, not removed, when a draft won't load: anything half-typed
            while it was loading stays. */}
        <div
          className='cr-columns'
          ref={form.addRecipeFormRef}
          style={form.draftLoadError ? { display: 'none' } : undefined}
        >
          <div
            className='cr-main'
            // Locked while it publishes, or while it waits for a price to publish:
            // an edit made now would be left out, or saved half done.
            inert={form.addRecipeLoading}
          >
            <section className='cr-card' aria-label='About the recipe'>
              <Field
                label='Recipe name'
                htmlFor='recipe-name'
                error={errors.title}
                note={
                  form.title.length >= COUNT_FROM
                    ? `${form.title.length}/${TITLE_MAX_LENGTH}`
                    : undefined
                }
              >
                <GrowingTextarea
                  id='recipe-name'
                  className='cr-box cr-name'
                  boxRef={nameRef}
                  value={form.title}
                  // One line, however it's pasted. And the limit can cut an emoji
                  // in half, which leaves a broken character at the end.
                  onValue={value =>
                    form.setTitle(
                      value.replace(/\s*[\r\n]+\s*/g, ' ').replace(/[\uD800-\uDBFF]$/, '')
                    )
                  }
                  onEnter={() => document.getElementById('recipe-description')?.focus()}
                  maxLength={TITLE_MAX_LENGTH}
                  autoComplete='off'
                  required
                  aria-invalid={!!errors.title || undefined}
                  aria-describedby={errors.title ? errorId('recipe-name') : undefined}
                />
              </Field>
              <Field
                label='Description'
                htmlFor='recipe-description'
                optional
                error={errors.description}
              >
                <GrowingTextarea
                  id='recipe-description'
                  className='cr-box'
                  value={form.description}
                  onValue={form.setDescription}
                  maxLength={DESCRIPTION_MAX_LENGTH}
                  aria-invalid={!!errors.description || undefined}
                  aria-describedby={errors.description ? errorId('recipe-description') : undefined}
                />
              </Field>
              <div className='cr-numbers'>
                <ServingsField
                  servings={servings}
                  setServings={form.setServings}
                  error={errors.servings}
                />
                <TimeField
                  label='Prep'
                  value={form.prepTime}
                  setValue={form.setPrepTime}
                  setUnreadable={form.setUnreadablePrep}
                  error={errors.prepTime}
                />
                <TimeField
                  label='Cook'
                  optional
                  value={form.cookTime}
                  setValue={form.setCookTime}
                  setUnreadable={form.setUnreadableCook}
                  error={errors.cookTime}
                />
              </div>
              {isOneColumn && photo}
            </section>

            <section
              className={`cr-card ${errors.ingredients ? 'invalid' : ''}`}
              aria-labelledby='section-ingredients'
            >
              <IngredientsContainer
                ingredients={ingredients}
                setIngredients={form.setIngredients}
                statusById={form.ingredientStatusById}
                setItemStatus={form.setIngredientStatus}
                text={form.ingredientText}
                setText={form.setIngredientText}
                resumed={form.resumedFromDraft}
                invalid={!!errors.ingredients}
                describedBy={errors.ingredients ? errorId('ingredients') : undefined}
                handleRef={form.ingredientListRef}
              />
              <Problem id='ingredients' error={errors.ingredients} />
              {isOneColumn && nutrition.facts && (
                <div className='cr-nutrition-inline'>
                  <h3>Nutrition per serving</h3>
                  <Nutrition {...nutrition} />
                </div>
              )}
            </section>

            <section
              className={`cr-card ${errors.instructions ? 'invalid' : ''}`}
              aria-labelledby='section-instructions'
            >
              <InstructionsContainer
                instructions={form.instructions}
                setInstructions={form.setInstructions}
                text={form.stepText}
                setText={form.setStepText}
                invalid={!!errors.instructions}
                describedBy={errors.instructions ? errorId('instructions') : undefined}
                handleRef={form.stepListRef}
              />
              <Problem id='instructions' error={errors.instructions} />
            </section>

            <section
              className={`cr-card ${errors.mealType ? 'invalid' : ''}`}
              aria-labelledby='section-meal-type'
            >
              <div className='cr-section-head'>
                <h2 id='section-meal-type'>
                  Meal type{errors.mealType && <AlertCircleIcon aria-hidden='true' />}
                </h2>
              </div>
              <div id='meal-types'>
                <Chips
                  labelledBy='section-meal-type'
                  options={MEAL_TYPES}
                  chosen={form.mealTypes}
                  setChosen={form.setMealTypes}
                  invalid={!!errors.mealType}
                  describedBy={errors.mealType ? errorId('meal-type') : undefined}
                />
              </div>
              <Problem id='meal-type' error={errors.mealType} />
              <details className='cr-fold'>
                <summary>
                  <span>
                    Cuisine and diet <span className='optional'>(optional)</span>
                    {details && <span className='chosen'>{details}</span>}
                  </span>
                  <ChevronDownIcon aria-hidden='true' />
                </summary>
                <Field label='Cuisine' htmlFor='recipe-cuisine'>
                  <select
                    id='recipe-cuisine'
                    className='cr-box'
                    value={cuisine}
                    onChange={e => form.setCuisine(e.target.value)}
                  >
                    <option value=''>None</option>
                    {/* One saved before the list changed still shows. */}
                    {!isKnownCuisine && <option value={cuisine}>{cuisine}</option>}
                    {cuisinesList.map(name => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className='cr-field'>
                  <div className='cr-label' id='recipe-diet'>
                    Diet
                  </div>
                  <Chips
                    labelledBy='recipe-diet'
                    options={dietLabelsOptions}
                    chosen={nutritionLabels}
                    setChosen={form.setNutritionLabels}
                  />
                </div>
              </details>
            </section>
          </div>

          {!isOneColumn && (
            <aside className='cr-side' aria-label='Cost, nutrition and publishing'>
              <div className='cr-card'>{summary}</div>
              <div className='cr-card' inert={form.addRecipeLoading}>
                {photo}
              </div>
            </aside>
          )}
        </div>
        {isOneColumn && !form.draftLoadError && <div className='cr-bar'>{summary}</div>}
        <UnpricedIngredientsModal
          lines={form.unpricedWarning}
          isEditMode={isEditMode}
          onAddPrices={form.addPrices}
          onPublishAnyway={form.publishWithoutPrices}
          onAfterClose={() => {
            if (!form.afterUnpricedClose()) refocusPublish()
          }}
        />
      </div>
    </>
  )
}

const AddRecipe: FC<AddRecipeProps> = ({ initialRecipe }) => {
  const [formKey, setFormKey] = useState(0)
  const startOver = useCallback(() => {
    setFormKey(n => n + 1)
    // ScrollToTop only sees a new path, and this is the same one.
    document.body.scrollTop = 0
  }, [])
  return (
    <RecipeForm
      key={formKey}
      initialRecipe={initialRecipe}
      startOver={startOver}
    />
  )
}

export default AddRecipe
