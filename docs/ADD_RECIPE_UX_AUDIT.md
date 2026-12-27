# Add Recipe — Functional & Visual (UX) Audit

Generated: 2026-05-27
Auditor: Claude Code
Scope: The Add Recipe flow end-to-end — page, field components, ingredient/instruction
sub-flows, error/feedback paths, and styling.
Companion doc: `ADD_RECIPE_AUDIT.md` (code/correctness audit). This one covers the
**experience**: how the flow behaves visually and functionally, and the reusable
principles to carry into other flows.

---

## Summary

The flow is functionally solid after the recent hardening (server-generated `_id` +
navigation, double-submit guard, soft-fail enrichment, instruction re-indexing). The
remaining gaps are about **feedback consistency and visual/semantic polish**, not
correctness. Three things stand out:

1. The app already standardizes on `react-hot-toast` (wired globally in `src/App.tsx:42`,
   used by Signup / ForgotPassword / CreateUsername), but this flow uses ad-hoc inline
   messages — one of which (`.submit-error`) has **no CSS rule at all** and renders as
   unstyled text.
2. There is **no success confirmation** — a successful create navigates away silently.
3. The soft-fail enrichment notice is rendered with the **red `.error` alert style** for
   what is semantically a non-blocking warning.

| Severity | Count |
|---|---|
| High | 3 |
| Medium | 4 |
| Low | 4 |

---

## Resolution status

_Updated 2026-05-27. All findings below were worked through in branch
`audit/add-recipe-flow`; each is annotated inline in Section 3 with its commit._

| Finding | Status |
|---|---|
| HIGH — inconsistent/unstyled feedback channel | ✅ Resolved (`519c9df`) |
| HIGH — no success confirmation | ✅ Resolved (`519c9df`) |
| HIGH — warning styled as error | ✅ Resolved (`1967e43`); enrichment failures have since moved to red error toasts, see the note in Section 3 |
| MEDIUM — stale field errors after failed submit | ✅ Resolved (`bd15098`) |
| MEDIUM — no length/count caps | ✅ Resolved (`90f0938`) |
| MEDIUM — accessibility gaps | ✅ Resolved (core `2bd186b`, follow-ups [#269](https://github.com/jclind/prepify/pull/269)) |
| MEDIUM — no image validation | ✅ Resolved (`90f0938`) |
| LOW — wrong placeholder copy | ✅ Resolved (`f027eed`) |
| LOW — dead `errors.cookTime` UI | ✅ Resolved (`f027eed`) |
| LOW — redundant cuisine placeholder | ✅ Resolved (`f027eed`) |
| LOW — no empty-input feedback on Add Ingredient | ✅ Resolved (`f027eed`) |

**Accessibility follow-ups (closed by #269, see the 2026-12-15 note below):** `aria-describedby` wiring on the heterogeneous
inputs (TimeInput's two fields, the react-select cuisine/meal-type pickers, ImagePicker,
and the ingredient/instruction list containers), plus associating each visible `<h2>`
field label via `aria-labelledby`. The announced-error (`role='alert'`) and the
shared-primitive wiring (RecipeFormInput / RecipeFormTextArea / ServingsInput) are done.

> **[Reconciled 2026-09-23]:** Stale: these follow-ups are described as open. Truth: substantially landed through a shared FormField wrapper that wires aria-labelledby onto section headers and aria-describedby to error alerts (src/pages/AddRecipe/FormField.tsx:44-45), used by TimeInput and the AddRecipe sections; ImagePicker carries aria-describedby (ImagePicker.tsx:122). Any residual gaps are limited to the react-select pickers and the list containers, which I could not confirm either way. Checked: tree, 2026-09-23.

> **[Reconciled 2026-12-15]:** Stale: the open question in the note above. Truth: closed by [#269](https://github.com/jclind/prepify/pull/269) (BACKLOG.md marks both follow-ups `[x]`). Every form row is a `FormField` with `role='group'`, `aria-labelledby` to its `SectionHeader`, and `aria-describedby` to the error alert when the row is in error, which covers the ingredient and instruction list containers (src/pages/AddRecipe/FormField.tsx:41-46). TimeInput takes `invalid`/`describedBy`. The Course picker passes a gated `aria-invalid` plus `aria-errormessage` pair, because react-select has no `aria-describedby` prop (MealTypeSelector.tsx:63-64). Cuisine and Diet have no validation message, so the group label covers them. `RecipeFormInput` no longer exists (#204); the text fields use the shared `FormInput` (src/Components/Form/FormInput.tsx:108-109). Checked: tree at 1.2.17.

---

## 1. Flow walkthrough (current behavior)

**Layout & entry.** Single centered card (`max-width: 800px`, inner column `500px`), one
stacked section per field with a bold `h2` label. Uniform `.input-field` padding gives a
predictable rhythm. SEO `<Helmet>` tags present.

**Live validation.** `validate()` runs on every keystroke via `useEffect`
(`AddRecipe.tsx:93`) but only toggles `isFormValid`, which drives the submit button's
`valid`/`invalid` color. Per-field error messages are not shown until the user clicks
submit (`validate(true)`).

**Submit.** Guarded against double-fire (`if (addRecipeLoading) return` + `disabled`).
Shows a top `LoadingBar` and swaps the button label for a spinner. Three outcomes:
- success → `navigate('/recipes/:id')`
- `AUTH_ERROR` sentinel → inline "session expired" message
- `null` → inline generic "Failed to create recipe" message

> **[Reconciled 2026-09-23]:** Stale: the outcome list and the "inline message" wording are out of date. Truth: feedback is now toast-based (success "Recipe published.", a session-expired toast, error toasts with the server's reason), and there is a fourth outcome: the server can hold a new recipe for automated review, and the UI shows a longer-lived pending-review notice instead of the plain success toast. Checked: src/pages/AddRecipe/useRecipeForm.ts:52-57, :580-621.

If invalid on submit, the form scrolls back to top and renders field errors (red box +
warning icon).

**Ingredients.** Type a string → parse + enrich. Soft-fail: the ingredient is always
added; on enrichment failure a warning appears and the item falls back to a basket icon.
Localized spinner in the input. Items are click-to-edit, removable, and reorderable (DnD
behind a Reorder/Done toggle). Group labels supported.

> **[Reconciled 2026-09-23]:** Stale: this walkthrough predates the price UI. Truth: rows now carry price-confidence badges so parser guesses are not rendered as facts, and a real $0 price renders as "free" (parser pinned 2.2.0). Checked: src/pages/AddRecipe/Ingredients/IngredientItem.tsx:38-103 and :347-381; PRs #327, #328, #332 (gh, all merged).

> **[Reconciled 2026-12-15]:** Stale: the parser version and the failure notice. Truth: the parser is now 2.5.0 (package.json:12). A row the parser couldn't price has an "add price" button for an author-typed price (`priceBasis: 'author'`, up to $500), and publishing with unpriced rows first opens `UnpricedIngredientsModal` (#338). On enrichment failure there is no amber warning: a lookup miss or a server error shows only the row's error state and Retry, while a client timeout (12s) or a 429 (per-minute or daily) also shows a red `toast.error` (IngredientsContainer.tsx:73-100, IngredientItem.tsx:301-322). Checked: tree at 1.2.17. *(2026-12-26, [#514](https://github.com/jclind/prepify/pull/514): a failed or empty lookup also shows "add price" beside Retry.)* *(2026-12-26: every price on a row opens the price field, not only a missing one. A typed price keeps the lookup estimate, scales when an edit changes only the amount, and clears back to the estimate.)*

**Instructions.** Same container pattern; numbered steps re-index correctly on removal.
Labels + reorder supported.

**Image.** File picker with client-side square-crop preview drawn on a canvas. Overlaid
remove button.

---

## 2. What's done well — principles to carry forward

Codify and reuse these in the other flows:

1. **Soft-fail on non-critical enrichment.** A failed nutrition/image lookup never blocks
   the core action; the user keeps moving and gets a non-fatal heads-up.
   *Principle: degrade secondary data, never gate the primary task on it.*
2. **Double-submit protection at two layers** — a state guard (`if (loading) return`) and a
   `disabled` attribute.
   *Principle: guard in-flight async actions in both the handler and the control.*
3. **Distinct error classes, not one generic failure** — session expiry is messaged
   differently from a generic server failure.
   *Principle: discriminate recoverable vs. terminal errors and tell the user which lever
   to pull.*
4. **Optimistic, reversible item management** — add/edit/remove/reorder happen inline with
   immediate feedback and per-item undo.
   *Principle: inline CRUD with per-item affordances beats modal round-trips.*
5. **Consistent input primitive** — `RecipeFormInput` is reused everywhere with
   `onEnter`/`onBlur`/`characterLimit` hooks.
   _(2026-12-15: `RecipeFormInput` was deleted in #204; the shared primitive is now
   `src/Components/Form/FormInput.tsx`, with the same hooks.)_
   *Principle: one configurable field component, not bespoke inputs per section.*
6. **Loading granularity** — a top progress bar for the multi-step submit plus localized
   spinners for per-item async.
   *Principle: match the loading indicator's scope to the operation's scope.*
7. **Guard before mutating loading state** (the `IngredientsInput` fix).
   *Principle: validate preconditions before flipping UI state you'd have to unwind.*

---

## 3. Improvements — prioritized

Each is framed as a reusable principle plus the specific instance here.

### High

#### [HIGH] Inconsistent + partly unstyled feedback channel
- **Where:** `AddRecipe.tsx:255` (`<p className='submit-error'>`), `IngredientsInput.tsx:72`.
  `.submit-error` has no CSS rule anywhere → renders as unstyled default text. The app
  standard is `react-hot-toast` (`src/App.tsx:42`).
- **Principle:** Pick one feedback system per app and use it everywhere.
- **Fix direction:** Route submit success/failure and session-expiry through toast, or at
  minimum give `.submit-error` a real style consistent with `.error`.
- **✅ Resolved (`519c9df`):** Submit success, session-expiry, and generic failure now route
  through `react-hot-toast`. The `.submit-error` element and `addRecipeError` state were
  removed. Field-level validation errors stay inline by design.

#### [HIGH] No success confirmation
- **Where:** `AddRecipe.tsx:131-132` — success navigates away silently.
- **Principle:** Confirm completion of a creative/destructive action, even when navigating.
- **Fix direction:** Fire a success toast ("Recipe published!") that survives the route
  change to `/recipes/:id`.
- **✅ Resolved (`519c9df`):** `toast.success('Recipe published!')` fires before navigating;
  the toast persists across the route change (Toaster is at app root).
  _(2026-12-15: the copy is now `'Recipe published.'`, and an edit says `'Recipe updated.'`;
  src/pages/AddRecipe/useRecipeForm.ts:603, :626.)_

#### [HIGH] Warning styled as an error
- **Where:** `IngredientsInput.tsx:73` uses the red `.error` alert for the enrichment notice.
- **Principle:** Visual severity must match semantic severity (error = red/blocking,
  warning = amber/non-blocking, info = neutral).
- **Fix direction:** Add a `.warning` style and use it for soft-fail notices.
- **✅ Resolved (`1967e43`):** Added the amber `$alert-warning-amber` token family and a
  `.warning` alert rule; the enrichment notice now uses `.warning`.
- **Since then (2026-12-15):** the inline enrichment notice is gone, and `.warning` is now used
  only for the empty-input hint (IngredientsInput.tsx:49). An ordinary lookup miss shows the
  row's error state and Retry, with no toast, and so does a server error. A client timeout
  (12s) or a 429 shows a red `toast.error` (IngredientsContainer.tsx:73-100,
  IngredientItem.tsx:301-322), so a non-blocking failure is styled as an error again.
  Whether those toasts should use a warning or neutral style is an open design question,
  not a recorded decision.

### Medium

#### [MEDIUM] Stale field errors after a failed submit
- **Where:** `AddRecipe.tsx:93-106` — errors are only recomputed on submit (`validate(true)`),
  not as the user fixes fields, so a corrected field keeps its red error until the next
  submit click.
- **Principle:** Once errors are shown, validate reactively so they clear as the user fixes
  them.
- **✅ Resolved (`bd15098`):** A `hasAttemptedSubmit` flag gates error display — none shown
  before the first submit; afterward the live validation effect keeps them in sync so a
  fixed field clears immediately.

#### [MEDIUM] No length/count caps beyond title
- **Where:** description, ingredient count, instruction count, and step length are unbounded
  (front and back).
- **Principle:** Every free-text / list input needs a sane max, enforced client- and
  server-side.
- **✅ Resolved (`90f0938`):** Shared limits in `src/util/recipeLimits.ts` + mirrored
  `server/util/recipeLimits.js` (title 50, description 2000, instruction 1000, max 50
  ingredients/instructions). Client caps inputs + validates counts; `POST /addRecipe` 400s
  on out-of-bounds payloads.

#### [MEDIUM] Accessibility gaps
- **Where:** field errors aren't linked to inputs (`aria-describedby`); the submit error
  isn't an `aria-live` region; the disabled submit button has no disabled visual state
  (only `cursor`).
- **Principle:** Errors should be programmatically associated and announced; disabled
  controls must look disabled.
- **◑ Core resolved (`2bd186b`):** Errors render as `role='alert'` with stable ids;
  `RecipeFormInput` / `RecipeFormTextArea` / `ServingsInput` wire `aria-invalid` +
  `aria-describedby` (used by title/description/servings); submit button gets `aria-busy`
  and a real `:disabled` visual state. **Follow-ups open:** `aria-describedby` on the
  heterogeneous inputs (TimeInput, react-select pickers, ImagePicker, list containers) and
  `aria-labelledby` to tie the `<h2>` field labels to their inputs.
- **✅ Follow-ups resolved ([#269](https://github.com/jclind/prepify/pull/269)):** see the
  2026-12-15 note under Resolution status. `RecipeFormInput` was later replaced by `FormInput`.

#### [MEDIUM] No image validation
- **Where:** `ImagePicker.tsx` — `accept="image/*"` only; no size/type/dimension guard
  before upload.
- **Principle:** Validate file inputs (size, type) before kicking off an upload.
- **✅ Resolved (`90f0938`):** `ImagePicker` rejects non-image types and >5MB files with a
  toast before any work (2026-12-15: it now accepts only JPEG, PNG and WebP,
  `ImagePicker.tsx:8`, with the toast "Please choose a JPEG, PNG, or WebP image."), and
  resets the input on rejection/removal so a corrected file can be re-picked (mirrors the existing `Profile.tsx` pattern).

### Low

_All four resolved in `f027eed`._

#### [LOW] Wrong placeholder copy
- **Where:** `MealTypeSelector.tsx:76` placeholder reads "Select a cuisine…" (copy-paste
  bug, user-visible).
- **✅ Resolved:** Now reads "Select meal type(s)…".

#### [LOW] Dead `errors.cookTime` UI
- **Where:** `AddRecipe.tsx:211` — `cookTime` is never validated; the branch is unreachable.
- **✅ Resolved:** Unreachable `errors.cookTime` render removed (cook time stays optional).

#### [LOW] Redundant cuisine placeholder
- **Where:** `CuisineSelector.tsx` has both a dummy `'-'` option and a `placeholder`.
- **✅ Resolved:** Dummy `'-'` option dropped; the placeholder covers the empty state.

#### [LOW] No empty-input feedback on Add Ingredient
- **Where:** `IngredientsInput.tsx:29` — clicking Add with a blank field silently no-ops; a
  disabled-add or subtle shake would close the loop.
- **✅ Resolved:** Empty/whitespace-only input shows a hint instead of a silent no-op, and
  the value is trimmed before parsing.

---

## Reusable flow-design checklist (distilled)

Apply to every new flow/example:

- [ ] **One feedback system** (toast) for success, recoverable error, terminal error.
- [ ] **Confirm success explicitly**, including across navigation.
- [ ] **Severity matches style** — error/warning/info are visually distinct.
- [ ] **Reactive validation** — errors clear as fields are fixed, not just on submit.
- [ ] **Double-submit guard** in both handler and control; disabled controls look disabled.
- [ ] **Soft-fail secondary data**; never block the primary action on enrichment.
- [ ] **Localized vs. global loading** matches operation scope.
- [ ] **Inputs are bounded** (length/count) on client and server.
- [ ] **Accessible errors** — `aria-describedby` + `aria-live`.
- [ ] **Validate file inputs** before upload.
- [ ] **Reuse the shared input primitive**; no bespoke fields.
