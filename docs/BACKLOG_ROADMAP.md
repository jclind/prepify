# Backlog — Delivery roadmap & "what can run in parallel?"

A parallelism-aware plan for burning down the open items in [`BACKLOG.md`](./BACKLOG.md), grouped into
**waves** by collision surface so independent work can run in separate worktrees without stepping on each
other, and genuinely-shared files serialize instead of merge-conflicting.

Modelled on [`sweeps/ROADMAP.md`](./sweeps/ROADMAP.md) (the same Board / Waves / Status-log pattern, applied
to the *sweep program*); this file applies it to the **general backlog**. Companion to
[`BACKLOG.md`](./BACKLOG.md) (the item write-ups) and [`RELEASE_PLAN.md`](./RELEASE_PLAN.md) (the launch gate).

> **[Reconciled 2026-08-27]:** Read this file as history, not a live plan. The status log ends 2026-07-11;
> the 1.0 cutover ran 2026-07-11/12, its abandoned post-deploy tail was closed 2026-08-21 after both Atlas
> clusters were terminated and prod was rebuilt empty, and v1.0.0 and v1.0.1 shipped 2026-08-25 and
> 2026-08-26. Everything after #317, including the outage hardening wave #319 through #326, is tracked in
> `BACKLOG.md`, not here. Checked: `docs/evidence/CUTOVER_RUN_2026-07-11.md:65-100`, `gh release list`
> (v1.0.0 2026-08-25, v1.0.1 2026-08-26), `package.json:3` reads 1.0.1.

> **Verification pass 2026-07-03.** Every open (`[ ]`/`[~]`) BACKLOG item was re-checked against the current
> tree before being placed on a wave. Three came back **STALE** and are pulled off the board (see
> [Stale reconciliations](#stale-reconciliations--update-backlogmd)); a couple had line/detail drift noted inline.

> **Note-triage pass 2026-07-08.** Waves 1–5 fully drained, then Jesse's Obsidian dump (21 new items) was
> verified item-by-item (7 parallel agents; 7 already fixed, 4 tracked/deferred elsewhere). The survivors are
> boarded as **Wave 6 (N1–N7)** below — mutually disjoint lanes, built for parallel worktrees.

> Board drained 2026-07-08 — **Wave 7 boarded 2026-07-09** (three lanes cut specifically to be disjoint
> from the in-flight RELEASE_PLAN §D reviews-overhaul PR stack, which owns `server/routes/{reviews,recipes}.js`,
> the server test files/mocks, `src/types.ts`, `src/api/recipes.ts`, and `Reviews/**` — see
> [`REVIEWS_OVERHAUL_SCOPE.md`](./REVIEWS_OVERHAUL_SCOPE.md)).
> **§D stack fully landed 2026-07-09** ([#266](https://github.com/jclind/prepify/pull/266) →
> [#267](https://github.com/jclind/prepify/pull/267) → [#271](https://github.com/jclind/prepify/pull/271)) —
> that file ownership is released, so the **Wave-8 candidates** (the §D-collision skips: `createdAt`
> server-stamp, `RecipeCardType` typing, orphaned-image-on-failed-create, server-Jest flakiness) are now
> **boarded as Wave 8 (X1–X4)** below. **Wave 8 fully landed 2026-07-09** ([#272](https://github.com/jclind/prepify/pull/272), [#273](https://github.com/jclind/prepify/pull/273), [#275](https://github.com/jclind/prepify/pull/275), [#276](https://github.com/jclind/prepify/pull/276)).
>
> **Wave 9 boarded 2026-07-10** — the un-fixed tail of the [2026-07-09 bug hunt](./sweeps/BUG_HUNT_2026-07-09.md)
> (6 lanes B1–B6; the clear-cut fixes + gamification/count-drift cluster already shipped in
> [#279](https://github.com/jclind/prepify/pull/279); documented won't-fix findings are not boarded).
>
> **Wave 10 boarded 2026-07-10** (Wave 9 fully drained same day) — the follow-ups filed off the B1/B3
> local reviews + the open test-quality-audit findings (8 lanes V1–V8, two dispatch batches; see the
> [Wave 10 section](#wave-10--wave-9-review-tail--test-quality-audit-boarded-2026-07-10)).
>
> **Wave 11 boarded 2026-07-10** (Wave 10 fully drained same day) — the small follow-up tail filed off
> Wave 10's lane reviews (4 lanes T1–T4; see the
> [Wave 11 section](#wave-11--wave-10-follow-up-tail-boarded-2026-07-10)). The `addReview` numeric
> write-path flip is deliberately NOT boarded — it's coupled to the owner's V5 prod cutover.
>
> **Wave 12 boarded 2026-07-10** (Wave 11 fully drained same day) — the three seeds filed off Wave 11's
> lane reviews (3 lanes U1–U3; see the
> [Wave 12 section](#wave-12--wave-11-follow-up-tail-boarded-2026-07-10)). The `addReview` numeric
> flip stays held for the owner's V5 cutover.
>
> **Wave 13 boarded 2026-07-11** (Wave 12 fully drained 2026-07-10; Waves 10–12 independently audited
> CLEAN 2026-07-11) — the final two code seeds filed off Wave 12's lanes (F1–F2; see the
> [Wave 13 section](#wave-13--wave-12-follow-up-tail-boarded-2026-07-11)). The collection-name
> moderation seed closed won't-fix (owner decision, owner-private visibility). The `addReview`
> numeric flip stays held for the owner's V5 cutover.
>
> **Wave 14 boarded AND drained 2026-07-11** — unlike earlier waves it lives on the
> [BACKLOG.md 2026-07-11 sweep board](./BACKLOG.md#adversarial-sweep--2026-07-11-post-281302-merges--prod-readiness),
> not this table: the overnight cutover-readiness session (see `docs/RELEASE_RUNBOOK.md` +
> `docs/evidence/CUTOVER_REHEARSAL_2026-07-11.md`) re-seeded the board with a fresh sweep
> (0 P1 / 3 P2 / 13 P3) and ran five fix lanes A–E as PRs #304–#308; the day session
> diff-reviewed and merged all five (2026-07-11). PR #303 (`[DO NOT MERGE]` V5 flip half)
> stays parked for the owner's cutover.
>
> **[Reconciled 2026-08-27]:** Stale: #303 "stays parked" as the unmerged cutover half, and the `addReview`
> flip "stays held" above. Truth: #303 merged 2026-07-12, commit `3e3feda`, during the cutover run and
> shipped in v1.0.0; the flip is in the tree at `server/routes/reviews.js:189` writing
> `reviewCreatedAt: Date.now()`. Checked: `gh pr view 303` returns MERGED 2026-07-12T04:58:36Z.
>
> **Waves 15 & 16 boarded AND drained 2026-07-11** — also on the BACKLOG.md sweep board, not this table.
> Wave 15 (#309–#312) drained the unclaimed P3 sweep tail; Wave 16 drained its own follow-up seeds as
> **#313** (formatDate dedup) · **#314** (API_CONTRACT prose-drift) · **#315** (drafts durable-supersede +
> resume-hydration retry). Wave 16 · B (drop the `ratings.username_1` index) was **PARKED**: its mandatory
> pre-cut verification proved the index is NOT dead (admin.js/reports.js still read `ratings` by `username`);
> re-scoped as a "migrate the admin/reports reads to `userId` first" seed. dev at `89c6316`.

---

## How to use this doc (the continue-protocol)

If you're Claude Code and were pointed here to "pick up the backlog," do exactly this:

1. **Read the [Board](#board).** The active wave is the lowest-numbered wave not yet fully `[x]`, but Waves 1–3
   are largely independent — you don't have to finish Wave 1 to start a non-colliding Wave 2/3 lane.
2. **Pick a track** whose status is `[ ]` and whose **Domain (collision surface)** doesn't overlap any `[~]`/`[P]`
   track already in flight — check the [Parallelism rules](#parallelism-rules) first. A track marked
   **⚠ chokepoint / solo** may have only one worktree in flight at a time.
3. **Claim it.** `/worktree-create <track> — <goal>`, set the track's Board status to `[~]` with your branch +
   today's date, and **commit that claim first** so a concurrent session sees the lane is taken.
4. **Do the work.** Keep the gates green: `npx tsc --noEmit`, `npm test` (Vitest), `npm run build`; and
   `cd server && npm test` (Jest) for any `server/` change. Don't touch the **beta tag** (Phase-5 cutover).
5. **On PR open** flip to `[P]`; **on merge** flip to `[x]`, append a [Status log](#status-log) entry, and tick
   the item's box in [`BACKLOG.md`](./BACKLOG.md).
6. **Merge hygiene for parallel worktrees:** edit only your own track's row (distinct lines auto-merge) and keep
   the Status log append-only at the bottom.

Running several lanes at once? The `sweeps/ROADMAP.md`
[tmux recipe](./sweeps/ROADMAP.md#running-it-in-parallel-tmux-one-session-per-worktree) applies verbatim —
one Claude session per tmux window, one worktree each, on free ports (never 3000/4000).

---

## Collision-surface map (why the waves are shaped this way)

The waves fall out of which files each item touches. A handful of files are **chokepoints** — several items
want them, so those items must serialize into one lane:

| Chokepoint file | Items that touch it | Lane |
|---|---|---|
| `server/routes/auth.js` | data-export bodies · `updatePrivacy` limiter · `deleteAccount` recompute | **S2** |
| `server/routes/reviews.js` | ratings Load-More count · admin-takedown username→userId | **S3** |
| `server/routes/recipes.js` | `save` TOCTOU · numeric validation · autocomplete fuzzy index | **S1** (+ I3 later) |
| `src/pages/AddRecipe/**` | TimeInput bug · dropdown uniformity · summary bar · group labels · `noindex` · selector/updateIngredients tests | **C1** (⇢ subsumed by R1) |
| `Navbar/DesktopBar.tsx` | `/recipes` route const · `accountTabs` route source | **C2** |
| `SingleRecipe.tsx` | CLS controls reserve · JSON-LD escaping · hero `srcset` | **C3** |
| `SearchRecipesInput.tsx` | autocomplete footer label · press-`/` focus | **C4** |
| `helpers.scss` + component `.scss` | focus-ring token group + ~13 literal rings | **C5** ⚠ SCSS loner |

Everything **not** in that table touches a file no other open item wants — those are the free-to-parallelize
tracks (Waves 1–2's isolated lanes).

---

## Board

Status: `[ ]` not started · `[~]` in a worktree · `[P]` PR open · `[x]` merged · `[blocked]` waiting on a decision · `[dropped]` off the board.

> **[Reconciled 2026-08-27]:** Four notes in this table are stale. The W1, V5, and I2 rows' "owner-gated for
> the cutover" ops all executed in the 2026-07-11/12 cutover run: W1 `--apply` converted 7 with 0 string ids
> left, `normalizeRatingTypes --apply` rewrote 13, and the V5 write-path flip landed with #303 so
> `server/routes/reviews.js:189,197` writes numeric timestamps; `storage.rules` was deployed 2026-08-21 after
> the outage. The R1 row's "visual smalls still open" predates the C1-tail lane #252, which closed all three
> smalls, fixed or decided, and `src/pages/AddRecipe/recipeSelectStyles.ts:23-30` carries the fix. The August
> restore then emptied the prod cluster, voiding the W1 and V5 migrated data. Checked:
> `docs/evidence/CUTOVER_RUN_2026-07-11.md:38-40,58,84,94`, `gh pr view 303 252`.
>
> **[Reconciled 2026-09-27]:** Clarifying the "7" above against BACKLOG.md and RELEASE_RUNBOOK.md,
> which both say "8 legacy ids": no contradiction, different steps of the same run. There were 8
> legacy string-`_id` docs total; a canary `--apply --id=...` converted 1 first to confirm the
> mechanism on prod, then the full `--apply` converted the remaining 7, for `string _ids
> remaining: 0`. Checked: `docs/evidence/CUTOVER_RUN_2026-07-11.md:40-41`.

| Wave | Track | Backlog items covered | Status | Domain (collision surface) | Notes / deps |
|---|---|---|---|---|---|
| **1** | **S1 · recipes.js write-safety** | `save` TOCTOU (`recipes.js:778-801`); numeric/array bounds in `recipeLimits.js` | `[x]` [#228](https://github.com/jclind/prepify/pull/228) (2026-07-04) | `server/routes/recipes.js`, `server/util/recipeLimits.js` | **merged** — unblocks **I3** |
| **1** | **S2 · auth.js account routes** | data-export saved-recipe bodies (`:355`); `updatePrivacy` writeLimiter (`:310`); harden `deleteAccount` recompute (`:454-461`) | `[x]` [#229](https://github.com/jclind/prepify/pull/229) (2026-07-05) | `server/routes/auth.js` | **merged** — recompute pairs with **S6** |
| **1** | **S3 · reviews.js correctness** | ratings Load-More count (`:281-308`); admin-takedown username→userId (`:318-353`) | `[x]` [#231](https://github.com/jclind/prepify/pull/231) (2026-07-05) | `server/routes/reviews.js` | **merged** |
| **1** | **S4 · rate-limit breadth** | reports per-uid limiter (`reports.js:69`); `acknowledgeAchievements` limiter (`gamification.js:31`) | `[x]` [#230](https://github.com/jclind/prepify/pull/230) (2026-07-06) | `server/routes/reports.js`, `server/routes/gamification.js` | **merged** — also folded in the `reports.js` review-preview userId fix (S3 twin) |
| **1** | **S5 · asyncHandler consistency** | `nutrition.js` `/details` + `ingredients.js` `/parse` bare async → wrapper | `[x]` [#232](https://github.com/jclind/prepify/pull/232) (2026-07-06) | `server/routes/nutrition.js`, `ingredients.js` | **merged** |
| **1** | **S6 · rating-aggregate ops** | one-off reconciliation script; post-6-phase DB check | `[x]` [#233](https://github.com/jclind/prepify/pull/233) (2026-07-06) | `server/scripts/` (+ ops run) | **merged** — new files; pairs w/ S2 |
| **1** | **S7 · firebase-admin@14 bump** | 8 moderate transitive CVEs (breaking major, on `^13.8.0`) | `[x]` [#234](https://github.com/jclind/prepify/pull/234) (2026-07-06) | `server/package.json` + lockfile (+ root/`cypress.config.ts`) | **merged** — folded in the root/cypress Admin bump so audit=0 in **both** trees |
| **2** | **F1 · TimeInput NaN bug** | edit/draft-resume blank prep/cook time (`TimeInput.tsx:23-27`) | `[x]` [#235](https://github.com/jclind/prepify/pull/235) (2026-07-06) | `TimeInput.tsx` | **merged** — scope narrowed to `TimeInput.tsx` only (AddRecipe already passed the object shape); review filed the "clear doesn't propagate" follow-up (BACKLOG.md Bugs, low). AddRecipe lane (C1/R1) rebases onto this. |
| **2** | **F2 · AuthContext memo** | `value` object recreated every render → wrap in `useMemo` | `[x]` [#240](https://github.com/jclind/prepify/pull/240) (2026-07-07) | `src/context/AuthContext.tsx` | **merged** — full fix, not just the `value` memo: `getAuth()`→`useMemo`, all 8 handlers `useCallback`'d, then `value` memoized (a bare `value` memo would no-op against per-render handler identities). Added a referential-stability regression test; runtime-verified the full auth lifecycle. Rebased onto current `development` before merge. |
| **2** | **F3 · Saved-tab memo** | `refreshAfterMutation` not `useCallback`'d → defeats `React.memo(RecipeCard)` (`SavedRecipes.tsx:133-136,372`) | `[x]` [#237](https://github.com/jclind/prepify/pull/237) (2026-07-07) | `SavedRecipes.tsx` | **merged** — `useCallback(refreshAfterMutation, [queryClient, uid])` stabilizes the handler passed as `onMutated` to the memoized grid; verified live (0 vs 54 re-renders, search/unsave refresh intact). Rebased onto current `development` before merge. |
| **2** | **F4 · change-password subhead** | redundant `<h3 class='sr-subhead'>` (`AccountSection.tsx:188`) | `[x]` [#246](https://github.com/jclind/prepify/pull/246) (2026-07-07) | `Settings/sections/AccountSection.tsx` | **merged** — reclaimed an orphaned claim first; dropped the redundant subhead (`Connected accounts` heading kept); runtime-verified via a real signup→settings flow |
| **2** | **F5 · housekeeping one-liners** | brand-asset comment (`generate-brand-assets.mjs:6`); CLAUDE.md RecipeContext drift; rename `validateIngredientQuantityStr`→`formatQuantity` (3 imports) | `[x]` [#239](https://github.com/jclind/prepify/pull/239) (2026-07-07) | `scripts/`, `CLAUDE.md`, `src/util/` | **merged** — rename repointed 4 importers (+1 commented ref); both comment/doc fixes verified true against disk (font file is `MediumItalic`, `src/context/` has only `AuthContext.tsx`) |
| **2** | **F6 · account nav polish** | Saved/Ratings section-nav styling (`SegmentedNav.tsx`) | `[dropped]` stale (R2, 2026-07-07) | `Account/components/SegmentedNav.tsx` | closed as stale — nav already redesigned (#136 rail) + token-normalized; no concrete defect |
| **3** | **C1 · AddRecipe cluster** ⚠ lane | ~~`/add-recipe` `noindex`~~; ~~Cuisine/MealType selector unit tests~~; ~~`updateIngredients` test + dead-code~~ **(R1 #248)** · ~~dropdown/`FormInput` uniformity (`recipeSelectStyles.ts`)~~ **(C1-tail)** · ~~summary-bar sticky~~ / ~~group-label styling~~ **(C1-tail audit — decided no-change)** | `[x]` [#252](https://github.com/jclind/prepify/pull/252) (2026-07-08) | `src/pages/AddRecipe/**`, `src/_exports.module.scss` | **merged** — C1 cluster fully resolved: R1 #248 folded in the tests/noindex/dead-code; this lane aligned the selects to `FormInput` (the one real fix) and closed the summary-bar (owner keeps release-at-end) + group-label (intentional post-overhaul) items as **decided, no code change**. Whole backlog board now drained. |
| **3** | **C2 · route-constant single-sourcing** | `RECIPES_PATH` const (`DesktopBar:45`,`NavMenu:20`,`Recipes.tsx:113-119`); `browseAll`→`clearFilters`; `accountTabs` as app-wide route source (`DesktopAccountMenu:74`,`footerData:43-44`,`DraftResumeBanner:47`) + `activeAccountTab` helper | `[x]` [#242](https://github.com/jclind/prepify/pull/242) (2026-07-07) | Navbar/* + `Recipes.tsx` + `accountTabs.tsx` + `footerData.ts` + `DraftResumeBanner.tsx` | **merged** — RECIPES_PATH migration is partial by design (nav/footer/browse only; other `/recipes` links deferred) |
| **3** | **C3 · SingleRecipe lane** ⚠ lane | CLS controls-block reserve (`SingleRecipe.tsx:308-317`, `RecipeControls.scss`); JSON-LD `</script>` escaping (`buildRecipeJsonLd.ts:38-39`) | `[x]` [#243](https://github.com/jclind/prepify/pull/243) (2026-07-07) | `SingleRecipe.tsx`, `buildRecipeJsonLd.ts` | **merged** — JSON-LD `</script>` escape only; hero `srcset` deferred to **I1**; **CLS half was a no-op** (`RecipeControls` owner-only, non-owner path already fully reserved) so `RecipeControls.scss` untouched (see status log) |
| **3** | **C4 · SearchRecipesInput lane** | autocomplete footer-label debounce disagreement (`:274` vs `:336`); press-`/` global focus-search feature | `[x]` [#238](https://github.com/jclind/prepify/pull/238) (2026-07-07) | `SearchRecipesInput.tsx` (+ Layout for key handler) | **merged** |
| **3** | **C5 · focus-ring tokens** ⚠ SCSS loner | `$focus-ring-*` group in `helpers.scss` + migrate ~13 literal `0 0 0 3px` rings | `[x]` [#241](https://github.com/jclind/prepify/pull/241) 2026-07-07 | `helpers.scss` + ~9 component `.scss` | **merged** — shipped as `@mixin focus-glow()` (parametrised, not a `$focus-ring-*` token set) |
| **4** | **I1 · image resize pipeline** | Storage width variants + `srcset`/`sizes` on card + hero (mobile LCP) | `[x]` [#247](https://github.com/jclind/prepify/pull/247) (2026-07-07) | Storage pipeline/CDN + `RecipeCard.tsx`, `SingleRecipe.tsx` hero | **merged** — frontend `srcset` + owner-gated Firebase Resize Images extension; **inert until the owner installs the extension, backfills, and flips `VITE_IMAGE_VARIANTS_ENABLED`** (two safety nets: build-flag + per-`<img>` fallback). Also carries C3's deferred hero `srcset` |
| **4** | **I2 · uid-key recipe images** | re-key `recipeImages/{uid}/{uuid}` (`src/api/recipes.ts:188`) + tighten `storage.rules:27-32` to owner | `[x]` [#249](https://github.com/jclind/prepify/pull/249) (2026-07-07) | `src/api/recipes.ts`, `storage.rules` | **merged** — uid-scoped uploads + owner-write rules (`request.auth.uid == uid`), fail-closed on no-uid; legacy flat path kept read-only for un-migrated objects. **Inert until the owner deploys the rules + migrates existing objects** (runbook in `docs/IMAGE_PIPELINE.md`). Also fixed I1's variant-naming doc example for the now-extensionless `{uuid}` originals. **Migration tooling shipped** in [#254](https://github.com/jclind/prepify/pull/254) (`server/scripts/migrateRecipeImagesToUid.js`, dev-verified) — the owner `--apply` run stays gated for the cutover |
| **4** | **I3 · autocomplete title index** | Mongo text index / Atlas Search for fuzzy fallback (`recipes.js:194-240`) | `[x]` [#245](https://github.com/jclind/prepify/pull/245) (2026-07-07) | `server/routes/recipes.js` (+ `server/db.js`) | **merged** — index-backed `$text` tier between exact + fuzzy; fuzzy scan now typo-only |
| **5** | **R0 · Claude conventions doc** | code & architecture standard (`CONVENTIONS.md`/CLAUDE.md) | `[x]` [#244](https://github.com/jclind/prepify/pull/244) (2026-07-07) | new doc | **merged** — shipped `docs/CONVENTIONS.md` (grounded in a 4-way survey + REFACTOR.md), cross-linked from `CLAUDE.md`; **R1/R2 now have a standard to follow** |
| **5** | **R1 · refactor create-recipe page** | the big AddRecipe refactor | `[x]` [#248](https://github.com/jclind/prepify/pull/248) (2026-07-07) | `src/pages/AddRecipe/**` | **merged** — structural refactor: extracted `useRecipeForm` (useReducer) + pure `recipeFormValidation` + `FormField`; fixed the TimeInput clear-both bug; +38 tests. Folded in **part** of C1 (noindex, selector tests, `updateIngredients` test + dead-code); C1's visual smalls (dropdown/`FormInput` uniformity, summary-bar sticky, group-label styling) still open. See status log. |
| **5** | **R2 · refactor account page** | the big Account refactor; **closes F6 (stale)** | `[x]` [#250](https://github.com/jclind/prepify/pull/250) (2026-07-07) | `src/pages/Account/**` | **merged** — subsumes F6 (closed stale); overlaps merged C2 |
| **6** | **N1 · price-data quality** | "$10 parfait" estimates + un-proven `backfillServingPrice --apply` (BACKLOG Bugs) | `[x]` closed — resolved via N6; re-enrich backfill re-filable (2026-07-08) | `server/scripts/`, `src/pages/AddRecipe/Ingredients/updateIngredients.ts` | **closed as resolved**: root cause was a stale v1 gram-estimate on **one** dev recipe (`1 cup strawberries` = $25.34), not a parse/division bug (0 servingPrice drift on dev). Durable defensive fix (option B, price-outlier flag) shipped in **N6** [#255]. The re-enrich backfill (option A) is **not built** — proxy-gated + prod-ops-gated + speculative (unknown if prod is dirty); **re-filable as a fresh owner ops task** if prod proves dirty and the v2 proxy is healthy. Option C (owner re-saves the parfait → self-heals under v2) is a manual 30-sec fix. |
| **6** | **N2 · report reason "incorrect info"** | new `ReportReason` across the 3 synced lists (BACKLOG Features) | `[x]` [#256](https://github.com/jclind/prepify/pull/256) (2026-07-08) | `src/types.ts`, `ReportControl.tsx`, `server/routes/reports.js` | **merged** — **Recipe-gated** (server 400s it on review/user targets; UI hides it). Also touched the admin queue reason pill (underscore→space) as a 4th display surface |
| **6** | **N3 · auth-page home links** | brand-mark `<div>` → `<Link to='/'>` on Login + Signup (BACKLOG UX) | `[x]` [#257](https://github.com/jclind/prepify/pull/257) (2026-07-08) | `src/pages/Login/`, `src/pages/Signup/` | **merged** |
| **6** | **N4 · SingleRecipe lane** ⚠ lane | author-byline + reviewer-name → `/u/:username` links; servings-pill spacing/glyph visual check (BACKLOG UX + pixel batch a) | `[x]` [#258](https://github.com/jclind/prepify/pull/258) (2026-07-08) | `src/pages/SingleRecipe/**` (incl. `Reviews/RecipeReview.tsx`) | **merged** — author-byline profile link + servings-pill (Lucide `+`/`−` glyphs, rebalanced spacing). Reviewer-name link deferred to §D (rule 8b); pill was screenshot-gated. Runtime-verified (byline click → `/u/:username`, pill rescale) |
| **6** | **N5 · polish sweep** | skip-link overscroll fix (A11y); RecipeNotFound copy/search; /recipes search-btn offset; footer bug-btn decision (pixel batch b, c) | `[x]` [#259](https://github.com/jclind/prepify/pull/259) (2026-07-08) | `Layout.scss`, `RecipeNotFound/*`, `Footer.scss` | **merged** — skip-link + RecipeNotFound copy/search shipped as code; search-btn 6px offset & footer left-adjacency closed by-design; footer bug-btn re-aligned to the legal-strip row per owner feedback |
| **6** | **N6 · ingredient-miss telemetry** (+ N1 outlier guard) | persist enrichment misses + admin list (BACKLOG Features, admin); **folds in N1's price-outlier flag** | `[x]` [#255](https://github.com/jclind/prepify/pull/255) (2026-07-08) | `server/routes/ingredients.js`, `server/routes/admin.js`, `src/pages/Admin/**` | **merged**: new `ingredientMisses` collection; write stays best-effort. N1's guard rides this surface as a second event type (flag, not clamp). Review folded in the missing `ingredientMisses` indexes (`{count,lastSeen}` + type-led compound) to match the auditLog pattern the route mirrors |
| **6** | **N7 · ops: storage-bucket env** | set `FIREBASE_STORAGE_BUCKET` (prod+dev) + real empty-env skip (BACKLOG Tech debt) | `[x]` [#260](https://github.com/jclind/prepify/pull/260) (2026-07-08) | server envs (owner) + `server/util/firebaseStorage.js` | **merged** — code half (early-return skip when env unset); owner confirmed the env is set on **both dev + prod**, so cleanup is live |
| **7** | **W1 · Phase 5-D string-`_id` migration script** | convert the 8 legacy string-`_id` recipes to `ObjectId`: insert-new + delete-old + repoint `ratings.recipeId` / `reports.recipeId` / `userRecipeData` saved+made refs, transactional, dry-run default (BACKLOG Tech debt) | `[x]` [#268](https://github.com/jclind/prepify/pull/268) (2026-07-09) | `server/scripts/migrateLegacyRecipeIds.js` (new) + new Jest test file | **merged** — prod `--apply` run stays **owner-gated** (script is the deliverable) |
| **7** | **W2 · AddRecipe a11y wiring** | `aria-describedby` on TimeInput / Cuisine-Course-Diet selects / ImagePicker / list containers; `SectionHeader` label `id` + section `aria-labelledby` (BACKLOG A11y follow-ups) | `[x]` [#269](https://github.com/jclind/prepify/pull/269) (2026-07-09) | `src/pages/AddRecipe/**` | **merged** |
| **7** | **W3 · housekeeping smalls** | CI `actions/checkout`+`setup-node` v4→v5 (Node-20-runtime deprecation); `VITE_APP_VERSION` build define replacing `ReleaseNotes.tsx`'s `package.json` import (BACKLOG Tech debt ×2) | `[x]` [#270](https://github.com/jclind/prepify/pull/270) (2026-07-09) | `.github/workflows/test.yml`, `vite.config.ts`, `ReleaseNotes.tsx` + `footerData.ts` | **merged** |
| **8** | **X1 · `createdAt` server-stamp** | drop `createdAt`/`editedAt` from `CREATABLE_RECIPE_FIELDS`, stamp both in the `addRecipe` handler (13-digit ms-epoch matching the edit path), re-add to `PUBLIC_RECIPE_FIELDS` for reads (BACKLOG Tech debt) | `[x]` [#272](https://github.com/jclind/prepify/pull/272) (2026-07-09) | `server/routes/recipes.js`, `server/util/recipeFields.js`, `src/api/recipes.ts` + `recipes.test.js` | **merged** — folded in the client-payload cleanup (stop sending server-seeded rating/counters). Runtime-verified + local review |
| **8** | **X2 · `RecipeCardType` typing cleanup** | tighten the card-shape typing across `src/types.ts` + `src/api/recipes.ts` (BACKLOG Tech debt) | `[x]` [#273](https://github.com/jclind/prepify/pull/273) (2026-07-09) | `src/types.ts`, `src/api/recipes.ts` | **merged** — three card types mirror the three server projections |
| **8** | **X3 · orphaned-image-on-failed-create** | delete the uploaded Storage object when `POST /addRecipe` fails after the image upload (`src/api/recipes.ts`) | `[x]` [#275](https://github.com/jclind/prepify/pull/275) (2026-07-09) | `src/api/recipes.ts` | **merged** — also fixes the same leak on the `editRecipe` new-image path; folded in a `storage.rules` owner-delete grant + IMAGE_PIPELINE.md cutover note |
| **8** | **X4 · server-Jest flakiness structural fix** | the intermittent server-suite failures (test files/mocks/setup) (BACKLOG Tech debt) | `[x]` [#276](https://github.com/jclind/prepify/pull/276) (2026-07-09) | `server/__tests__/**` + Jest setup | **merged** — five vectors: one run-wide `MongoMemoryReplSet` (globalSetup/teardown + per-file DB drop, suite ~53s→~33s), sticky `asUser`/`asAdmin` replacing one-shot `getAuth` mocks, `testTimeout` 5s→30s + test-path serverSelection 30s, **`__mocks__/supertest.js` shared-server** (dominant vector: one-shot listeners → ETIMEDOUT/phantom-404s), per-worker test DBs (`JEST_WORKER_ID`). 24/24 stress runs green + local review |
| **9** | **B1 · AddRecipe enrichment/draft safety** ⚠ lane | M3 (submit-mid-enrichment persists `ingredientData:null` + understated price) + D3 (pre-title content never autosaved) (BACKLOG Bugs + UX) | `[x]` [#281](https://github.com/jclind/prepify/pull/281) (2026-07-10) | `src/pages/AddRecipe/**` (`useRecipeForm.ts`, `useDraftAutosave.ts`, `IngredientsContainer`) | **merged** — submit gated on in-flight enrichment (reactive clear + ⏳ toast); pre-title content now autosaves; local review closed a draft/edit gate-bypass; three follow-ups filed |
| **9** | **B2 · pagination re-append dedup** | M8 (`usePaginatedLoadMore` re-appends a page on refetch → duplicate cards) (BACKLOG Bugs) | `[x]` [#283](https://github.com/jclind/prepify/pull/283) (2026-07-10) | `src/pages/Account/usePaginatedLoadMore.ts` | **merged** — isolated; distinct from the #274 error/empty fix |
| **9** | **B3 · ingredient parse limiter + FE `RATE_LIMITED`** | I1 (30/min limiter < 50-ingredient cap; FE ignores the 429 code → understated price) (BACKLOG Bugs) | `[x]` [#282](https://github.com/jclind/prepify/pull/282) (2026-07-10) | `server/routes/ingredients.js`, `src/api/recipes.ts` | **merged** — local review closed the edit-path test gap; one unrelated double-submit bug filed, not fixed |
| **9** | **B4 · quantity display (fractions + ranges)** | I2 (`closestFraction` never rounds up past 7/8) + I3 (ranges flattened to low end) (BACKLOG UX) | `[x]` [#284](https://github.com/jclind/prepify/pull/284) (2026-07-10) | `src/util/formatQuantity.ts`, `SingleRecipe.tsx`, `PrintableRecipe.tsx`, `IngredientItemText.tsx`, `updateIngredients.ts` | **merged** |
| **9** | **B5 · draft PUT concurrency guard** | D2 (full-`$set` PUT, no version precondition → two-tab clobber) (BACKLOG Bugs) | `[x]` [#286](https://github.com/jclind/prepify/pull/286) (2026-07-10) | `server/routes/drafts.js` | **merged** — client sends the base `updatedAt`, server 409s `DRAFT_CONFLICT` on mismatch instead of overwriting |
| **9** | **B6 · account-counts badge parity** | recipes/ratings tab badges use raw counts vs their filtered lists (BACKLOG Tech debt) | `[x]` [#285](https://github.com/jclind/prepify/pull/285) (2026-07-10) | `server/util/accountCounts.js` | **merged** — `recipes` badge now RECIPE_OWNER_VISIBLE, `ratings` badge now RECIPE_VISIBLE+REVIEW_VISIBLE, matching their tab lists |
| **10** | **V1 · server `servingPrice` recompute** | server trusts client `servingPrice` + accepts `ingredientData:null` rows unchecked — B1's gate is client-only (BACKLOG Bugs, off the B1 #281 review) | `[x]` [#292](https://github.com/jclind/prepify/pull/292) (2026-07-10) | `server/routes/recipes.js` (addRecipe/editRecipe) | **merged** — new `server/util/calculateServingPrice.js` mirrors the client util (one deliberate NaN-guard divergence, commented); client value ignored on create+edit; edit path falls back to stored `servings` when omitted; `backfillServingPrice.js` deduped onto the shared helper; Jest 852 green |
| **10** | **V2 · admin reports pagination guard** | uncoerced/uncapped `page`/`perPage` → `limit(NaN)` 500s, negative skip, collection dump (BACKLOG Bugs, test-quality audit) | `[x]` [#289](https://github.com/jclind/prepify/pull/289) (2026-07-10) | `server/routes/reports.js` | **merged** — coercion/clamp/cap mirrors reviews.js verbatim + 4 pagination tests; orchestrator reverted two out-of-scope punctuation/copy edits (`d45db94`) during review |
| **10** | **V3 · draft-cap TOCTOU** | 25-draft cap is `countDocuments`-then-`insertOne`; concurrent POSTs at 24 exceed it (BACKLOG Bugs, test-quality audit) | `[x]` [#291](https://github.com/jclind/prepify/pull/291) (2026-07-10) | `server/routes/drafts.js` | **merged** — post-insert trim (keep-oldest-25, 409 `DRAFT_LIMIT` if the insert didn't survive; no single-doc write lock applies since drafts are separate docs); concurrency test fails-before/passes-after, 5x flake-free, Jest 849 green. Filed: `collections.js` has the same cap TOCTOU |
| **10** | **V4 · moderation blocklist unicode fold** | homoglyph/fullwidth evasion (Cyrillic-с `fuсk`→`fuk`, fullwidth `ｓｈｉｔ`→``) bypasses `normalizeToken` (BACKLOG Bugs, test-quality audit) | `[x]` [#288](https://github.com/jclind/prepify/pull/288) (2026-07-10) | `server/util/moderationBlocklist.js` | **merged** — NFKC + curated Cyrillic/Greek confusables fold; key find: the fold must run **before `tokenize()`** (an un-folded homoglyph splits the word apart); Jest 851 green |
| **10** | **V5 · legacy rating-type migration script** | string `rating`/`reviewCreatedAt` docs interleave wrong under the Top sort (Mongo BSON type order) (BACKLOG Bugs, out of §D) | `[x]` [#293](https://github.com/jclind/prepify/pull/293) (2026-07-10) | `server/scripts/normalizeRatingTypes.js` (new) + Jest test | **merged** (script is the deliverable; prod `--apply` owner-gated) — dry-run default, `--apply` gated, exit-2-on-pending; null/garbage/idempotency covered; Jest 859 green. ⚠ **Cutover sequencing filed:** `addReview` still writes string `reviewCreatedAt`, so the prod `--apply` must land together with the write-path numeric flip or the New sort regresses |
| **10** | **V6 · ingredient inline-edit double-submit** | Enter fires `handleEditSubmit` then `blur()` synchronously re-fires it via `onBlur` → double parse call (real proxy quota) + double toast (BACKLOG Bugs, off the B3 #282 review) | `[x]` [#287](https://github.com/jclind/prepify/pull/287) (2026-07-10) | `src/pages/AddRecipe/Ingredients/IngredientItem.tsx` | **merged** — ref-guard skipping the self-triggered blur; pin verified by stash-out (2-calls without the fix); Vitest 708 green. Filed: `InstructionItem.tsx` carries the identical pattern (no network cost) |
| **10** | **V7 · client contract nits** | unencoded `filter`/`username` query interpolation (`recipes.ts:546,568`); negative/fractional `servings` accepted (`recipeFormValidation.ts:61`); `formatRating` renders literal `"NaN"`; + fold-in: `UserRatings` passes a sort the server ignores (BACKLOG Bugs + Tech debt) | `[x]` [#290](https://github.com/jclind/prepify/pull/290) (2026-07-10) | `src/api/recipes.ts`, `src/pages/AddRecipe/recipeFormValidation.ts`, `src/util/formatRating.ts`, `src/pages/Account/UserRatings/` | **merged** — all 4 items fixed incl. `UserRatings` `'newAdd'`→`'new'` (server silently no-sorted unknown values); Vitest 712 green. Filed: `FormInput`'s generic `setVal` unchecked-cast type-safety follow-up |
| **10** | **V8 · draft autosave unload flush + signed-out badge** ⚠ lane | no `beforeunload`/`pagehide` flush (hard refresh in the 1.5s debounce window loses edits); signed-out `/add-recipe` shows a persistent "Couldn't save draft" error (BACKLOG UX, off the B1 #281 review) | `[x]` [#294](https://github.com/jclind/prepify/pull/294) (2026-07-10) | `src/pages/AddRecipe/useDraftAutosave.ts`, `DraftSaveStatus.tsx` (+ `http-common.ts` token cache, `drafts.ts` keepalive) | **merged** — `fetch` keepalive flush on `beforeunload`/`pagehide` (carries B5's `updatedAt`, bfcache-guarded, sync token cache + `warmAuth`); signed-out badge ships as defense-in-depth (**stale premise:** `/add-recipe` is already `PrivateRoute`-guarded). **Live-verified in a real browser** (type→hard-reload at 200ms → draft persisted; flushed PUT matched the B5 version, no 409; one write per unload). **Folded in a pre-existing B5 bug fix:** resume-by-`?draftId`-mount left `updatedAtRef` null → every autosave 409'd into the conflict latch; regression test proven on pre-fix deps. Vitest 723 green |
| **11** | **T1 · InstructionItem edit double-submit** | Enter fires `handleEditSubmit`, then the trailing manual `blur()` synchronously re-fires it via `onBlur` — the identical shape V6 fixed in `IngredientItem.tsx` (BACKLOG Bugs, off the V6 #287 lane) | `[x]` [#295](https://github.com/jclind/prepify/pull/295) (2026-07-10) | `src/pages/AddRecipe/Instructions/InstructionItem/InstructionItem.tsx` + `IngredientItem.tsx` (hardening) | **merged** — ref-guard mirror of [#287](https://github.com/jclind/prepify/pull/287), fails-before pins; orchestrator review found a latent stuck-flag edge in the #287 pattern itself (genuine click-away leaves the flag set → next session's click-away swallowed; jsdom-masked), fixed in BOTH components with reset-on-edit-entry + real-focus two-session regression tests. Vitest 734 green |
| **11** | **T2 · collections cap TOCTOU** | `POST /collections` enforces `MAX_COLLECTIONS = 50` with a read-then-insert count check; concurrent creates at 49 all pass — V3's shape (BACKLOG Bugs, off the V3 #291 lane) | `[x]` [#296](https://github.com/jclind/prepify/pull/296) (2026-07-10) | `server/routes/collections.js` | **merged** — post-insert trim adapted to the array-on-one-doc shape (`$push` position = commit order → keep oldest 50, `$pull` overflow, loser 409s with the unchanged body); name-uniqueness `$expr` untouched; concurrency test failing-pre-fix + 5x flake-free, Jest 873 green. Filed: `POST /collections` lacks a per-uid rate limiter |
| **11** | **T3 · FormInput `setVal` type-safety** | generic `setVal(next as T)` hands the raw DOM string to callers regardless of `T` — numeric consumers carry a type that lies at runtime (BACKLOG Tech debt, off the V7 #290 lane) | `[x]` [#298](https://github.com/jclind/prepify/pull/298) (2026-07-10) | `src/Components/Form/FormInput.tsx`, `ServingsInput`, `TimeInput`, `useRecipeForm.ts`, `recipeFormValidation.ts`, `AddRecipeSummaryBar.tsx` (+ `src/test-d/`) | **merged** — honest-string surface (generic + cast deleted); numeric consumers coerce at their own boundaries; zero-runtime-change verified incl. draft payloads (already `Number()`-coerced pre-PR); misuse now a compile error via self-verifying `@ts-expect-error` type-tests in `src/test-d/` (must live there — `src/test` is tsconfig-excluded, gap filed). Vitest 735 green. Filed: typecheck-the-tests gap + compound-input sweep |
| **11** | **T4 · API delete-status + 429-shape normalization** | `DELETE /deleteReview` 403 vs `DELETE /removeRating` 404 for the identical "no doc of yours" case; `POST /api/bug-reports` 429s plain-text instead of the house `{ error, code: 'RATE_LIMITED' }` JSON (BACKLOG Tech debt, API-contract DRIFT) | `[x]` [#297](https://github.com/jclind/prepify/pull/297) (2026-07-10) | `server/routes/reviews.js`, `server/routes/bugReports.js`, `docs/API_CONTRACT.md` | **merged** — 404 standardized per the pre-made `drafts.js`-convention call, incl. folding in `editReview`'s identical `matchedCount===0` case (client verified status-agnostic); `submitLimiter` 429 now house JSON, pinned by a one-file `NODE_ENV` un-skip test; contract doc's three resolved DRIFT bullets struck (incl. the pagination one V2 [#289](https://github.com/jclind/prepify/pull/289) had already fixed). Jest 873 green |
| **12** | **U1 · collections per-uid rate limiter** | `POST /collections` has only the global `/api` backstop — unlike the sibling drafts/recipes write routes' `makeUserLimiter` mounts (BACKLOG Tech debt, off the T2 [#296](https://github.com/jclind/prepify/pull/296) lane) | `[x]` [#299](https://github.com/jclind/prepify/pull/299) (2026-07-10) | `server/routes/collections.js`, `server/middleware/writeLimiter.js` (+ limiter tests) | **merged** — `collectionWriteLimiter` (30/min default, matching review/profile — no per-write paid cost) mounted after `verifyToken → requireActive` on create AND rename (one shared bucket, mirroring how editRecipe/editReview share their surface's limiter); delete + membership-toggle left unlimited matching siblings, with comments. `NODE_ENV`-flip test drives the real 30-cap across mixed create+rename + wiring tests. Jest 879 green. Filed: `drafts.js` has NO limiter at all (autosave-cadence caveat) + collection-name moderation gap |
| **12** | **U2 · typecheck the tests** | `src/test` is tsconfig-excluded, so the Vitest suite is never typechecked — type errors and `@ts-expect-error` assertions are invisible to the Static gate (BACKLOG Tech debt, off the T3 [#298](https://github.com/jclind/prepify/pull/298) lane) | `[x]` [#300](https://github.com/jclind/prepify/pull/300) (2026-07-10) | `tsconfig.tests.json` (new), CI Static job, `src/test/**`, `src/api/recipes.ts` (type-level only) | **merged** — scope gate worked as designed: agent paused at 12 errors with 3 judgment calls; orchestrator ruled (type-level `getIngredientData` narrowing authorized; `@ts-expect-error` over rewriting the unreachable numeric-0 assertion; declared `toHaveBeenCalledTimes(1)` swap). `tsconfig.tests.json` (main-include dead: Cypress configs inject global Chai `expect` → 1274 false errors) + second tsc step in Static; vestigial `@types/jest` removed (suite was typed against Jest's matchers). Suite totals byte-identical (735/2); diff verified typing-only. Filed: modernize the numeric-0 servings test |
| **12** | **U3 · compound-input sweep** | one-pass audit of components that aggregate DOM strings from `FormInput`-style children into typed objects — hunting TimeInput's pre-#298 child-feeds-numeric-object shape (BACKLOG Tech debt, off the T3 [#298](https://github.com/jclind/prepify/pull/298) lane) | `[x]` closed clean, no code change (2026-07-10) | `src/**` compound inputs (read-only audit) | **audit found zero live instances** — all `FormInput` consumers, raw `<input>`s, and aggregation points honest-string or correctly coerced (9 sweep angles); watch items noted on the BACKLOG tick (inert `fridgeLife`/`freezerLife` numeric fields; `Analytics.days`) |
| **13** | **F1 · drafts.js per-uid rate limiter (POST-only)** | `drafts.js` has NO `makeUserLimiter` mount at all — but ⚠ not copy-paste: `PUT /drafts/:id` is the 1.5s-debounce autosave path (~40 legit writes/min) and #294's keepalive unload flush must never eat a 429 (BACKLOG Tech debt, off the U1 [#299](https://github.com/jclind/prepify/pull/299) lane) | `[x]` [#302](https://github.com/jclind/prepify/pull/302) (2026-07-11) | `server/routes/drafts.js`, `server/middleware/writeLimiter.js` (+ limiter tests) | **merged** — the pre-made design call verbatim: `draftWriteLimiter` (30/min default) on `POST /drafts` only, after `verifyToken → requireActive`; PUT deliberately unlimited with the autosave/#294-flush rationale as an in-code comment, pinned by a no-limiter-on-PUT wiring test + a >30-PUTs-all-pass test; wiring distinct-instances 4→5; the 30-cap test correctly handles `DRAFT_LIMIT` 409s interleaving below the rate cap. Jest 41/883 green. API_CONTRACT.md drafts section updated at close-out (429 + pre-existing #286 drift fixed: PUT's `updatedAt` precondition/`DRAFT_CONFLICT` 409 was undocumented, stale line refs) |
| **13** | **F2 · modernize numeric-0 servings test** | `recipeFormValidation.test.ts` passes `servings: 0` (a number) — unreachable under the post-#298 string contract; #300 kept it byte-identical behind a commented `@ts-expect-error` to stay typing-only (BACKLOG Tests, off the U2 [#300](https://github.com/jclind/prepify/pull/300) lane) | `[x]` [#301](https://github.com/jclind/prepify/pull/301) (2026-07-11) | `src/test/recipeFormValidation.test.ts` | **merged** — the numeric-0 case rewritten in place against reachable inputs (`''` → required, `'0'` → whole-number message, exact strings read from the source); commented `@ts-expect-error` dropped; one file, 4+/7− lines. Both tsc programs 0; Vitest at the exact 735/2 baseline (single case, two assertions, mirroring the sibling negative/fractional case) |
| **—** | **Deferred / post-1.0 / owner** | see [that section](#deferred--post-10--owner-off-the-active-board) | `[blocked]`/`[dropped]` | — | prerendering, Edamam, theming, brand-orange, DB relocation, ideas |

---

## Parallelism rules

1. **One worktree per chokepoint file.** The rows marked **⚠ lane** (C1 AddRecipe, C3 SingleRecipe) and the
   **SCSS loner** (C5 `helpers.scss`) may each have only one worktree in flight — mirrors the sweeps' "one
   `2-scss` lane at a time." Their *internal* items are done sequentially inside that one worktree.
2. **The SCSS token file (`helpers.scss`) is the global chokepoint.** Only **C5** touches it now, but if any
   future token track spins up, it shares this lane. One SCSS-token worktree at a time, always.
3. **Server route files don't overlap across S-tracks — but each S-track owns its file exclusively.** S1/S2/S3
   are disjoint (`recipes.js`/`auth.js`/`reviews.js`) so they parallelize freely; **I3 must wait for S1** to
   merge (both edit `recipes.js`) then rebase.
4. **`AddRecipe.tsx` is contended between F1 and C1/R1.** F1 (TimeInput bug) is a small surgical fix but edits
   `AddRecipe.tsx` (2 lines) + `TimeInput.tsx`. Either ship F1 **first and standalone** and rebase the AddRecipe
   lane onto it, or fold F1 in as the AddRecipe lane's first commit. Don't run F1 and C1 in separate worktrees
   simultaneously.
5. **Decide refactor-vs-smalls before spending on C1/F6.** R1 (create-recipe refactor) subsumes the whole C1
   cluster; R2 (account refactor) subsumes F6 and overlaps C2's account-route work. If the refactors are
   imminent, skip the small polish and let the refactor absorb them; if the refactors are far off, ship the
   smalls now — but don't do both.
6. **JSON-LD escaping (C3) and social prerendering (deferred) ship together.** The `</script>` escaping is
   *latent* (harmless in today's CSR) but becomes a real injection vector the moment SSR/prerender lands. If
   prerendering gets scheduled, escaping is no longer optional — pull it into that PR.
7. **Concurrency budget ≈ 2–4 worktrees** for one reviewer. A clean kickoff today: **S1 + S2 + S3** (three
   disjoint server files) or **F2 + F3 + F4 + F5** (four disjoint isolated frontend files).
8. **Wave 6 N-tracks are mutually disjoint — any subset parallelizes.** Two seams to respect: **(a)** N2's
   `src/types.ts` is app-shared, but the change is an additive union member (merge-trivial; still rebase
   before PR); **(b)** N4's reviewer-name link lives in `RecipeReview.tsx`, which the **RELEASE_PLAN §D
   Ratings & Reviews overhaul** will rewrite — if that dedicated session is imminent, N4 ships only the
   author-byline link + pill check and §D absorbs the reviewer link (and the reviewer-avatar fold-in). N1 is
   investigate-first (no code until the backfill run + parfait spot-check attribute the bad data); N7's env
   half is owner-only.

**A clean parallel kickoff today (Wave 6):** **N3 + N4 + N5 + N6** in four worktrees — fully disjoint
domains (auth pages / SingleRecipe / polish smalls / server+admin). **N2** slots in as a fifth if wanted
(rebase-friendly). Run **N1**'s investigation solo in the main checkout (it's a dev-DB script run + data
spot-check, not a code lane yet), and hand **N7**'s env change to the owner. *(The original Wave 1–5 kickoff
note is retired — that board is drained.)*

---

## The waves

### Wave 1 — Server correctness & security tail (run now, ~3–4 parallel worktrees)
The security-sweep tail plus two correctness bugs, all in `server/`. Disjoint route files → parallelize. All are
small, verified-still-present hardening changes with existing Jest coverage to extend.
- **S1** `recipes.js` — make `save` an atomic array-condition update (kill the TOCTOU double-count, same shape
  as the already-fixed `madeRecipe`); add numeric type+range clamps + per-element caps in `recipeLimits.js`.
- **S2** `auth.js` — hydrate `exportMyData` saved recipes into full bodies; add `profileWriteLimiter` to
  `updatePrivacy`; make the `deleteAccount` recompute non-silent (alert/retry, not just `console.error`).
- **S3** `reviews.js` — count Load-More *after* the visibility filter (or `$lookup`-exclude hidden before the
  count); resolve username→userId in the admin takedown match.
- **S4** rate-limit breadth — per-uid limiter on `POST /reports`; `profileWriteLimiter` on `acknowledgeAchievements`.
- **S5** asyncHandler consistency — wrap `nutrition.js`/`ingredients.js` like every other route.
- **S6** rating-aggregate ops — the one-pass `recomputeRecipeRating` reconciliation script + the post-6-phase DB check.
- **S7** `firebase-admin@14` — breaking major; isolate in its own worktree with a full server regression pass.

### Wave 2 — Frontend isolated quick wins (parallel, disjoint files)
One-file fixes that collide with nothing. Grab any free window.
- **F1** the TimeInput hydration NaN bug (highest-value here — looks like data loss on edit/draft-resume; see rule 4).
- **F2** `useMemo` the AuthContext value · **F3** `useCallback` the Saved-tab refresh · **F4** drop the
  change-password subhead · **F5** the three housekeeping one-liners · **F6** account-nav polish (or defer to R2).

### Wave 3 — Frontend chokepoint lanes (lanes parallel; each internally serial)
The multi-item clusters that share a file. Each lane is one worktree; the lanes' domains are disjoint so they run
alongside each other and Wave 1/2.
- **C1** the AddRecipe cluster (⚠ subsumed by R1 — resolve rule 5 first).
- **C2** route-constant single-sourcing (the two "hardcoded route string" items collapse into one extraction).
- **C3** SingleRecipe: reserve the controls-block height (CLS) + escape the JSON-LD; hero `srcset` waits for I1.
- **C4** SearchRecipesInput: fix the footer-label debounce + add press-`/` focus.
- **C5** focus-ring token group (the SCSS loner) — also reconcile the "remaining hardcoded values" backlog item,
  now essentially just focus rings.

### Wave 4 — Image pipeline & scalability (structural; needs an infra call)
Bigger, deferred-until-needed work.
- **I1** the Storage resize/`srcset` pipeline (the biggest remaining mobile-LCP lever after code-splitting) —
  unblocks C3's and RecipeCard's `srcset`.
- **I2** uid-key recipe images + owner-scoped `storage.rules` (pairs with I1; plan the migration of existing objects).
- **I3** the autocomplete fuzzy-fallback title index (after S1; low urgency at today's catalog size).

### Wave 5 — Big refactors & conventions (owner-scoped; serialize)
- **R0** write the Claude code/architecture standard **first**, so **R1** (create-recipe) and **R2** (account)
  refactors follow it. R1 absorbs C1; R2 absorbs F6 and overlaps C2.

### Wave 6 — 2026-07-08 note triage (N-tracks; all lanes disjoint)
The survivors of Jesse's Obsidian-note triage (item write-ups in `BACKLOG.md`, tagged *(triaged 2026-07-08)*).
Deliberately cut so every lane owns a disjoint file surface — see rule 8 for the two seams.
- **N1** price-data quality — the "$10 parfait". ✅ **Closed as resolved** — root cause was a stale v1
  gram-estimate on one dev recipe (not a parse/division bug); the defensive fix shipped in N6 [#255]. The
  re-enrich backfill (option A) is proxy/prod-ops-gated and re-filable as a fresh owner task. See status log.
- **N2** the `incorrect_info` report reason — one additive value across `types.ts` / `ReportControl` /
  `reports.js`, ideally gated to recipe targets.
- **N3** auth-page home links — `<Link to='/'>` around the brand mark on Login + Signup.
- **N4** SingleRecipe lane ⚠ — username→profile links (byline + reviewer name) + the servings-pill
  spacing/glyph screenshot check. Reviewer-name half yields to §D if that session is imminent (rule 8b).
- **N5** polish sweep — the skip-link overscroll fix (the one confirmed bug here), RecipeNotFound
  copy/search emphasis (owner voice), /recipes search-button offset, footer bug-button decision.
- **N6** ingredient-miss telemetry — persist enrichment misses + a read-only admin list.
- **N7** ops — `FIREBASE_STORAGE_BUCKET` in prod+dev envs (owner) + the empty-env early-return.

### Wave 7 — 2026-07-09 overnight lanes (disjoint from the §D reviews-overhaul stack)

Boarded while the §D Ratings & Reviews overhaul runs in its own worktree (PRs
[#266](https://github.com/jclind/prepify/pull/266) server + [#267](https://github.com/jclind/prepify/pull/267)
frontend, stacked). Several otherwise-ready backlog items were **deliberately skipped** because they'd conflict
with that stack's file surface: the `createdAt` server-stamp (`routes/recipes.js` + its tests), the
`RecipeCardType` typing cleanup (`src/types.ts` + `src/api/recipes.ts`), the orphaned-image-on-failed-create fix
(`src/api/recipes.ts`), and the server-Jest-flakiness structural fix (test files/mocks). They're the natural
Wave 8 once §D lands.

- **W1** Phase 5-D migration script — the one genuinely large open dev task: a read-first, transactional
  `--apply` ops script (posture of `reconcileRatingAggregates.js`) that re-inserts each legacy string-`_id`
  recipe under a native `ObjectId` and repoints every foreign ref (`ratings.recipeId`, `reports.recipeId`,
  `userRecipeData` saved/made lists), with Jest coverage. Retires the `recipeIdQuery.js` shim once the owner
  runs it against prod.

  > **[Reconciled 2026-08-27]:** Stale: "retires the shim once the owner runs it against prod". Truth: the
  > owner ran the prod `--apply` on 2026-07-12 and the shim was never retired; `server/util/recipeIdQuery.js`
  > still exists, imported by 14 files under `server/` including `routes/recipes.js` and `routes/reviews.js`.
  > The August 2026 restore rebuilt prod empty, so no legacy string ids exist anywhere and retiring the shim
  > is now dead-code cleanup. Checked: `git grep -l recipeIdQuery server/`,
  > `docs/evidence/CUTOVER_RUN_2026-07-11.md:38-40,84`.
- **W2** AddRecipe a11y wiring — the two open a11y follow-ups from `ADD_RECIPE_UX_AUDIT.md` (only
  `RecipeFormTextArea` is wired today).
- **W3** housekeeping smalls — the two remaining low-risk tech-debt one-liners, bundled F5-style.

### Wave 8 — §D-collision tail (integrity + cleanup)

The four items deliberately skipped from Wave 7 because they'd have collided with the §D reviews-overhaul
stack's file surface (`routes/recipes.js`, the server test files, `src/types.ts`, `src/api/recipes.ts`). §D
landed 2026-07-09, so their ownership is released and they're boarded here.

- **X1** `createdAt` server-stamp — ✅ **landed** ([#272](https://github.com/jclind/prepify/pull/272)). Moved
  `createdAt`/`editedAt` from client-supplied to server-stamped on create so a forged/skewed client clock can't
  dictate a recipe's Newest-sort position; folded in the client-payload cleanup (stop sending the server-seeded
  rating/counters). See status log.
- **X2** `RecipeCardType` typing cleanup — tighten the card-shape typing (`src/types.ts` + `src/api/recipes.ts`).
- **X3** orphaned-image-on-failed-create — when `POST /addRecipe` fails after the image upload, the uploaded
  Storage object leaks; delete it on the failure path (`src/api/recipes.ts`). Overlaps X2's file surface —
  serialize the two or run them in one lane.
- **X4** server-Jest flakiness — the intermittent server-suite failures; a structural fix in the test
  files/mocks/setup. Disjoint from X1–X3.

---

### Wave 9 — 2026-07-09 bug-hunt tail (boarded 2026-07-10)

The un-fixed survivors of the [2026-07-09 multi-agent bug hunt](./sweeps/BUG_HUNT_2026-07-09.md). The
clear-cut findings and the gamification/count-drift cluster shipped in
[#279](https://github.com/jclind/prepify/pull/279); the items below are the ones left as follow-ups
(bigger than a clear-cut fix, or a small drift noted while fixing L8/L9). The documented **won't-fix**
findings (L1, L5, L6, A1, L2 — known DRIFT / accepted design per `API_CONTRACT.md` +
`DATA_INTEGRITY_AUDIT.md`) are **not** boarded. Lanes are mostly disjoint; two carry a `#279` dependency.

- **B1** AddRecipe enrichment/draft safety ⚠ lane — **M3** (a submit while a row's enrichment is in
  flight persists `ingredientData:null` + an understated `servingPrice` forever) and **D3** (content
  entered before a title is never autosaved). Both live in `useRecipeForm.ts` / `useDraftAutosave.ts`,
  so serialize into one lane; rebase onto #279 (which touched `useRecipeForm.ts`).
- **B2** pagination re-append dedup — **M8** (`usePaginatedLoadMore` re-appends the observed page on a
  focus refetch → duplicate cards + inflated `isMore`). Isolated file; distinct from the #274 error/empty fix.
- **B3** ingredient parse limiter + FE `RATE_LIMITED` — **I1** (the 30/min limiter is below the
  50-ingredient cap and the client never branches on the 429 code, so large-recipe entry silently drops
  price/image and understates the stored price).
- **B4** quantity display — **I2** (`closestFraction` never rounds up past 7/8, distorting amounts) +
  **I3** (ingredient ranges like "2-3 cups" are flattened to the low end everywhere). One rendering lane.
- **B5** draft PUT concurrency guard — **D2** (full-document `$set` with no version precondition →
  two-tab edits silently clobber). Isolated.
- **B6** account-counts badge parity — the recipes/ratings account-tab badges still use raw counts and
  can read higher than their filtered tab lists (same class as the L8/L9 saved-badge drift). Small;
  **land after #279**, which rewrites `accountCounts.js` and adds the `saved` filter this mirrors.

### Wave 10 — Wave-9 review tail + test-quality audit (boarded 2026-07-10)

The follow-ups filed during Wave 9's local reviews (off #281/#282) plus the open test-quality-audit
findings. All eight lanes are file-disjoint (V6/V7/V8 all live under `src/pages/AddRecipe/**` but touch
distinct files — fine in parallel, but rebase before merge). Dispatched in two batches from an
orchestrating session running one subagent per lane in its own worktree:

- **Batch one** (small/mechanical, dispatched at boarding): **V2** reports pagination guard ·
  **V3** draft-cap TOCTOU · **V4** blocklist unicode fold · **V6** ingredient edit double-submit ·
  **V7** client contract nits.
- **Batch two** (dispatched after batch one's quality read): **V1** server `servingPrice` recompute ·
  **V5** legacy rating-type migration script · **V8** draft autosave unload flush + signed-out badge.

Not boarded: the "$10 parfait" ops half (owner/prod-gated), the W1 prod `--apply` run (owner-gated),
and the API-contract-asymmetries item (needs a design pass first — since boarded as **Wave 11 T4**:
the design pass resolved trivially to house convention, see that lane's Notes).

---

### Wave 11 — Wave-10 follow-up tail (boarded 2026-07-10)

The small siblings and type-safety follow-ups filed during Wave 10's lane reviews, plus the
API-contract-asymmetries item whose "design pass" blocker dissolved on inspection: the only real
decision (403 vs 404 for "nothing of yours to delete") is already answered by the `drafts.js`
convention (404 = no such doc; 403 reserved for exists-but-not-yours), and the item's second bullet
(`GET /api/reports` unclamped pagination) was independently fixed by V2 [#289](https://github.com/jclind/prepify/pull/289)
before this wave boarded. Same orchestrated pattern as Wave 10 (one subagent per lane in its own
worktree, orchestrator-only merges):

- **Batch one** (disjoint, dispatched at boarding): **T1** InstructionItem double-submit ·
  **T2** collections cap TOCTOU · **T4** API delete-status + 429-shape normalization.
- **Batch two** (after T1 merges — T3 touches `FormInput`, whose consumers include T1's file):
  **T3** `FormInput` `setVal` type-safety pass.

Not boarded: the `addReview` numeric `reviewCreatedAt` write-path flip — **deliberately held**, it
must ship together with the owner's prod `normalizeRatingTypes.js --apply` as one cutover step (see
the V5 row's sequencing warning); and the admin API-contract projection asymmetries beyond the two
T4 normalizations (nothing else filed).

> **[Reconciled 2026-08-27]:** Stale: the numeric flip is "deliberately held" for a cutover that had not
> happened. Truth: the cutover ran 2026-07-11/12, #303 merged as `3e3feda` in the same run as the prod
> `normalizeRatingTypes.js --apply`, and the New sort has been single-typed numeric since. Checked:
> `gh pr view 303`, `docs/evidence/CUTOVER_RUN_2026-07-11.md:58`. The Wave 12 "Not boarded" note below
> repeats this stale status.

### Wave 12 — Wave-11 follow-up tail (boarded 2026-07-10)

The three seeds filed off Wave 11's lane reviews. Same orchestrated pattern (one subagent per lane
in its own worktree, orchestrator-only merges); all three dispatched at boarding — U1 is
server-only, and while U2/U3 could brush the same frontend test files, U3 is read-only until its
findings are reviewed, so the second to merge simply rebases:

- **U1** `POST /collections` per-uid rate limiter — mechanical mirror of the sibling write-route
  `makeUserLimiter` mounts, plus a `NODE_ENV`-flip limiter test.
- **U2** typecheck the tests — include `src/test` in the typecheck (or a `tsconfig.tests.json`
  wired into CI's Static job) and clean up what surfaces. **Scope-gated:** the tsc error count is
  unknown until it runs, so the agent reports the count before fixing and pauses for an
  orchestrator scope call (fix-forward vs suppress-and-file per file) past ~25 errors or anything
  that isn't a typing-only change. **Merge gate: the diff must stay typing-only** — no runtime
  behavior changes hidden in test rewrites.
- **U3** compound-input sweep — one-pass audit for other components hiding TimeInput's pre-#298
  child-feeds-numeric-object shape; findings come back to the orchestrator before any fix.

Not boarded: unchanged from Wave 11 (the `addReview` numeric flip stays coupled to the owner's V5
prod cutover; W1/I1/I2 ops runs stay owner-gated).

---

### Wave 13 — Wave-12 follow-up tail (boarded 2026-07-11)

The final two code seeds filed off Wave 12's lanes (the third seed, collection-name moderation,
closed won't-fix by owner decision 2026-07-11 — owner-private visibility). Same orchestrated
pattern (one subagent per lane in its own worktree, agents stop at PR-open, orchestrator-only
merges/flips/ticks); the lanes are fully disjoint (server route+middleware vs one frontend test
file), so both dispatch at boarding:

- **F1** `drafts.js` per-uid rate limiter — **POST-only by pre-made design call**: a new
  `makeUserLimiter()` instance (30/min default) on `POST /drafts` after `verifyToken →
  requireActive`, mirroring [#299](https://github.com/jclind/prepify/pull/299)'s
  limit-resource-creating-writes philosophy. `PUT /drafts/:id` stays UNLIMITED with an in-code
  comment: it's the 1.5s-debounce autosave path (~40 legitimate writes/min while typing) and
  [#294](https://github.com/jclind/prepify/pull/294)'s keepalive unload flush must never be the
  request that eats a 429; PUT damage is bounded to rewriting the user's own docs under V3's
  25-doc cap. Test mirrors `collectionsLimiter.test.js` (`NODE_ENV` flip, `finally` restore);
  `writeLimiter.wiring` distinct-instance count goes 4→5. API_CONTRACT.md updated by the
  orchestrator at merge close-out (flag-don't-edit).
- **F2** modernize the numeric-0 servings case in `recipeFormValidation.test.ts` — rewrite
  against reachable string inputs (`''` → `'Servings amount is required'`, `'0'` → the
  whole-number message) and drop the commented `@ts-expect-error` (an unused suppression errors
  under `tsconfig.tests.json`, so tsc forces this). A deliberate assertion modernization — the
  filed follow-up [#300](https://github.com/jclind/prepify/pull/300)'s typing-only gate
  explicitly deferred. Vitest totals may shift only by this test's own assertions.

Not boarded: unchanged (the `addReview` numeric flip stays coupled to the owner's V5 prod
cutover; W1/I1/I2 ops runs stay owner-gated; branches
`worktree-feat+moderation-pr-c-ratelimiter` and `feat/legal-pages` await owner disposition).

> **[Reconciled 2026-08-27]:** Stale: the flip and the W1/I1/I2 ops are still pending. Truth: the cutover
> executed them 2026-07-12 and the August restore voided the data half, see the Wave 11 note above. The
> branch half is still true: both branches remain on origin today. Checked:
> `gh api repos/jclind/prepify/branches`.

---

## Deferred / post-1.0 / owner (off the active board)

Verified-present but intentionally not scheduled — decisions, post-1.0, or owner-owned:

- **Social link-preview prerendering** — release §C decision (CSR-SPA limitation; crawlers see the generic card).
  **Gates JSON-LD escaping (C3)** — ship them together (rule 6).

  > **[Reconciled 2026-08-27]:** Stale: the escaping half still gates on the prerendering PR. Truth: C3
  > shipped the escape in #243; `serializeRecipeJsonLd()` in `src/pages/SingleRecipe/buildRecipeJsonLd.ts`
  > escapes every `<` as `u003c`, so rule 6's "pull it into that PR" is already done. Only the prerendering
  > decision is open. Checked: `src/pages/SingleRecipe/buildRecipeJsonLd.ts`, `src/test/buildRecipeJsonLd.test.ts`.
- **Colour tokens → CSS custom properties** — post-1.0 theming; blocked on the brand-orange decision.
- **Migrate off Edamam (nutrition)** — post-1.0; now an isolated server-only swap behind `POST /api/nutrition/details`.
- **`@jclind/ingredient-parser` data relocation** — post-1.0 ops; folds into the prod Mongo split (relocate, don't delete).

  > **[Reconciled 2026-08-27]:** Stale premise: the parser cache still sits on the shared cluster waiting to
  > be relocated. Truth: the old shared `Cluster0` was terminated in the August 2026 outage and the
  > `@jclind/ingredient-parser` cache went with it. There is nothing left to relocate, only a rebuild if the
  > parser ever needs its cache back. Checked: `docs/evidence/CUTOVER_RUN_2026-07-11.md:74-77`.
- **Brand-orange contrast / recolor + collapse remaining brand shades** — owner-owned (a11y sweep reverted
  `$primary-accessible` to vivid `#ff5722`). *Note: the shade literals this item wanted to dedupe are now
  **STALE in source** — see below.*
- **Ideas needing a decision** — friend system · AI-search paid membership · fridge/freezer-life fields — all post-1.0.
- **Reviewer avatars on review cards** — *(2026-07-08 triage)* deliberately **not** an N-track: it folds into
  the **RELEASE_PLAN §D Ratings & Reviews overhaul** (blocker), whose scope already owns `RecipeReview.tsx` +
  `reviews.js`. Write-up in BACKLOG Features.

  > **[Reconciled 2026-08-27]:** Stale: avatars are deferred into a still-future §D. Truth: §D landed
  > 2026-07-09 and shipped them; review cards render `UserAvatar`, the photo-plus-DefaultAvatar component
  > added in `ef4e851`, now at
  > `src/pages/SingleRecipe/DataSections/RatingsAndReviews/Reviews/RecipeReview.tsx:5,31`. Checked:
  > `git log --diff-filter=A -- src/Components/UserAvatar/UserAvatar.tsx` shows `ef4e851` 2026-07-09.
- **Avatar customizer on the profile page** — *(2026-07-08 triage)* post-1.0 personalization idea, captured in
  `FEATURE_IDEAS.md` (builds on the existing upload flow + `DefaultAvatar`; a preset/color or XP-frame picker
  persisting a style descriptor).
- **`numTimesSaved` counter ↔ save-list cross-collection atomicity** — *filed while reviewing S1.* Save/unsave/made
  each write the user's list (`userRecipeData`) and the recipe's tally (`recipes.numTimesSaved`/`numTimesMade`) as
  **two separate `updateOne`s with no transaction**, so a crash/failure between them drifts the counter (list says
  saved, tally not bumped, or vice-versa on unsave). S1 fixed the *concurrency* double-count within each write, but
  not this cross-collection seam. **Low severity** (a soft popularity counter used only for the `popular` sort, ±1
  drift, self-heals on the `$max`-floored unsave), and a real fix needs a **multi-document transaction** (client
  session + `withTransaction`, requires the replica-set deployment) — hence an infra/design call, not a quick patch.

---

## Stale reconciliations — update BACKLOG.md

Found STALE in the 2026-07-03 verification pass; recommend ticking/annotating in [`BACKLOG.md`](./BACKLOG.md):

- **CI actions pinned to Node 20** → **STALE.** `.github/workflows/test.yml` already sets `node-version: 24`
  everywhere + `FORCE_JAVASCRIPT_ACTIONS_TO_NODE24: true` (line 17). The runtime concern is already handled;
  `checkout@v4`/`setup-node@v4` still run, but on Node 24. Close, or narrow to "bump action majors for hygiene."

  > **[Reconciled 2026-08-27]:** Stale: `checkout@v4`/`setup-node@v4` "still run". Truth: W3, PR #270, bumped
  > both to v5 on all uses and removed `FORCE_JAVASCRIPT_ACTIONS_TO_NODE24`;
  > `.github/workflows/test.yml:30-31` and every other use are v5 today. Checked: grep for
  > `FORCE_JAVASCRIPT_ACTIONS` over `.github/workflows/` returns nothing.
- **Collapse remaining brand shades** (`#f4501e`/`#a52f0a`/`#006065`) → **STALE in source.** Zero matches across
  `src/**/*.scss`/`.ts`/`.tsx`; they survive only in docs. The dedupe is effectively done — reconcile the sub-item.
- **`reorder` util untested** → **STALE.** It *is* tested (`src/test/IngredientListReorder.test.tsx` has a
  `describe('reorder util')` block). Drop `reorder` from the untested-utils list; `updateIngredients` + the small
  formatters remain genuinely untested.

Detail-drift (still VALID, just corrected):
- **`save` TOCTOU** lines are now `recipes.js:778-801` (was `760-773`).
- **Saved-tab memo** is a named `refreshAfterMutation` (`SavedRecipes.tsx:133-136`), not an inline `() => {}` —
  still un-`useCallback`'d, so still valid.
- **`any` escape hatches** are now ~8 (not ~23); `ReviewFilters` is gone and the select-styles `any`s live in the
  extracted `src/pages/AddRecipe/recipeSelectStyles.ts`.

---

## Status log

Append-only; newest at the bottom. Mirror each merge into the item's box in [`BACKLOG.md`](./BACKLOG.md).

- **2026-07-03** — Roadmap created. All 39 open BACKLOG items verified against the tree (5 parallel verification
  agents); 3 pulled as STALE, the rest placed on Waves 1–5. No tracks started yet.
- **2026-07-03** — **S1** implemented in `worktree-feat+recipes-write-safety`: atomic conditional `save` (kills the
  `numTimesSaved` double-count TOCTOU) + numeric/per-ingredient bounds in `validateRecipeBounds`. Local code review
  extended the atomic fix to the symmetric **unsave** TOCTOU (`DELETE /recipes/:id/save` was still read-then-write).
  Two follow-ups filed off-board: the cross-collection counter-atomicity seam (see Deferred, needs a txn), and
  wiring the client `INGREDIENT_MAX_LENGTH` guard into `IngredientsInput` (done in-lane). Verified via the running
  API + full test gates; not yet PR'd.
- **2026-07-04** — **S1 merged** ([#228](https://github.com/jclind/prepify/pull/228), CI green) into `development`;
  worktree torn down. First Wave-1 track done — **I3** (autocomplete title index) is now unblocked.
- **2026-07-04** — **S4 claimed** (`worktree-feat+s4-rate-limit-breadth`). Claim recorded directly on
  `development` (not on the lane branch) so concurrent sessions see the lane taken — the fix for the trap that
  left **S2**/**S3** looking `[ ]` on `development` while their claims sat on their own branches. Scope: per-uid
  limiter on `POST /reports` (currently `verifyToken, requireActive` only) + `profileWriteLimiter` on
  `POST /acknowledgeAchievements` (currently `verifyToken` only). Worktree not yet created.
- **2026-07-05** — **S2 merged** ([#229](https://github.com/jclind/prepify/pull/229), CI green) into `development`;
  worktree torn down. `exportMyData` saved recipes hydrated to full bodies via `publicRecipeProjection`;
  `profileWriteLimiter` on `updatePrivacy`; `deleteAccount` rating recompute made non-silent (`recomputeWithRetry`).
  Two follow-ups filed off this lane's review, **not** fixed here: the `exportMyData` *own*-recipes/drafts admin-stamp
  leak (unprojected owner export — BACKLOG.md, low) and the `acknowledgeAchievements` limiter (the other half of the
  two-writes item — folded into **S4**). Second Wave-1 track done; the recompute still pairs with **S6**.
- **2026-07-04** — **S3** implemented in `worktree-feat+s3-reviews-correctness`. (1) `getSingleUserReviews`
  Load-More count: the `returnRecipeData=true` path filtered soft-hidden-recipe ratings *after* paging/counting,
  so `totalCount` counted rows the list never returns and the client's "loaded < totalCount" never settled →
  moved the recipe-visibility join **into** the query as a `$lookup`+`$match`+`$facet` aggregation so page and
  count both run over the visible set (`$toString` join spans the ObjectId/string `_id` duality; hidden-status
  list single-sourced off `RECIPE_VISIBLE`). (2) admin takedown matched the rating by its **denormalized**
  `username` (stale after a rename → takedown 404s, content stays up); now resolves handle→uid (the
  `getSingleUserReviews`/unique-index lookup) and matches `{ userId, recipeId }`, stamping audit/notify with the
  author's *current* canonical handle. Extended Jest: rename-resilient takedown, unknown-handle 404, and
  totalCount==returnable on both `getSingleUserReviews` paths; updated 3 existing takedown tests to seed a
  resolvable `usernames` doc + `userId`. Server suite green (the lone `ingredients.test.js` timeout is a
  pre-existing proxy-flake, passes in isolation). **Out-of-lane sibling filed:** the moderation-queue preview in
  `reports.js:188` fetches the review snapshot by the same stale `{ username, recipeId }` — belongs to **S4**
  (owns `reports.js`); a renamed author shows a blank preview there until fixed. Not yet PR'd.
- **2026-07-05** — **S3** runtime-verified (live API on dev Firebase/Mongo, both fixes driven end-to-end incl.
  the newest-page-all-hidden killer case + case-insensitive/rename-resilient takedown; artifacts cleaned up) and
  code-reviewed (2 non-blocking notes: unindexed correlated `$lookup` scans `recipes` per rating — bounded by a
  user's rating count, correctness requires it; aggregation reaches into `RECIPE_VISIBLE.status.$nin` vs
  spreading the whole predicate → drift risk if it grows). PR opened → `[P]`.
- **2026-07-05** — **S3 merged** ([#231](https://github.com/jclind/prepify/pull/231), CI green — Backend/Frontend/
  E2e/Fallow all pass) into `development`; worktree torn down. Rebased onto `development` before merge to clear a
  `BACKLOG_ROADMAP.md` chokepoint conflict (S2 had landed since the fork point) — that conflict had left the PR
  `DIRTY`, which silently suppressed the `pull_request` CI workflow until the rebase cleared it; `reviews.js`
  itself never conflicted (S3-exclusive file). Third Wave-1 correctness track done. **Out-of-lane sibling still
  open:** `reports.js:188`'s moderation-queue preview fetches the review snapshot by the same stale
  `{ username, recipeId }` — belongs to **S4** (owns `reports.js`).
- **2026-07-05** — **S5 claimed** (`worktree-feat+s5-asynchandler-consistency`). Claim recorded directly on
  `development` (same convention as S4) so concurrent sessions see the lane taken. Scope: wrap the two remaining
  bare-async routes — `POST /details` (`nutrition.js:20`) and `POST /parse` (`ingredients.js:52`) — in the shared
  `asyncHandler` wrapper like every other route. Verified both are still bare-async and `development` is in sync
  with origin (0/0) before claiming. **Heads-up for the lane:** the orphan, non-board branch
  `worktree-feat+moderation-pr-c-ratelimiter` (unmerged, no worktree) also edits `ingredients.js` (rate-limiter
  rework) — if it ever lands, this lane rebases; disjoint change (handler wrapping vs limiter wiring), low
  collision. Worktree not yet created.
- **2026-07-05** — **S5** implemented in `worktree-feat+s5-asynchandler-consistency`: wrapped the two remaining
  bare-async routes (`POST /details` in `nutrition.js`, `POST /parse` in `ingredients.js`) in the shared
  `asyncHandler` — the last handlers missing the "every handler is wrapped" invariant, so a rejection outside
  their inner try/catch had no `next(err)` path. Each route's intentional soft-fail try/catch (route-specific
  log tags + graceful degradation) left intact; the wrapper is the outside-the-try safety net → **no behaviour
  change**. Server Jest 734/734 green (one unrelated `admin-recipe-curation` 401 full-suite flake, passes in
  isolation + cleared on re-run); both routes runtime-verified (401 unauth = route resolves). PR
  [#232](https://github.com/jclind/prepify/pull/232) opened → `[P]`.
- **2026-07-06** — **S4 merged** ([#230](https://github.com/jclind/prepify/pull/230), CI green — Backend/Frontend/
  E2e/Fallow/GitGuardian all pass) into `development`; worktree torn down. Per-uid `reportLimiter` (10/min,
  independent bucket) on `POST /reports` — bounds report *breadth* (distinct targets), which the existing
  one-open-report-per-target rule didn't cap; `profileWriteLimiter` on `POST /acknowledgeAchievements`, closing
  the other half of the two-writes item. Rate limiters runtime-verified against the live dev API (per-uid 429
  isolation confirmed). **Folded in the out-of-lane sibling** flagged from S3: `reports.js`'s moderation-queue
  review preview now matches the reported author by the stable `reportedUid` (snapshotted at report creation),
  falling back to the stored handle only for legacy reports with no `reportedUid` — so a renamed author's review
  preview no longer blanks. Kept as a distinct commit; regression test added (Jest 733 green). Fourth Wave-1
  track done. **Still filed, not fixed:** the `exportMyData` own-recipes admin-stamp leak (BACKLOG.md, low).
- **2026-07-06** — **S6 claimed** (`worktree-feat+s6-rating-aggregate-ops`). Claim recorded directly on
  `development` (same convention as S4/S5) so concurrent sessions see the lane taken. Scope: the two open
  rating-aggregate ops items — (1) a one-off catalog-wide reconciliation script alongside `server/scripts/`
  that loops every recipe and runs `recomputeRecipeRating(db, recipeId)` (`server/util/recipeRating.js`) to
  heal stored `recipes.rating` aggregates that drifted from legacy/pre-recompute data (BACKLOG.md:605); and
  (2) the post-6-phase-refactor DB check (BACKLOG.md:691). Pairs with the merged S2 `deleteAccount` recompute.
  Verified no in-flight S6 work exists (no branch, no `server/scripts/` reconciliation file) and only S5 is
  live before claiming. Worktree not yet created.
- **2026-07-06** — **S5 merged** ([#232](https://github.com/jclind/prepify/pull/232), CI green — Backend/Frontend/
  E2e/Fallow/GitGuardian all pass) into `development`; worktree torn down. Wrapped the two remaining bare-async
  routes — `POST /details` (`nutrition.js`) and `POST /parse` (`ingredients.js`) — in the shared `asyncHandler`,
  the last handlers missing the "every handler is wrapped" invariant (a rejection outside their inner try/catch
  previously had no `next(err)` path and could hang the request). Each route's intentional soft-fail try/catch
  (route-specific log tags + graceful degradation to `null`/generic-500) left intact; the wrapper is purely the
  outside-the-try safety net → **no behaviour change**. Verified via server Jest (734/734, one unrelated
  `admin-recipe-curation` 401 full-suite flake that passes in isolation) + live 401-unauth routing on both
  routes. Fifth Wave-1 track done; only **S6** (in flight) and **S7** remain open in Wave 1. No follow-ups filed.
- **2026-07-06** — **S7 claimed** (`worktree-feat+s7-firebase-admin-14`). Claim recorded directly on
  `development` (same convention as S4/S5/S6) so concurrent sessions see the lane taken. Scope: bump
  `server/` `firebase-admin` `^13.8.0` → `@14` (breaking major) to clear the 8 moderate transitive CVEs;
  audit the changelog/migration notes against our actual Admin SDK surface (auth token verification in
  `server/middleware/`, user deletion in `auth.js`, any storage/app init), then run the **full server
  regression pass** the board mandates — server Jest suite + live dev-API smoke of the auth-verification
  path. Solo lane per rule: breaking major isolated in its own worktree; touches only `server/package.json`
  + lockfile (+ any call-site fallout), no collision with the in-flight S6 (`server/scripts/`). Verified
  `development` in sync with origin (0/0) and installed version 13.10.0 before claiming. Worktree not yet
  created.
- **2026-07-06** — **S6** implemented in `worktree-feat+s6-rating-aggregate-ops` → PR
  [#233](https://github.com/jclind/prepify/pull/233) opened (`[P]`). Both open rating-aggregate ops items
  shipped as read-first ops scripts under `server/scripts/` (dry-run/report by default, modeled on the
  existing backfills): (1) `reconcileRatingAggregates.js` loops every recipe, computes the true aggregate
  from its visible `ratings` docs via the canonical util, reports drift, and `--apply` heals each drifted
  recipe through `recomputeRecipeRating` (idempotent); (2) `checkMigrationState.js` — READ-ONLY post-6-phase
  DB check counting records still pending each shipped migration (Phase 5-D string `_id`, `ratings.userId` /
  `reports.reportedUid` backfills, the `rating` aggregate field), naming the fix script for any found and
  exiting `2` when pending (a pre-cutover gate). To let the dry-run diff without writing, split the pure read
  half out of `recomputeRecipeRating` into **`computeRecipeRating`** (delegates then persists — no behaviour
  change); added `recipeRating.test.js` pinning the read-only contract + moderation/numeric filter rules.
  Verified against the **dev** DB: reconciliation caught + healed a real drift (recipe stored `rateCount 2`
  with only 1 visible rating), idempotent on re-run; the migration check surfaced dev's pending 5-D `_id`
  (8) + `userId` (1) records. Server Jest **741/741** (the lone `reports.js` rate-limit full-suite flake
  passes in isolation + cleared on re-run). The actual **prod ops run** (`--apply` against prod Mongo) stays
  owner-gated for the cutover — the scripts are the deliverable; the run is separate. Sixth Wave-1 track PR'd.
- **2026-07-06** — **S7** implemented in `worktree-feat+s7-firebase-admin-14`: `firebase-admin` `^13.8.0` →
  `^14.1.0`. The breaking change bit exactly where expected — v14 **removes the legacy namespaced API**
  (`require('firebase-admin')` no longer exposes `admin.auth()`/`admin.storage()`/`admin.credential`/
  `admin.apps`) — so all 8 production call sites moved to the modular entries (`firebase-admin/app`'s
  `initializeApp`/`getApps`/`cert`; `getAuth()`; `getStorage()`), and the Jest mock became a shared-state
  root (`__mocks__/firebase-admin.js`, all `__` handles unchanged → 14 suites untouched) + submodule mocks
  (`__mocks__/firebase-admin/{app,auth,storage}.js`); `reviews`/`security` suites now swap the auth instance
  via the `getAuth` mock fn instead of the `admin.auth` factory. **Audit: 9 moderate → 0** — the bump clears
  the Firestore chain; `overrides.uuid ^11.1.1` clears the `@google-cloud/storage@7.21.0` chain (no fixed
  storage release exists yet — drop the override when one ships); `npm audit fix` bumped dev-only `js-yaml`.
  `@google-cloud/storage` pinned as an explicit direct dep (v14 demoted it to optional; `firebaseStorage.js`
  uses it). Node floor ≥22 satisfied (repo pins 24). Full regression per the lane mandate: server Jest
  **737/737** (identical to the v13 baseline), live dev-Firebase smoke (v14 `createCustomToken` → real ID
  token → 200 through migrated `verifyToken`; invalid-token 401; `deleteUser` cleanup), storage chain
  load-verified under the uuid override, frontend gates green. PR
  [#234](https://github.com/jclind/prepify/pull/234) opened → `[P]`.
- **2026-07-06** — **S6 merged** ([#233](https://github.com/jclind/prepify/pull/233), merge `686829f`) → `[x]`.
  Landed the two read-first ops scripts (`reconcileRatingAggregates.js`, `checkMigrationState.js`) + the
  behaviour-preserving `computeRecipeRating` split and its `recipeRating.test.js`. Review-driven follow-up
  folded in before merge: `reconcileRatingAggregates.js` now honors `DB_NAME` (default `"prepify"`) like its
  sibling `checkMigrationState.js`, so the two scripts — meant to run back-to-back before a cutover — can't
  silently target different databases. Verified via runtime `/verify` against the **dev** DB (controlled
  inject→detect→heal→verify→cleanup loop: dry-run reads only, `--apply` heals + is idempotent, missing/empty
  `MONGO_URI` and typo'd flag both fail safe) and re-smoked the `DB_NAME` override post-fix; dev restored to
  baseline. CI green (Backend/Frontend/E2e/Fallow). The **prod ops run** (`--apply` against prod Mongo) stays
  owner-gated for the cutover — the scripts are the deliverable, the run is separate. Sixth Wave-1 track done;
  only **S7** (in flight, `[P]`) remains open in Wave 1. No follow-ups filed.
- **2026-07-06** — **F1 claimed** (`worktree-feat+f1-timeinput-nan`). Claim recorded directly on `development`
  (same convention as S4–S7) so concurrent sessions see the lane taken. Scope: the TimeInput hydration NaN bug —
  the effect in `TimeInput/TimeInput.tsx:23-27` does `Number(val)` on `val` (a `{hours, minutes} | null` object),
  which is always `NaN`, so on edit/draft-resume the prep/cook fields blank out instead of rehydrating. Fix the
  effect to read `val.hours`/`val.minutes` (+ the paired `AddRecipe.tsx:86-91,160-161` shape). **First claim on
  `AddRecipe.tsx`** — per parallelism rule 4, F1 ships first/standalone so the AddRecipe lane (C1/R1) rebases onto
  it; verified no AddRecipe worktree is in flight (only S7, server-only) and `development` is in sync with origin
  (0/0) before claiming. Worktree not yet created.
- **2026-07-06** — **S7** scope widened after a local review of PR #234: the server bump alone left the **repo
  root** on `firebase-admin ^13.9.0` (a devDependency used only by `cypress.config.ts` for E2E token minting),
  so root `npm audit` still reported the same 8 moderate advisories the lane exists to kill. Folded the
  frontend/tooling side into the same PR — root → `^14.1.0`; `cypress.config.ts` migrated to the modular API
  (v14 removed the `admin.*` namespace, so its `admin.auth().createCustomToken`/`admin.apps`/
  `admin.credential.cert` would have thrown); `overrides.uuid ^11.1.1` **scoped under `firebase-admin`** (not
  blanket — the root has a direct `uuid@^14.0.0` the frontend bundles, which a top-level override would
  downgrade and npm rejects as conflicting with a direct dep). Result: **both trees `npm audit` = 0** (server
  was 9→0, root 8→0). Also refreshed `CLAUDE.md` (the stale `if (!admin.apps.length)` note → modular API +
  the uuid-override removal condition) and annotated the auto-applied subpath mocks. Re-verified: server Jest
  737/737, frontend tsc/Vitest 553/build green, and a live dev-Firebase `createCustomToken` through the
  migrated cypress path. **Standing cleanup for a future session:** both `package.json`s carry the `uuid`
  override only because `@google-cloud/storage` has no release with a patched `uuid` yet — **remove both
  overrides once one ships** (tracked in `CLAUDE.md`).
- **2026-07-06** — **F1** implemented in `worktree-feat+f1-timeinput-nan` → PR
  [#235](https://github.com/jclind/prepify/pull/235) opened (`[P]`). The TimeInput hydration effect still treated
  `val` as a total-minutes **number** (`Number(val)`), but the prop is a `{ hours, minutes } | null` **object** —
  `Number({...})` is `NaN`, so `Number(val) !== 0` was always true and both fields were set to `NaN`, blanking
  prep/cook time on recipe edit and draft-resume (read as data loss). Fixed to read `val.minutes`/`val.hours`
  directly (a `0` component renders empty, matching `minToHrMin`'s intent). **Scope narrowed:** `AddRecipe.tsx`
  needed **no change** — its `:86-91`/`:160-161` already convert stored minutes via `minToHrMin` into the object
  shape before passing it down; the stale effect in `TimeInput` was the whole bug (board note carried the wider
  file list from before that migration). Added a `TimeInput hydration` regression block — the existing tests only
  rendered `val={null}`, never exercising the object path the bug lived in. Gates: `tsc` clean, Vitest **556
  passed / 2 skipped** (75 files), `npm run build` clean; app boots (client + dev API healthy) and the new
  component tests drive the fixed effect end-to-end in jsdom. First Wave-2 track PR'd; per rule 4 the AddRecipe
  lane (C1/R1) now rebases onto this.
- **2026-07-06** — **S7 merged** ([#234](https://github.com/jclind/prepify/pull/234), merge `8dca809`) → `[x]`.
  `firebase-admin` `^13.8.0`→`^14.1.0` across **both** package trees, migrated to the modular API (v14 removed
  the legacy `admin.*` namespace): server (`middleware/auth.js`, `routes/{auth,admin,publicProfile}.js`,
  `util/{email,automod,firebaseStorage}.js`, `scripts/setAdmin.js`) via `getAuth()`/`getStorage()`/
  `initializeApp`+`getApps`+`cert`, plus the root's `cypress.config.ts` E2E token-minting. Jest mocks
  restructured to a shared-state root + auto-applied `firebase-admin/{app,auth,storage}` submodule mocks
  (all `__` handles preserved → 14 suites untouched). **Audit cleared repo-wide: server 9→0, root 8→0** —
  the bump fixes the Firestore chain; a `uuid ^11.1.1` override clears the `@google-cloud/storage` chain's
  nested `uuid@9` (blanket on server; **scoped under `firebase-admin`** at root, which has a direct
  `uuid@^14.0.0` a blanket override would have downgraded). `@google-cloud/storage` pinned as an explicit
  server dep (v14 demoted it to optional; `firebaseStorage.js` uses it). Verified: server Jest 737/737
  (identical to the v13 baseline — zero behaviour drift), live dev-Firebase smokes on both the server
  `verifyToken` path and the cypress `createCustomToken` path, CI green incl. the **E2e/Cypress** run that
  exercises the migrated config. `CLAUDE.md` refreshed (modular API + override-removal condition). **Wave 1
  is now fully complete (S1–S7 all `[x]`).** **Standing cleanup:** remove both `uuid` overrides once
  `@google-cloud/storage` ships a patched-uuid release (tracked in `CLAUDE.md` + memory).
- **2026-07-06** — **F2 claimed** (`worktree-feat+f2-authcontext-memo`). Claim recorded directly on
  `development` (same convention as S4-S7/F1) so concurrent sessions see the lane taken. Scope: the
  `AuthContext` provider builds its `value` object inline every render (`AuthContext.tsx:377`, passed at
  `:392`) with no `useMemo`, handing consumers a fresh reference each render and defeating memoization for
  the whole auth-consuming subtree; wrap it in `useMemo` keyed on its members. Disjoint from both in-flight
  lanes (F1 = `TimeInput`/`AddRecipe`, S7 = server/root deps) -> no collision. Verified the bug is still
  present and `development` in sync with origin (0/0) before claiming; confirmed the two live worktrees are
  on their marked tracks (F1 = PR #235 open, S7 = #234 merged) with no forgotten/unmarked work. Worktree not
  yet created.
- **2026-07-06** — **F3 claimed** (`worktree-feat+f3-savedtab-memo`). Claim recorded directly on `development`
  (same convention as S4-S7/F1/F2) so concurrent sessions see the lane taken. Scope: `refreshAfterMutation`
  in `SavedRecipes.tsx:133-136` is a plain function rebuilt every render and passed as `onMutated` to the
  memoized `RecipeCard` (`:372`), so every saved-grid card re-renders on any parent render — `useCallback` it
  (deps `[queryClient, uid]`) to restore `React.memo(RecipeCard)`. Disjoint from all in-flight lanes (F1 =
  `TimeInput`/`AddRecipe`, F2 = `AuthContext`, S7 merged) -> no collision. **Caught an F2 race while
  claiming:** a concurrent session pushed the F2 claim to `origin/development` between my fetch and my pull, so
  pulling `development` first (the anti-race step) surfaced it before I double-claimed — picked the next open
  disjoint track (F3) instead. Verified the bug is still present and `development` in sync with origin (0/0)
  after the pull. Worktree not yet created.
- **2026-07-06** — **F3** implemented in `worktree-feat+f3-savedtab-memo` → PR
  [#237](https://github.com/jclind/prepify/pull/237) opened (`[P]`). `refreshAfterMutation` was a plain
  function rebuilt every `SavedRecipes` render and handed as `onMutated` to the memoized `RecipeCard` grid
  (`export default React.memo(RecipeCard)`), so its changing identity defeated the memo — every saved card
  re-rendered on any parent render (search keystroke, sort change, page bump, collection edit). Wrapped it in
  `useCallback` keyed on `[queryClient, uid]` (the only closed-over values; `setCurrPage` is a stable setter)
  so the reference is stable and `React.memo(RecipeCard)` actually holds. One file, frontend-only. Gates:
  `tsc` clean, Vitest **553 passed / 2 skipped** (75 files), `npm run build` clean; app boots (client + dev
  API healthy, MongoDB connected). Second Wave-2 track PR'd (F1 #235 + F3 #237 now both `[P]`; F2 in a
  worktree).
- **2026-07-06** — **F1 merged** ([#235](https://github.com/jclind/prepify/pull/235), merge `642e259`) → `[x]`.
  The `TimeInput` hydration effect read `Number(val)` where `val` is a `{ hours, minutes } | null` **object** — `Number({...})`
  is `NaN`, so `Number(val) !== 0` was always true and both prep/cook fields were set to `NaN`, blanking them on recipe edit and
  draft-resume (read as data loss). Fixed to read `val.hours`/`val.minutes` directly (a `0` component renders empty, matching
  `minToHrMin`'s intent). **Scope narrowed to `TimeInput.tsx` only** — `AddRecipe.tsx:86-91,160-161` already convert stored
  minutes via `minToHrMin` into the object shape before passing it down, so the stale effect was the whole bug (the board's wider
  file list predated that migration). Added a `TimeInput hydration` regression block — the prior tests only rendered `val={null}`,
  never the object path the bug lived in. **Verified via runtime `/verify`**: drove the real authed draft-resume flow (custom-token
  sign-in → create draft prep 2h15m/cook 0h45m → reload into `?draftId=`) — fixed code repopulated `2/15/''/45`, and the buggy
  counterfactual (restored via HMR) blanked all four while the title still hydrated, the exact reported symptom. **Also
  code-reviewed** (local): fix approved, no blocking findings. CI green (Backend/Frontend/E2e/Fallow/GitGuardian). **Merged via
  owner-authorized admin override** of the phantom `Static (typecheck + build)` required check — that context was on `development`'s
  branch protection but no workflow produced it until #236 (a concurrent lane) landed the job hours earlier; matches how S1–S7
  landed (`enforce_admins=false`). **Follow-up filed, not fixed** (off the code review): clearing **both** `TimeInput` fields to
  empty never fires the `if (minutes || hours) setVal(...)` writeback (`TimeInput.tsx:61-64`), so on an edit the parent silently
  keeps the old prep/cook time and the `!prepTime` required-field guard still passes — latent before F1, reachable now that
  hydration works (BACKLOG.md Bugs, low; belongs to the AddRecipe C1/R1 lane). First Wave-2 track merged; F2 (worktree) + F3
  ([#237](https://github.com/jclind/prepify/pull/237) `[P]`) still open.
- **2026-07-06** — **F5 claimed** (`worktree-feat+f5-housekeeping`). Claim recorded directly on `development` (same convention
  as S4–S7/F1–F3) so concurrent sessions see the lane taken. **Caught an F4 race while picking:** I had scoped F4
  (change-password subhead) and was about to claim it, but a pull surfaced a concurrent session's commit
  (`45682f4`, session `01JwP5…`) that had *already* flipped F1→[x] (merged #235) **and** claimed F4 with the exact branch
  name I'd chosen — my identical board edit was a clean no-op. Per the anti-race protocol (same as the F2→F3 pivot) I backed
  off F4 and took the next open disjoint track, **F5**. Scope: the three verified housekeeping one-liners — (1) `generate-brand-assets.mjs:6`
  header comment lists `Montserrat-{…,Italic}.ttf` but `:28` loads `Montserrat-MediumItalic.ttf` (comment stale, fix the
  `Italic` entry); (2) `CLAUDE.md:20,121` still call `src/context/RecipeContext.tsx` "commented out" but the file is **deleted**
  (only `AuthContext.tsx` remains) — correct both references; (3) rename `src/util/validateIngredientQuantityStr.ts` →
  `formatQuantity.ts` (it now exports only the `closestFraction` display formatter) + update its imports —
  `IngredientItemText.tsx`, `SingleRecipe.tsx`, `PrintableRecipe/PrintableRecipe.tsx`, and the `closestFraction.test.ts` /
  commented `updateIngredients.ts` refs. Disjoint from all in-flight lanes (F2 = `AuthContext`, F3 = `SavedRecipes`, F4 =
  `AccountSection`) — none touch `scripts/`, `CLAUDE.md`, or `src/util/`. Verified all three sub-items still present and
  `development` in sync with origin (0/0) before claiming. Worktree not yet created.
- **2026-07-06** — **C4 claimed** (`worktree-feat+c4-searchinput-lane`). Claim recorded directly on
  `development` (same convention as S4–S7/F1–F5) so concurrent sessions see the lane taken. **First Wave-3
  lane opened.** Picked C4 over the strictly-next board items on purpose: Wave 2's only remaining open item
  **F6** is flagged "defer to R2" and **C1** needs the refactor-vs-smalls decision (rule 5) — both are
  owner-decision-gated, not clean picks — while C2 (overlaps R2's account routes) and C3 (JSON-LD half
  entangled with deferred prerender, rule 6) each carry a soft dependency. C4 is fully self-contained with no
  overlap or deferral. Scope, both verified still present in `SearchRecipesInput.tsx`: (1) the autocomplete
  footer-label debounce disagreement — the empty-state quotes the **debounced** query (`trimmedQuery`,
  `:274`) while the "Search for …" footer button quotes the **live** input (`searchRecipeVal.trim()`,
  `:336`), so during the 300ms debounce window the two affordances show different text; reconcile them onto
  one value. (2) the press-`/` global focus-search feature — no global keydown handler exists yet; add one
  (in `Layout`, guarded so it doesn't steal `/` while the user is typing in an input/textarea/contenteditable)
  that focuses the navbar search input. Disjoint from all in-flight lanes (F2 = `AuthContext`, F3 =
  `SavedRecipes` [#237 `[P]`], F5 = `scripts`/`CLAUDE.md`/`src/util`; F4 = `AccountSection`, claimed on
  another machine). Verified the three live local worktrees (f2/f3/f5) all match their board claims — no
  forgotten/unmarked work — and `development` in sync with origin (0/0) before claiming. Worktree not yet created.
- **2026-07-07** — **F3 merged** ([#237](https://github.com/jclind/prepify/pull/237), merge `0549eac`) → `[x]`.
  `refreshAfterMutation` in `SavedRecipes.tsx` was a plain function rebuilt every render and handed as
  `onMutated` to the memoized `RecipeCard` grid (`export default React.memo(RecipeCard)`), so its changing
  identity defeated the memo — every saved card re-rendered on any parent render (search keystroke, sort
  change, page bump, collection edit). Wrapped it in `useCallback` keyed on `[queryClient, uid]` (the only
  closed-over values; `setCurrPage` is a stable setter) so the reference is stable and the memo actually
  holds. One file, +6/−3, frontend-only. **Verified live** (not just gates): memo probe showed **0 saved-card
  re-renders with the fix vs 54 without** across 9 parent renders, and search-filter + unsave-refresh behavior
  was byte-identical on both builds (no functional regression). **Rebased onto current `development`** (past
  F1/TimeInput + the C4 claim) before merge so history stays linear; force-pushed, re-ran CI green (Backend,
  E2e/Cypress, Vitest 553✓, Static typecheck+build, Fallow advisory all pass), merged. Second Wave-2 track
  landed (F1 #235 + F3 #237 both merged; F2/F4/F5 still in worktrees, C4 first Wave-3 lane claimed).
- **2026-07-07** — **C4** implemented in `worktree-feat+c4-searchinput-lane` → PR
  [#238](https://github.com/jclind/prepify/pull/238) opened (`[P]`). Both `SearchRecipesInput` items shipped;
  frontend-only, no `server/` changes. (1) **Footer-label debounce disagreement:** the `Search for "…"` footer
  button quoted the **live** input (`searchRecipeVal.trim()`) while the empty-state above it quotes the
  **debounced** query (`trimmedQuery`) — the whole dropdown (results, corrected banner, empty-state) describes
  the query that actually ran, so within the 300ms debounce window the footer could disagree with its `No
  matches for …` sibling. Pointed the footer label at `trimmedQuery` too; the submit *action* stays on the live
  value (shared with Enter / the top Search button, which must fire for <3-char queries that never open a
  dropdown). (2) **Press-`/` focus-search:** new `useSlashFocusSearch` hook attached once at the app shell
  (`Layout`) — a bare `/` outside a text field focuses the page's primary recipe search and selects its text;
  modifier combos, IME composition, and keystrokes already inside an input/textarea/select/contenteditable are
  ignored. Targeting walks the **ancestor chain** for `display:none`/`visibility:hidden` (not just the input's
  own style) to pick the first *focusable-visible* `.search-recipes-input` — so it skips the desktop nav search
  hidden in a `display:none .dnav__search` on the Home hero and the `visibility:hidden` closed mobile menu,
  landing on the navbar search on most pages, the page's own search on `/recipes`, or the hero search on Home.
  `getComputedStyle` (not `offsetParent`) keeps the check meaningful under jsdom so the happy path stays
  unit-testable. Added `src/test/useSlashFocusSearch.test.tsx` (focus+select, typing-context guard, modifier
  guard, visibility-skip). Gates: `tsc` clean, Vitest **560 passed / 2 skipped** (76 files), `npm run build`
  clean. **Runtime-verified** end-to-end in the running app (Playwright, Home + `/recipes`): `/` focuses the
  *visible* search (skips the `display:none` nav search → hero search), the `/` isn't inserted into the field,
  the typing-guard holds, the footer renders the settled query, and `/recipes` focuses its own search. First
  Wave-3 lane PR'd. **Claim/`[P]` flips recorded on `development` directly** (not the lane branch) to keep
  backlog edits off the PR — a prior lane (S3) hit a BACKLOG chokepoint conflict that marked the PR DIRTY and
  silently suppressed its `pull_request` CI until rebased.
- **2026-07-07** — **C5 claimed** (`worktree-feat+c5-focus-ring-tokens`). Claim recorded directly on
  `development` (same convention as S4–S7/F1–F5/C4) so concurrent sessions see the lane taken. **Second Wave-3
  lane, and the SCSS loner** — verified no other SCSS-token worktree is in flight (the live lanes F2/F5/C4 and
  the off-machine F4 touch `AuthContext`/`scripts`+`CLAUDE.md`+`src/util`/`SearchRecipesInput`+`Layout`/
  `AccountSection` respectively — none touch `helpers.scss` or the ring-bearing component `.scss`), so C5 owns
  the one-SCSS-token-lane-at-a-time slot cleanly. Picked C5 over the other open `[ ]` tracks on purpose: every
  remaining open item is decision-gated — **F6** "defer to R2", **C1** needs the refactor-vs-smalls call
  (rule 5), **C2** overlaps R2's account routes, **C3**'s JSON-LD half gates with deferred prerender (rule 6),
  and Waves 4/5 are structural/owner-scoped — while C5 is fully self-contained. Scope: add a documented
  `$focus-ring-*` token group (or `@include focus-ring(...)` mixin, since ring **colour/opacity vary** — teal
  `$primary`/`$secondary`, `$error-red`, a green `#29a155`) to `src/helpers.scss` alongside the existing
  elevation/shadow ramps (the `:187` comment already flags rings as "a separate concern, left for a later
  pass"), then migrate the **12 verified literal `box-shadow: 0 0 0 3px …` rings** across 7 component `.scss`
  (`CreateUsername`, `RecipeFormTextArea`, `Recipes`, `Help` ×3, `FormStyles`, `FormInput` ×2, `controls` ×3)
  onto it; also reconcile the now-focus-rings-only "remaining hardcoded values" BACKLOG sub-item. **Anti-race
  note:** while claiming, a pull surfaced a concurrent session's uncommitted board flips in this checkout —
  **C4 → `[P]` #238** (with its status-log entry) and **F2 → `[P]` #240** — carried along in this same commit
  (line-distinct rows, all truthful current state; F2's own status-log entry left for its session). Verified
  the three live local worktrees (f2/f5/c4) each match their board claims with real committed work — no
  forgotten/unmarked lanes — and `development` in sync with origin (0/0) before claiming. Worktree not yet created.
- **2026-07-07** — **F5 merged** ([#239](https://github.com/jclind/prepify/pull/239), merge `23e7183`). The three
  housekeeping one-liners landed as scoped: (1) `generate-brand-assets.mjs:6` comment now names `Montserrat-MediumItalic.ttf`
  (the file `:28` actually loads / that exists in `scripts/fonts/`); (2) both `CLAUDE.md` RecipeContext references flipped from
  "commented out" to "removed" (`src/context/` holds only `AuthContext.tsx`); (3) `src/util/validateIngredientQuantityStr.ts`
  → `formatQuantity.ts` via `git mv`, repointing all **4** live importers (`SingleRecipe`, `PrintableRecipe`, `IngredientItemText`,
  the `closestFraction` test) plus the one commented ref in `updateIngredients.ts`. **Verified:** runtime — drove 3 live recipe
  pages, `closestFraction` renders whole + fractional quantities (`8 ounce`, `1/2 cup`, `1 1/2 cup`, `1/4 cup`) with zero console
  errors (a broken import would throw a Vite overlay); local high-effort code review — 0 findings (all importers repoint, old file
  gone, no stale source refs, both doc-claims true against disk). Gates green (tsc, Vitest 556/2-skip, build, full CI incl. Cypress).
  **Follow-up filed-not-fixed (out of F5's `scripts/`+`CLAUDE.md`+`src/util/` domain, low):** two *other* docs still name the old
  filename — `docs/ADD_RECIPE_AUDIT.md:268` and `docs/sweeps/ROADMAP.md:185` — harmless (historical audit/sweep prose, no build
  impact); the backlog docs mention it correctly as the task description.
- **2026-07-07** — **F2 merged** ([#240](https://github.com/jclind/prepify/pull/240), merge `aeb5337`). The
  `AuthContext` provider `value` was a fresh object literal every render, so its identity churned constantly and
  forced **every** `useAuth()` consumer to re-render for nothing. Shipped the *complete* fix, not the literal
  "wrap `value` in `useMemo`" (which would no-op): (1) `getAuth()` → `useMemo(() => getAuth(), [])` so `auth` is a
  stable reference — still resolved lazily inside the provider, preserving the "importing this module never
  triggers Firebase init" invariant; (2) all **8** handlers wrapped in `useCallback` with exhaustive deps
  (`logout`/`signInWithGoogle`/`signInDefault`/`signUp` → `[auth, navigate]`, `forgotPassword` → `[auth]`,
  `updateProfileData`/`changePassword` → `[user]`, `deleteAccount` → `[user, auth, navigate]`); (3) `value`
  memoized over `[user, isAdmin, loading, …8 handlers]` — the handlers had to be stable first or the value memo
  would never hit. **Verified:** runtime — drove the full auth lifecycle in a real browser against dev infra
  (Firebase `prepify-dev-58579` / `prepify-dev` Mongo): signup → set-username → signed-in render → reload
  (persistence) → logout → login → wrong-password probe → delete-account cleanup; all steps passed, only console
  error the expected Firebase 400 from the wrong-password probe, test account self-cleaned via the delete flow.
  Local high-effort code review — 0 findings (deps exhaustive so no stale closures; grepped all 18 `useAuth`
  consumers — none place a handler or the value object in a dependency array, so stabilizing identity is a pure
  re-render reduction with no behavioral coupling). Added a `referential stability` regression test that fails on
  the pre-fix code and asserts value + handler identity survive an incidental re-render; no new `exhaustive-deps`
  disables needed. Gates green (tsc, Vitest, build, full CI incl. Cypress 3m29s). Rebased onto current
  `development` (8 behind, `AuthContext` had moved under `8680f2a`) — clean, no semantic conflict — before merge.
- **2026-07-07** — **C2 claimed** (`worktree-feat+c2-route-constants`). Claim recorded directly on `development`
  (same convention as S4–S7/F1–F5/C4/C5) so concurrent sessions see the lane taken. **Third Wave-3 lane.**
  Picked C2 as the next lane after confirming all *cleaner* tracks are gone: C4 (`[P]` #238) and C5 (`[~]`) hold the
  two self-contained Wave-3 lanes, and every other open `[ ]` item is decision-gated — **F6** "defer to R2", **C1**
  needs the refactor-vs-smalls call (rule 5), **C3**'s JSON-LD half gates with deferred prerender (rule 6), Waves 4/5
  are structural/owner-scoped. C2 is the one remaining **fully-completable** track (pure route-string extraction);
  owner confirmed to proceed on it despite the soft R2 overlap (R2 not imminent). Scope re-verified still present:
  (1) `'/recipes'` literal hardcoded at `navItems.ts:7`, `DesktopBar.tsx:45,58`, `NavMenu.tsx:20`, `Recipes.tsx:118`,
  `footerData.ts:29` → single-source as `RECIPES_PATH`; (2) `Recipes.tsx` still has both `browseAll` (`:113`) and
  `clearFilters` (`:104`) → collapse `browseAll`→`clearFilters`; (3) the `accountTabs` map already exists
  (`Account/components/accountTabs.tsx`) but only feeds the Account SegmentedNav — the app-wide consumers still
  hardcode their `/account/...` strings (`DesktopAccountMenu.tsx:73-75,101`, `footerData.ts:43-44`,
  `DraftResumeBanner.tsx:47`) → point them at `accountTabs` + add an `activeAccountTab` helper. Disjoint from all
  in-flight lanes (C4 = `SearchRecipesInput`/`Layout`, C5 = `helpers.scss`+ring `.scss`, F4 = `AccountSection`) — none
  touch Navbar/`Recipes.tsx`/`accountTabs.tsx`/`footerData.ts`/`DraftResumeBanner.tsx`. Verified the sole local
  worktree (c4) matches its board claim with committed work — no forgotten/unmarked lane — and `development` in sync
  with origin (0/0) before claiming. Worktree not yet created.
- **2026-07-07** — **C3 claimed** (`worktree-feat+c3-singlerecipe-lane`). Claim recorded directly on
  `development` (same convention as S4–S7/F1–F5/C4/C5) so concurrent sessions see the lane taken. **Third
  Wave-3 lane, and the SingleRecipe ⚠ solo lane** — verified no other SingleRecipe worktree is in flight and
  the lane's three files (`SingleRecipe.tsx`, `RecipeControls.scss`, `buildRecipeJsonLd.ts`) are disjoint from
  every live lane: **C4** (`SearchRecipesInput.tsx` + `Layout`, PR [#238](https://github.com/jclind/prepify/pull/238)
  `[P]`, local worktree), **C5** (`helpers.scss` + the `CreateUsername`/`RecipeFormTextArea`/`Recipes`/`Help`/
  `FormStyles`/`FormInput`/Settings-`controls.scss` focus-ring set — **not** `RecipeControls.scss`, which carries
  no `0 0 0 3px` literal, so the earlier feared C3↔C5 collision is a non-issue), and **F4** (`AccountSection.tsx`,
  off-machine). Picked C3 over the other open `[ ]` tracks on purpose: **C1**/**F6** are owner-decision-gated
  (rule 5), **C2** turned out murkier than the board (its `accountTabs` half is *already* partially single-sourced
  — `accountTabs.tsx` is a "single source of truth" with an `activeAccountTabIndex` helper; consumers still
  hardcode strings, and the cited `Recipes.tsx:113-119` path has drifted) and softly overlaps the far-off R2,
  and Waves 4/5 are structural/owner-scoped — while C3 is a self-contained solo lane whose main deliverable is a
  concrete CLS win. Scope, both verified still present: (1) **CLS controls-block reserve** — `RecipeControls`
  renders behind `{currRecipe && …}` (`SingleRecipe.tsx:308`) with no reserved height, so the controls row pops
  in after the recipe fetch resolves and shoves the hero/content down (layout shift); reserve its height in
  `RecipeControls.scss` (min-height/skeleton) so the block occupies its final space from first paint. (2)
  **JSON-LD `</script>` escaping** — `buildRecipeJsonLd.ts` assembles the LD+JSON object from user-controlled
  recipe fields (title/description/instructions) with no `</script>` / `<`→`<` escaping before it's
  serialized into the `application/ld+json` script tag; latent-harmless under today's CSR (rule 6) but a real
  injection vector the moment SSR/prerender lands — fold the defensive escape in now since it's a harmless
  one-liner (and one less thing the prerender PR must remember). **Hero `srcset` stays deferred to I1.** Verified
  no forgotten/unmarked local work first: the four stale local branches (`button-hover-audit`,
  `public-recipe-projection`, `s4`, `s6`) are all merged into `development`; `moderation-pr-c-ratelimiter` is the
  known off-board orphan (S5 log); only `c4-searchinput-lane` is a live worktree and it matches its `[P]` board
  row. `development` in sync with origin (0/0) before claiming. Worktree not yet created.
- **2026-07-07** — **C5** implemented in `worktree-feat+c5-focus-ring-tokens` → PR
  [#241](https://github.com/jclind/prepify/pull/241) opened (`[P]`). The **field-focus glow** (the soft coloured
  halo a focused form field casts, paired with a `border-color` shift) was hand-rolled as
  `box-shadow: 0 0 0 3px rgba(accent, …)` at **12 sites across 7 component `.scss`** — the same fixed 3px
  geometry repeated, several with the teal accent as a raw `rgba(0, 173, 181, …)` literal instead of
  `$secondary`. Collapsed onto one **`@mixin focus-glow($color: $secondary, $opacity: 0.15)`** in `helpers.scss`
  (grouped beside `@mixin outline()`); every ring routes through it keeping its **exact colour + opacity**, so
  the compiled CSS is **byte-identical** — verified against the production build (all 12 rings emit the same
  hex+alpha: teal `#00adb5` at .12/.15×5/.16/.2/.25, green `#29a155`/.18, `$error-red`/.15, `$primary`/.12) —
  a pure de-dup, **zero visual change**. **Deliberately distinct from the a11y `@mixin outline()`** (the blue
  `#4d90fe` `:focus-visible` keyboard ring): the glow is the ":focus/:focus-within, field is active" affordance
  and the two coexist — this lane doesn't touch `outline()`. Documented the split in `docs/scss-conventions.md`
  (new field-glow subsection) + repointed the stale helpers.scss "focus rings left for a later pass" comment at
  the mixin; reconciles the now-focus-rings-only "remaining hardcoded values" sub-item. **Opacity preserved,
  not normalised** — the teal glows still vary .12–.25 (intentional-vs-drift is a follow-up design call, noted
  in the doc). **Out-of-lane observation (not touched):** `controls.scss` `.has-success` uses a bare `#29a155`
  for *both* its border-colour and glow (≠ the `$success-green` token, and a third green `#0a7d2c` for the hint)
  — a colour-token dedup, separate from the focus-ring concern; the glow keeps `#29a155` to stay coherent with
  its border. Gates: `tsc` clean, `npm run build` clean (SCSS compiles through the mixin), Vitest **557 passed /
  2 skipped** (75 files); no `server/` changes → no Jest. Second Wave-3 lane PR'd. **Anti-race:** the row `[~]`
  claim reached origin earlier by being swept into a concurrent session's push; verified the live worktrees
  match their board rows (no forgotten/unmarked work) before claiming.
- **2026-07-07** — **C2** implemented in `worktree-feat+c2-route-constants` → PR
  [#242](https://github.com/jclind/prepify/pull/242) opened (`[P]`). Frontend-only, no `server/` changes.
  Introduced **`src/routes.ts`** as the single source of truth for route strings duplicated across files, so a
  rename can't silently drift copies apart (TypeScript resolves every consumer). (1) **`RECIPES_PATH`
  (`'/recipes'`)** now backs the navbar link + both navbar search-suppression checks (`pathname === RECIPES_PATH`),
  the footer link, and `Recipes.tsx`'s `syncUrl`/`browseAll` navigations. (2) **Four `ACCOUNT_*_PATH` consts** —
  `accountTabs` consumes them for its tab `.to` fields and the app-wide nav links (`DesktopBar` saved,
  `DesktopAccountMenu` your-recipes, footer my/saved, `DraftResumeBanner` drafts) point at the same constants, so
  the account tab strip and the global nav can't drift. (3) Added **`activeAccountTab(pathname)`** alongside
  `activeAccountTabIndex` (kept for SegmentedNav); Account's SR heading reads the cleaner helper. **Two judgment
  calls** (BACKLOG left both open): (a) *`browseAll`→`clearFilters`* — extracted a shared **`resetFilters()`** setter
  block both use, rather than literally calling `clearFilters()` inside `browseAll` (which would double-navigate:
  `clearFilters`'s `syncUrl` pushes `/recipes?q=…`, then `browseAll`'s bare navigate pushes `/recipes` — an extra
  history entry + refetch); the extract is DRY **and** behaviour-preserving. (b) *account routes* — chose the leaf
  `routes` const both sides consume over importing `accountTabs` into `Components/*`, avoiding a
  `Components→pages/Account` layering inversion (BACKLOG explicitly offered this option). **Scope guard:**
  `RECIPES_PATH` migrated only within C2's collision surface — left `SingleRecipe.tsx` (**C3**),
  `SearchRecipesInput.tsx` (**C4**), the `App.tsx` route definition, and the ~10 other page-level `/recipes` links
  for a follow-up adopt-everywhere sweep (filed as an observation, not fixed here). **Verified:** gates — `tsc`
  clean, Vitest **557 passed / 2 skipped** (75 files), `npm run build` clean; behaviour coverage (jsdom) —
  `browseAll`/`clearFilters` by `Recipes.test.tsx` (incl. "Browse all → bare /recipes, refetch `query:''`/`diets:[]`"),
  `activeAccountTab` by `Account.test.tsx` (23 tests across all four account routes), nav structure by
  `navItems`/`DesktopNav`/`NavMenu`; dev server (client :3005 / API :4003) — no Vite resolve errors, `/recipes` +
  `/account/saved-recipes` serve 200. Third Wave-3 lane PR'd. **`[P]` flip recorded on `development` directly** (not
  the lane branch), same convention as C4/C5 — keeps backlog edits off the PR so a BACKLOG chokepoint conflict
  can't mark it DIRTY and suppress its `pull_request` CI.
- **2026-07-07** — **C2 merged** (PR [#242](https://github.com/jclind/prepify/pull/242), merge commit
  `c9eea00`; board row → `[x]`). All six required checks green before merge (Backend/Supertest, Frontend/Vitest,
  Static typecheck+build, E2e/Cypress 3m38s, Fallow advisory, GitGuardian); merged as a merge commit per
  convention, remote branch `worktree-feat+c2-route-constants` deleted, worktree torn down. **What landed:** the
  `src/routes.ts` extraction as described in the C2-implemented entry above, plus a **post-implementation
  `/code-review` pass** that caught the `routes.ts` header over-claiming to be "the single source of truth for
  route strings that appear in more than one place" while `RECIPES_PATH` migration is deliberately partial (9
  other `/recipes` literals across Home/About/PublicProfile/SingleRecipe/SavedRecipes/UserRatings/… stay inline,
  scope-guarded off C3/C4's files). Softened the comment to scope the claim to its actual nav/footer/browse
  consumers and name the deferred sites, so the const doesn't imply a centralization it doesn't yet provide
  (commit `0f9c8a0`, comment-only). **Follow-up filed-not-fixed:** the adopt-`RECIPES_PATH`-everywhere sweep once
  C3/C4's overlapping files have landed (C3 #243 merged concurrently just ahead of this).
- **2026-07-07** — **C4 merged** (PR [#238](https://github.com/jclind/prepify/pull/238), merge commit
  `3ac9b31`; board row → `[x]`). First Wave-3 lane to land. All six required checks green before merge
  (Backend/Supertest, Frontend/Vitest, Static typecheck+build, E2e/Cypress 3m34s, Fallow advisory, GitGuardian);
  merged as a merge commit per convention, remote branch `worktree-feat+c4-searchinput-lane` deleted, worktree
  torn down. **What landed:** (1) footer label now quotes the **debounced** query (`trimmedQuery`) so it can't
  disagree with the `No matches for …` empty-state / results within the 300ms window; the submit *action* stays
  on the **live** value (shared with Enter / the top Search button, which must fire for <3-char queries) — a
  `/code-review` pass flagged the label-vs-action skew, judged it one-directional + self-correcting (a click
  always searches the freshest query, never a staler one) and **intentional**, so it was left as-is with a
  clarifying comment added on `handleSubmit` (commit `469beb5`) rather than "reconciled". (2) `useSlashFocusSearch`
  press-`/` focus hook at the app shell, with the modal-focus-trap guard (`[aria-modal="true"], [role="dialog"]`)
  that a mid-lane `/verify` runtime pass caught and fixed (a bare `/` had escaped an open modal and stolen focus
  to the background search) + regression test. No follow-ups filed.
- **2026-07-07** — **C3** implemented in `worktree-feat+c3-singlerecipe-lane` → PR
  [#243](https://github.com/jclind/prepify/pull/243) opened (`[P]`). Frontend-only. The lane's two items split
  cleanly into "one real fix, one no-op after investigation":
  **(1) JSON-LD `</script>` escaping — fixed.** `buildRecipeJsonLd` builds the schema.org/Recipe object from
  user-controlled `title`/`description`/`instructions`, and `SingleRecipe.tsx` injected it via
  `{JSON.stringify(recipeJsonLd)}` into a `<script type="application/ld+json">`. A literal `</script>` in any of
  those fields is inert under today's CSR (React sets the child as a text node → never re-parses) but a real
  breakout the instant SSR/prerender serializes the subtree (rule 6). Added `serializeRecipeJsonLd()` — stringify
  then replacing every `<` with its backslash-u003c unicode escape (still valid JSON, decoded back to `<` by any
  JSON-LD parser) — and render the
  pre-escaped string directly. New `src/test/buildRecipeJsonLd.test.ts` (+6): escape + JSON round-trip for a
  malicious title/description/instruction (no raw `<` survives, escape present, original text recoverable) + core
  build output. Did the escape now rather than defer to the prerender PR since it's a harmless one-liner and one
  less thing that PR must remember.
  **(2) CLS controls-block reserve — no-op by design.** Investigation found `RecipeControls` **renders only for
  the recipe owner** (`if (!isUsersRecipe) return null`, `RecipeControls.tsx:52`), so the BACKLOG item's
  "CLS ≈ 0.10, dominant layout-shift source" was an *owner-view* measurement — for the SEO-relevant logged-out
  majority (and logged-in users browsing others' recipes) that block renders nothing and never shifts. Every
  **non-owner**-visible control on the page is *already* CLS-reserved: action-bar exact-dim skeletons
  (`SingleRecipe.tsx:461`), servings-stepper placeholder (`:496`), full ratings skeleton (`:638`), the
  `.sr-controls` `min-height: 30px` that reserves the report-kebab row (`SingleRecipe.scss:26`), and the made-row
  (empty when logged-out; renders frame 1 otherwise, `MadeRecipeBtn.tsx:69`). Any *speculative* reserve for the
  owner banner can't know ownership until the fetch resolves, so it would regress a larger segment to fix the
  rarest case — **per an explicit product call (owner: "don't fix the signed-in/owner CLS, tailor to non-owners"),
  the owner-only shift is left unreserved**, and the already-tailored non-owner path stands. No code for this item;
  BACKLOG.md's CLS item gets a won't-reserve resolution note at merge, the JSON-LD item ticks `[x]`.
  **Verified:** gates — `tsc` clean, Vitest **563 passed / 2 skipped** (76 files), `npm run build` clean; runtime
  — headless Chrome against the running dev app (client :3004 / API :4002) rendered a valid, parseable ld+json
  `<script>` on a real recipe (`@type: Recipe`, correct name, ingredients + aggregateRating, no raw `</script>`),
  and the existing `SingleRecipe.test.tsx` exercises the serialize→script path in integration. Hero `srcset` stays
  deferred to **I1**. **`[P]` flip recorded on `development` directly** (not the lane branch), same convention as
  C2/C4/C5 — keeps backlog edits off the PR so a BACKLOG chokepoint conflict can't mark it DIRTY and suppress CI.
  (Board moved during the lane: **C4 merged** `[x]` #238 and **C2** reached `[P]` #242 — verified both against the
  tree before appending; my C3 row + this entry are line-distinct from theirs.)
- **2026-07-07** — **C5 merged** ([#241](https://github.com/jclind/prepify/pull/241), merge `59c7d92`). The **SCSS
  loner** landed as a **pure refactor** single-sourcing the field-focus glow. Shipped `@mixin focus-glow($color:
  $secondary, $opacity: 0.15)` in `helpers.scss` — a **parametrised mixin, not the mooted `$focus-ring-*` token
  set** (ring **colour and opacity both vary**: 4 accents — teal `$secondary`, `$primary`, `$error-red`, a valid
  green `#29a155` — × 6 opacities `.12–.25`, so a fixed token group would have exploded into a dozen names; the
  geometry `0 0 0 3px` is the one thing that's invariant, and that's what the mixin fixes). Migrated the **12
  literal `box-shadow: 0 0 0 3px …` rings** across 7 component `.scss` (`FormInput` ×2, `RecipeFormTextArea`,
  `CreateUsername`, `Recipes`, `Help` ×3, `FormStyles`, `controls` ×3) onto it, each preserving its **exact**
  colour+opacity. Deliberately named `focus-glow` (not `focus-ring`) to stay distinct from the a11y `@mixin
  outline()` keyboard ring — the two focus signals coexist and the split is now documented in
  `docs/scss-conventions.md` (new "field-focus glow is a separate signal" subsection). **Verified zero visual
  change** by production-build byte-equivalence: all 12 rings emit their identical pre-refactor hex+alpha
  (`#00adb526` ×5 teal/.15, `#00adb51f/29/33/40`, `#ff57221f`, `#c5303f26`, `#29a1552e`). Local code review — 1
  minor finding (the mixin's header comment overclaimed "`:focus` not `:focus-visible`", contradicted by the 4
  `:focus-visible` call sites where the glow doubles as the WCAG 2.4.7 keyboard indicator); fixed in a follow-up
  comment-only commit (`85763f5`, reworded both `helpers.scss` and the doc) before merge. Gates green (build,
  Vitest, full CI incl. Cypress 3m33s). **`[x]` flip recorded on `development` directly** (not the lane branch),
  same convention as C2/C3/C4. **Follow-up filed-not-fixed (out of a pure-refactor's scope, design call):** the
  per-surface opacity spread (`.12–.25`) is *preserved not normalised* — whether to converge on one or two canonical
  glow opacities is a separate visual-design decision, noted in `scss-conventions.md`. Also the `controls.scss`
  `.has-success` green is a bare `#29a155` literal (≠ the `$success-green` token) for both its border and glow — a
  colour-token dedup that's a different concern from the ring geometry this track owned.
- **2026-07-07** — **R0 claimed** (`worktree-feat+r0-conventions-doc`). Claim recorded directly on
  `development` (same convention as S4–S7/F1–F5/C2–C5) so concurrent sessions see the lane taken. **First
  Wave-5 lane** — opened only after confirming every cleaner track is gone: the four self-contained Wave-3
  lanes are all resolved (**C4** `[x]` #238, **C5** `[x]` #241, **C2** `[P]` #242, **C3** `[P]` #243) and every
  remaining open item is decision-gated (**F6** "defer to R2", **C1** needs the rule-5 refactor-vs-smalls call),
  structural/infra-gated (**I1**/**I2** image pipeline, **I3** the Mongo-text-index-vs-Atlas-Search call), or
  owner-scoped (**R1**/**R2**). Presented that state to the owner via a decision prompt; **owner picked R0**
  over I3/C1/holding — a new doc with zero collision surface and the explicit prerequisite the board says to
  land "before R1/R2". Scope: write the Claude code & architecture standard (`CONVENTIONS.md`, cross-linked
  from `CLAUDE.md`) that **R1** (create-recipe refactor) and **R2** (account refactor) will follow, extracting
  the conventions already latent in the tree — route-constant single-sourcing (C2's `src/routes.ts`), the
  `asyncHandler`-wraps-every-route server invariant (S5), the Lucide single-icon-family import boundary, the
  SCSS focus-glow-vs-`outline()` split + `helpers.scss` token discipline (C5), the memo/`useCallback` render-
  stability patterns (F2/F3), the persisted-shape/type-ownership decoupling in the ingredient parser, and the
  test-gate expectations (tsc + Vitest + build; Jest for `server/`). **Anti-race:** a concurrent session's
  commit `9db0b2e` (C5 → `[x]`) swept in this R0 board flip alongside its own C5 edit mid-claim — verified both
  rows are truthful (C5 #241 genuinely merged, the R0 flip is mine) and line-distinct before proceeding.
  Verified the three then-live worktrees each match their board rows with real committed work — no
  forgotten/unmarked lane (c2 = #242 `[P]`, c3 = #243 `[P]`, c5 = merged/tearing down) — and re-synced
  `development` before appending. Worktree not yet created.
- **2026-07-07** — **C3 merged** ([#243](https://github.com/jclind/prepify/pull/243), merge `7028520`, all 6 checks
  green) into `development`. The **SingleRecipe lane** landed as a **1-file security hardening** — `buildRecipeJsonLd.ts`
  gains `serializeRecipeJsonLd()` (stringify → replace every `<` with its backslash-u003c escape; still valid JSON,
  decoded back to `<` by any JSON-LD parser) and `SingleRecipe.tsx` renders that pre-escaped string straight into the
  `<script type="application/ld+json">` instead of `{JSON.stringify(...)}`. Closes the `</script>` breakout from
  user-controlled `title`/`description`/`instructions`: inert under today's CSR (React sets it as a text node) but a
  real vector the instant SSR/prerender serializes the subtree (rule 6) — shipped now so the deferred prerender PR has
  one less thing to remember. +6 tests (`buildRecipeJsonLd.test.ts`): no raw `<` survives, escape present, original
  text recoverable for a malicious title/description/instruction, plus core build output. **CLS controls-block reserve
  shipped as a no-op** — investigation found `RecipeControls` renders only for the recipe owner
  (`RecipeControls.tsx:52`), so the BACKLOG item's "CLS ≈ 0.10" was an owner-view measurement; the SEO-relevant
  logged-out/non-owner path is already fully reserved (action-bar skeletons, `.sr-controls` `min-height`), and per an
  explicit product call ("tailor to non-owners, don't reserve for the signed-in owner") the owner-only shift is left
  unreserved. Net: `RecipeControls.scss` untouched, hero `srcset` still deferred to **I1**. **Verified** pre-merge:
  tsc + Vitest (563 pass) + build clean, and runtime — headless Chrome route-intercepted a `</script>` payload into a
  live recipe's title/description and confirmed the rendered ld+json script escaped it to `</script>` with
  `JSON.parse` recovering the exact payload, no raw `</script>`, 0 console errors (no shared-DB mutation). Remote
  branch deleted, worktree torn down. (**R0** lane left running untouched.)
- **2026-07-07** — **I3 claimed** (`worktree-feat+i3-autocomplete-index`). Claim recorded on `development`
  (same convention as S4–S7/F1–F5/C2–C5/R0) so concurrent sessions see the lane taken. **Owner-chosen** via a
  decision prompt: with every Wave-3 self-contained lane resolved (**C4**/**C5** `[x]`, **C2** `[P]` #242,
  **C3** `[x]` #243) and every other open item decision-gated (**F6** "defer to R2", **C1** rule-5 refactor-vs-
  smalls) / structural (**I1**/**I2** image pipeline) / owner-scoped (**R1**/**R2**, and blocked on R0 landing),
  I3 is the one remaining **completable** track — server-only, Jest-backed, disjoint from every live lane (C2 =
  frontend routes, R0 = new doc). **Scope re-verified against the tree, and it has drifted from the board:** the
  autocomplete *fuzzy fallback already exists in-process* — `fuzzyRankTitles` (`server/util/recipeTitleMatch.js`,
  landed #167) ranks a capped `FUZZY_CANDIDATE_CAP = 1000` candidate scan (`recipes.js:227-241`); and there is
  **no `$text` index** on `recipes.title` in `db.js`'s `ensureIndexes()` (title reads today are unindexed — the
  exact-substring `$regex` pass at `:219` and the fuzzy candidate pull are both COLLSCANs). So I3's remaining
  scope is purely the **scalability** half the board named: **owner chose a Mongo `$text` index over Atlas
  Search** (low urgency at current catalog size) — add the index in `ensureIndexes()` and back the fuzzy
  candidate source with it instead of the 1000-doc scan, keeping the exact-substring first pass. Note `$text` is
  word/stem-tokenised so it *won't* catch typos ("chikcen") on its own → `fuzzyRankTitles` stays as the final
  typo-tolerant ranker; `$text` just makes the candidate pull index-backed and unbounded-safe (exact design to
  be settled in-lane). Extend the existing `recipeTitleMatch.test.js` + a route test. Touches only
  `server/routes/recipes.js` + `server/db.js`. **Anti-race note:** the `[~]` row flip reached origin by being
  swept into the concurrent **C3 `/worktree-land`** session's commit `02d9946` ("flip C3 to [x]"), which ran
  `git commit` over the whole board file while my I3 edit sat in this shared checkout's working tree (same
  swept-in pattern documented for C5/R0) — verified both rows truthful and line-distinct (C3 genuinely `[x]`
  #243 merged `7028520`; the I3 flip is mine) before proceeding; this entry is the missing log half. **Worktree
  audit (no forgotten/unmarked work):** c2 = #242 `[P]` with real committed route-constant work; c3 = merged
  (#243) / torn down; r0 = `[~]` claim-only (0/0 vs development, claim commit only — expected, just claimed).
  `development` in sync with origin (0/0) before appending. Worktree not yet created.
- **2026-07-07** — **F4 reclaimed** (`worktree-feat+f4-changepw-subhead`, keeping the original branch name — it's
  free). The prior `[~]` claim was an **orphan**: traced it to commit `45682f4` (2026-07-06 17:26, *"flip F1 to
  [x] (merged #235)"*), a **docs-only** commit that recorded the F4 claim on `development` but **never created a
  worktree or touched code** — the standard "claim first, worktree second" step that then got stranded. The **F5
  log entry (above)** is the smoking gun: that same session (`01JwP5…`) bundled the F4 claim into its F1-merge
  commit, then **backed off F4 and took F5**, leaving the `[~]` behind; later sessions saw the branch name with no
  local worktree and *guessed* "another machine," but the real cause is the abandoned claim step. **Verified
  abandoned, not in-flight:** no `worktree-feat+f4-changepw-subhead` ref in any namespace (local/remote/tags/notes,
  post `--prune` fetch), no PR ever (open/closed/merged), the claim commit was docs-only so the target still sits
  unfixed at `AccountSection.tsx:188`, the claim is >24h old (every other same-day claim here PR'd within hours),
  and `development` is 0/0 with origin. Owner authorized the reclaim after this diagnosis. Scope (single verified
  item): drop the redundant `<h3 class='sr-subhead'>Change password</h3>` at
  `src/pages/Settings/sections/AccountSection.tsx:188` — the section is already labelled, so the SR-only subhead is
  duplicative (mirror the audit note; confirm the paired `Connected accounts` subhead at `:229` and the
  `.sr-subhead` rule in `sections.scss:27` before touching either). Frontend-only, one file, disjoint from the two
  live worktrees (I3 = `server/`, R0 = new doc). Worktree not yet created.
- **2026-07-07** — **I1 claimed** (`worktree-feat+i1-image-pipeline`). Claim recorded directly on `development`
  (same convention as S4–S7/F1–F5/C2–C5/R0/I3/F4) so concurrent sessions see the lane taken. **First Wave-4
  lane** — opened after an owner decision prompt, since every remaining open `[ ]` track is gated: **R1/R2** are
  blocked on **R0** landing (still in flight), **C1** is subsumed by R1 (rule 5), **F6** defers to R2, and
  **I1/I2** are the structural Wave-4 pair needing an infra call. Owner picked **I1** (biggest remaining mobile-LCP
  lever, and completable without waiting on R0). **Infra sub-decision — owner chose the Firebase Resize Images
  extension** (`storage-resize-images`) over client-side canvas resize / a custom sharp Cloud Function / an
  external CDN: idiomatic to the existing Firebase Storage stack, lowest custom-code + bug surface, backfills
  existing objects via its own import tool; cost is Blaze (pay-as-you-go, ≈ pennies/mo at this catalog size) + the
  owner-run `ext:install` in **both** the dev (`prepify-dev-58579`) and prod projects. Scope, two halves: **(A)
  generate variants** — install + configure the extension (width variants e.g. 400/800/1600, WebP) in
  `firebase.json`/`extensions/`, and resolve the download-URL/token gotcha (each resized object gets its own
  Storage token, so a `srcset` can't reuse the original's `?token=` — switch the recipe-image path to token-less
  public URLs `https://storage.googleapis.com/<bucket>/<path>`, which the existing "public read" `storage.rules`
  already permit, making `srcset` pure path-templating) + an original-fallback for the async post-upload gap;
  **(B) consume variants** — add `srcset`/`sizes` to `RecipeCard.tsx` and the `SingleRecipe.tsx` hero (mobile LCP).
  The actual `ext:install` + Blaze enablement + existing-image backfill run stay **owner-gated** (like the S6 prod
  ops run) — the config, URL migration, frontend consumption, and a documented runbook are the deliverable; the
  install/backfill is a separate owner action. **Unblocks C3's deferred hero `srcset`.** Touches `firebase.json`,
  new `extensions/` config, `storage.rules` (if the public-URL switch needs it), `src/api/recipes.ts` (upload/URL
  shape), `RecipeCard.tsx`, `SingleRecipe.tsx` — **overlaps I2** (`src/api/recipes.ts` + `storage.rules`), so I2
  stays serialized behind this lane (board already pairs them). **Anti-race / worktree audit:** shared
  `development` checkout — a concurrent session appended the **F4 reclaim** entry (above) and pushed mid-claim;
  verified F4 is disjoint (`AccountSection.tsx`) and its row truthful. Live local worktrees each match their board
  rows with no forgotten/unmarked work: `feat+c2-route-constants` = **#242 merged** (branch fully in `development`,
  0 unique commits — a torn-down-pending leftover; board row already `[x]`), `feat+r0-conventions-doc` = `[~]`
  claim-only (0 ahead of `development`, no doc work yet — expected). I3/F4 are claimed on other machines (no local
  branch/worktree). `development` in sync with origin (0/0) before appending. Worktree not yet created.
- **2026-07-07** — **R0 merged** ([#244](https://github.com/jclind/prepify/pull/244), merge `1011ca7`) → `[x]`.
  Shipped **`docs/CONVENTIONS.md`** — the house code & architecture standard — plus a pointer at the top of
  `CLAUDE.md`. **First Wave-5 lane; unblocks R1/R2** (they now have a documented standard to follow). Docs-only
  (+398 lines, no source touched). Covers: **frontend** (one-way `pages → Components → hooks/util/api` layering,
  `src/`-absolute imports, `src/types.ts` persisted-shape ownership, class+singleton API clients over one axios
  instance w/ token interceptor, React Query v5, `useAuth`/lazy `getAuth`, the `useMemo`/`useCallback`/`React.memo`
  render-stability rule, route-string single-sourcing); **backend** (`asyncHandler`-wraps-every-handler, middleware
  order `verifyToken → requireActive/requireAdmin → limiter`, trust-the-token identity, per-uid `makeUserLimiter`,
  server-authoritative `validateRecipeBounds`, atomic conditional writes, `getDB()` singleton, machine-readable
  error `code` shapes, the Phase-5 API contract, firebase-admin v14); **design/SCSS** (colocated `.scss`,
  tokens-not-literals, the `focus-glow` vs `outline()` split, hover dialects, the Lucide icon boundary + guard) —
  **cross-linking `scss-conventions.md` + `design/*` rather than duplicating**; **testing** gates + mocking +
  regression practice; env/config; and the behaviour-preserving / separate-PR / worktree process rules. **Method:**
  grounded in a 4-way parallel codebase survey (frontend/server/design/testing) + `REFACTOR.md`'s Decision Log,
  every rule anchored to a real `file:line`. **Two accuracy calls baked in:** (1) `src/routes.ts` didn't exist at
  R0's fork point (**C2** [#242](https://github.com/jclind/prepify/pull/242) hadn't merged into the base), so
  route single-sourcing is documented as it *actually* was — `accountTabs.tsx` for account sub-routes, top-level
  strings still hardcoded — with C2 flagged as the in-flight extension (C2 has since merged; a later doc pass can
  drop the "in-flight" caveat); (2) the `DB_NAME` gotcha (runtime hardcodes the `prepify` db; only
  `server/scripts/` read `DB_NAME`). **Verified:** all 6 CI checks green (Backend/Frontend/Static/E2e-Cypress
  3m30s/Fallow/GitGuardian); internal links resolve (every referenced doc/source file exists on disk) and a stray
  Devanagari typo was caught + fixed pre-merge. Merged as a merge commit; remote branch deleted; main-checkout
  `development` fast-forwarded (no divergence). **Follow-ups filed-not-fixed:** refresh §2.8's "in-flight" note once
  C2's `src/routes.ts` is adopted everywhere; the `#29a155` `.has-success` token drift (§4.2) stays a separate
  colour-token dedup. **Other live lanes untouched:** I1/I3 (`[~]`), F4 (reclaimed), C3 (#243 `[P]`).
- **2026-07-07** — **I3** implemented in `worktree-feat+i3-autocomplete-index` → PR
  [#245](https://github.com/jclind/prepify/pull/245) opened (`[P]`). Server-only. **Scope had drifted from the
  board** (claim entry has the detail): the autocomplete *fuzzy fallback already existed in-process*
  (`fuzzyRankTitles`, #167); the open half was **scalability** — every under-filled query (exact substring < 8)
  ran a capped **1000-doc candidate COLLSCAN** to feed the ranker, unindexed and blind to near-misses past the
  first 1000 as the catalog grows, with **no `$text` index** on `recipes.title`. Added `{ title: 'text' }` in
  `db.js` `ensureIndexes` and inserted an **index-backed `$text` tier** between the exact-substring pass and the
  fuzzy fallback: (1) exact `$regex` (unchanged, precise/ordered); (2) **new** `$text` word/stem match —
  index-backed, scales, matches query words in **any order/position** ("basil salmon" → *Grilled Salmon with
  Tomatoes & Basil*) and **stems** ("grilling" → *Grilled …*); (3) fuzzy Levenshtein (unchanged) — now only runs
  for actual typos (`$text` can't match misspellings), so the correctly-spelled hot path no longer hits the
  capped scan. Owner chose Mongo `$text` over Atlas Search (low urgency). A new `toTextSearch()` strips `$text`
  operator chars (leading `-`, quotes) so user input can't flip the query into a negation/phrase; the `$text`
  tier is `try/catch`-guarded so a missing/late index **degrades to the fuzzy scan instead of 500-ing**;
  `RECIPE_VISIBLE` preserved in every tier. Tests: `toTextSearch` unit cases + route tests for the stemmed
  `$text` match (picked below the 0.7 fuzzy threshold so it isolates tier 2) and index-absent graceful
  degradation. **Server Jest 747/747.** **Runtime-verified** against the live dev API across all three tiers +
  sanitization (`basil salmon`/`pasta sausage` out-of-order, `grilling` stemmed, `chikcen`/`medaterranean` typo,
  `tuscan` substring, `-salmon` sanitized), and confirmed no internal `_score` leaks into the payload. **Push
  note:** direct pushes to `development` are policy-gated this session, so the `[~]`→`[P]` board flip is committed
  locally and rides the next land sweep to origin (same swept-in pattern as the C2/C3 lands that carried the I3
  `[~]` claim + its log entry up). **Hero `srcset`/I1 untouched** — disjoint lane.
- **2026-07-07** — **F4** implemented in `worktree-feat+f4-changepw-subhead` → PR
  [#246](https://github.com/jclind/prepify/pull/246) opened (`[P]`). Frontend-only, one-line removal. Dropped the
  redundant `<h3 class='sr-subhead'>Change password</h3>` (`AccountSection.tsx:188`): the change-password
  subsection in **Settings → Account & Security** is already self-describing — its fields carry their own labels
  (*Current / New / Confirm password*) and the **Update password** button names the action — so under the
  governing `<h2>Account & Security</h2>` (`Settings.tsx:103`) the extra `<h3>` just restated the button and added
  clutter. Kept the `.sr-subsection` wrapper (its `border-top` divider) so the block retains its visual grouping;
  only the redundant label is gone. **`Connected accounts` keeps its subhead on purpose** — it labels a passive,
  display-only provider list with no self-describing control. Repointed the federated-account *"hides the
  change-password section"* test off the removed heading text onto the block-unique **New password** field label
  (the `Update password` button check unchanged) so it stays meaningful; the 7-test `describe('change password')`
  block that renders this exact subsection for a password-provider user is unaffected. **Verified:** `tsc` clean,
  Vitest **568 passed / 2 skipped** (77 files, `AccountSection` suites 25/25), `npm run build` clean. *No authed
  pixel screenshot — the block is gated behind `hasPasswordProvider` and the Cypress `test-cypress-user` has no
  `password` provider (custom-token uid, empty `providerData`), so `cy.login()` can't render it without mutating
  shared dev-auth; a pure static-markup removal covered by the render tests + retained-divider CSS.* **Reclaim
  provenance** (see the earlier F4-reclaimed entry): the prior `[~]` was an orphaned claim-only step from
  `45682f4` that never created a worktree; verified abandoned (no ref/PR anywhere) before reclaiming. **Follow-up
  filed-not-fixed:** the heading asymmetry (password subsection now divider-without-heading vs *Connected
  accounts*'s divider+heading) is inherent to the owner's "this heading is redundant" call — left as a separate
  visual-design decision. **Anti-race / swept-in:** this same commit carries the concurrent **I3** session's
  truthful `[~]`→`[P]` #245 row flip + its status-log entry (that session is push-gated and expected the flip to
  ride the next sweep — verified #245 genuinely OPEN and its rows line-distinct from mine); the F4 and I3 board
  edits don't overlap. `development` HEAD was `74b429b` (== origin, I1 claim + R0 #244 merge already landed) before
  this append.
- **2026-07-07** — **I1** implemented in `worktree-feat+i1-image-pipeline` → PR
  [#247](https://github.com/jclind/prepify/pull/247) opened (`[P]`). First Wave-4 lane. Serves right-sized WebP
  variants for the browse-grid card + single-recipe hero (the main mobile-LCP lever) via the owner-chosen
  **Firebase Resize Images** extension. Split into two halves. **(A) generate variants (owner-gated install):**
  `firebase.json` + `extensions/storage-resize-images.env` pin `firebase/storage-resize-images@0.3.5` → 400/800/1600
  WebP variants beside each original, scoped to `recipeImages/` (`INCLUDE_PATH_LIST`); **same-directory output keeps
  them a single path segment under `recipeImages/{imageId}`, so the existing `allow read: if true` rule covers them —
  no `storage.rules` change**; original kept as the fallback. `docs/IMAGE_PIPELINE.md` is the install/backfill/flag
  runbook incl. the one owner **VERIFY** step (variant filename must match the helper's `<stem>_WxH.webp`) + the
  mixed-bucket caveat. **(B) consume variants (the runtime change):** `src/util/recipeImageVariants.ts` derives
  **token-less** variant URLs from the stored original, **bucket-agnostic** (the dev catalog spans buckets —
  legacy `prepify-9b974.appspot.com` *and* the dev bucket). Token-less `?alt=media` reads are authorized by the
  existing public-read rule (**verified 200** against a real image), sidestepping the per-variant download-token
  problem the board flagged; `RecipeCard` + `SingleRecipe` hero emit `srcset`/`sizes` with a per-image `onError`
  fallback to the original. **Two safety nets → safe to merge before the install:** (1) `VITE_IMAGE_VARIANTS_ENABLED`
  gates srcset emission (default **off** ⇒ zero behaviour change, no variant requests); (2) `onError` fallback covers
  legacy/un-backfilled images + the post-upload gap. **Verified:** `tsc` clean, Vitest **577 pass / 2 skip** (+9 new
  helper tests), `build` clean; **runtime (headless Chrome vs the running dev app):** flag **off** → no srcset, **0**
  variant requests, images load (identical to pre-I1); flag **on** → srcset emitted (**11** variant requests),
  variants **404** (well-formed/token-less/correct-bucket — confirmed by `curl`), `onError` falls back so **every
  image still loads**. Happy-path rendering (variants present) is the owner's post-install VERIFY step. **Also closes
  C3's deferred hero `srcset`**; pairs with **I2** (runbook note). Frontend + config only; no `server/` change.
  **`[P]` flip recorded on `development` directly** (not the lane branch), same convention as C2–C5 — keeps backlog
  edits off the PR. `development` in sync with origin (0/0) before this append.
- **2026-07-07** — **R1 claimed** (`worktree-feat+r1-addrecipe-refactor`). Claim recorded directly on
  `development` (same convention as S4–S7/F1–F5/C2–C5/R0/I3/F4/I1) so concurrent sessions see the lane taken.
  **Second Wave-5 lane** — opened after an owner decision prompt: with every self-contained lane resolved and
  every other open track gated (**I2** collides with the in-flight **I1** `[P]` #247 on `src/api/recipes.ts` +
  `storage.rules` → serialized behind it; **C1** subsumed by R1 per rule 5; **F6** "defer to R2"; **R2** softly
  overlaps the in-flight **F4** `[P]` #246 Settings/Account surface), the owner picked **R1** over R2/C1/hold.
  R1 is now unblocked — **R0** (`docs/CONVENTIONS.md`) merged [#244](https://github.com/jclind/prepify/pull/244)
  specifically so R1/R2 have a documented standard to follow — and per rule 5 the refactors are now "imminent,"
  so ship R1 (which **subsumes the whole C1 cluster**) rather than the C1/F6 smalls. **Collision surface
  disjoint from all three live lanes:** R1 owns `src/pages/AddRecipe/**` (40 files, `AddRecipe.tsx` 579 lines);
  F4 = `Settings/sections/AccountSection.tsx`, I1 = `RecipeCard.tsx`/`SingleRecipe.tsx`/`src/api/recipes.ts`/
  Storage config, I3 = `server/` — none touch AddRecipe. **Scope (to be finalized in-lane against the existing
  planning docs — `docs/ADD_RECIPE_AUDIT.md`, `ADD_RECIPE_UX_AUDIT.md`, `REFACTOR.md`, `REFACTOR_NOTES.md` — and
  `docs/CONVENTIONS.md`):** the create-recipe page refactor, folding in the deferred **C1 cluster** (dropdown/
  `FormInput` uniformity via `recipeSelectStyles.ts`; summary-bar sticky behaviour; group-label styling;
  `/add-recipe` `noindex`; Cuisine/MealType selector unit tests; `updateIngredients` test + dead-code) and the
  two filed-not-fixed TimeInput follow-ups that belong here (the clear-both-fields writeback that never fires
  `if (minutes || hours) setVal(...)` at `TimeInput.tsx:61-64`, latent-but-reachable since F1). A concrete plan
  will be presented to the owner before heavy implementation spend, since this is a large owner-scoped refactor.
  **Worktree audit (no forgotten/unmarked work):** the three live worktrees each match their `[P]` board rows
  with real committed work + open PRs — f4 = #246, i1 = #247, i3 = #245; all other local branches are merged/
  stale/the known off-board `moderation-pr-c-ratelimiter` orphan. `development` in sync with origin (0/0) before
  this append. Worktree not yet created.
- **2026-07-07** — **I3 merged** ([#245](https://github.com/jclind/prepify/pull/245), merge commit `2456a08`,
  `worktree-feat+i3-autocomplete-index` torn down). **What landed:** `/api/searchAutoCompleteRecipes` went from
  two tiers (exact `$regex` substring → capped in-process fuzzy scan) to **three** — a new index-backed `$text`
  word/stem tier slots between them, backed by a `{ title: 'text' }` index added to `ensureIndexes()` in
  `server/db.js`. Correctly-spelled queries — including **out-of-order multi-word** ones the adjacent-substring
  pass structurally can't match (`"basil salmon"` → *Grilled Salmon with Tomatoes & Basil*) and **stemmed**
  forms (`grilling`→grill←grilled) — now serve off the index and skip the `FUZZY_CANDIDATE_CAP = 1000` scan
  entirely; the O(n) Levenshtein fallback still runs but only when tiers 1–2 leave slots open, i.e. genuine
  typos `$text` can't stem-match (`chikcen`→*…Chicken…*). A shared `addUnique` accumulator dedupes by `_id`
  across all three tiers and caps at `AUTOCOMPLETE_LIMIT = 8`; `RECIPE_VISIBLE` is preserved in every tier.
  **Safety:** user input is stripped of `$text` phrase (`"`) and per-term negation (leading `-`) operators via a
  new `toTextSearch` sanitizer (else `salmon -grilled` would *exclude* grilled) — the exact tier keeps its
  `escapeRegex`; and the `$text` tier is `try/catch`-guarded so a missing/deferred text index **degrades to the
  fuzzy scan rather than 500-ing** the endpoint (logs `[autocomplete] $text search unavailable: …`). **Design
  call:** Mongo `$text` over Atlas Search per owner (low urgency at today's catalog size); one text index per
  collection, `title` is the only autocompleted field. **Verified:** full server Jest suite 747/747 (adds a
  stemmed-match test that isolates tier 2 — `grilling`/`Grilled Salmon` scores 0.625 < the 0.7 fuzzy threshold,
  so only `$text` can surface it — and an index-absent degradation test that drops/recreates the text index).
  Runtime-verified live against the dev API: all three tiers, operator-sanitization probes, regex-injection
  (`.*`/`.+` → `[]`, no catalog dump), the 8-cap, and graceful degradation (dropped `title_text` → `grilling`
  returns `[]` HTTP **200**, not 500; recreated → match returns). **Filed-not-fixed (no action, by owner
  decision):** the `{ title: 'text' }` build is `await`ed in `ensureIndexes()`, so it blocks startup readiness —
  benign at current sub-second scale, and uniquely safe to defer because the route degrades gracefully without
  it (unlike the browse index); the documented trigger to revisit is the whole `ensureIndexes()` set going
  non-blocking if the collection ever grows enough to stall a cold build. **Other live lanes untouched:** I1
  `[P]` #247, F4 `[P]` #246, R1 claimed — none touch `server/routes/recipes.js` or `server/db.js`. First Wave-4
  **I**-track done; `development` fast-forwarded to origin (0/0), no concurrent board commits to rebase.
- **2026-07-07** — **F4 merged** ([#246](https://github.com/jclind/prepify/pull/246), merge commit `b7f1384`) → `[x]`.
  Dropped the redundant `<h3 class='sr-subhead'>Change password</h3>` (`AccountSection.tsx:188`): the
  change-password subsection in **Settings → Account & Security** is already self-describing — its fields carry
  their own labels (*Current / New / Confirm password*) and the **Update password** button names the action — so
  under the governing `<h2>Account & Security</h2>` the extra `<h3>` just restated the button. Kept the
  `.sr-subsection` wrapper (its `border-top` divider) so the block retains its visual grouping; **`Connected
  accounts` keeps its subhead** (it labels a passive, display-only provider list with no self-describing control).
  Repointed the federated-account *"hides the change-password section"* test off the removed heading text onto the
  block-unique **New password** field label so it stays meaningful. **Reclaim provenance:** the prior F4 `[~]` was
  an orphaned claim-only step from `45682f4` (docs commit that never created a worktree — the claiming session had
  pivoted to F5); verified abandoned (no branch/PR/ref anywhere) before reclaiming under owner authorization.
  **Verified:** gates — `tsc` clean, Vitest **568 passed / 2 skipped** (77 files, `AccountSection` 25/25), build
  clean; **runtime `/verify`** — drove the real **signup → create-username → Settings → Account & Security** flow
  in headless Chromium against dev infra to mint a genuine `password`-provider session (the Cypress test user has
  no password provider so `cy.login()` can't reach the block), confirmed the DOM has no "Change password" subhead
  while all password fields + **Update password** + the *Connected accounts* heading render, and probed the block's
  validation live (empty-current → "Current password required"; mismatch → "New passwords do not match" on both
  fields); throwaway dev account + Mongo username reservation cleaned up afterward, 0 console errors. **Follow-up
  filed-not-fixed:** the heading asymmetry (password subsection now divider-without-heading vs *Connected
  accounts*'s divider+heading) is inherent to the owner's "this heading is redundant" call — a separate
  visual-design decision. **Swept-in:** this same commit carries the concurrent **I3** session's truthful
  `[P]`→`[x]` #245 flip + its status-log/BACKLOG entries (I3 genuinely merged `2456a08`; rows line-distinct from
  F4's) — `development` was fast-forwarded to origin `b7f1384` (my F4 merge) with the I3 doc edits preserved before
  this append. **Wave 2's active items are all landed** (F1–F5 merged; **F6** remains `[ ]`, intentionally deferred
  into R2). Other live lanes untouched: I1 `[P]` #247, R1 claimed.
- **2026-07-07** — **I1 merged** ([#247](https://github.com/jclind/prepify/pull/247), squash `2270777`). Responsive
  recipe-image variants: a bucket-agnostic URL helper (`src/util/recipeImageVariants.ts`) derives a token-less
  WebP `srcset` (400/800/1600w) from the stored original URL, wired onto the browse-card thumb (`RecipeCard.tsx`)
  and the SingleRecipe hero (`SingleRecipe.tsx`) — the latter is **C3's deferred hero `srcset`**, landed here.
  Backend is the owner-gated **Firebase Resize Images** extension pinned in `firebase.json` +
  `extensions/storage-resize-images.env` (same-dir variants ⇒ no `storage.rules` change; runbook in
  `docs/IMAGE_PIPELINE.md`). **Ships inert:** `VITE_IMAGE_VARIANTS_ENABLED` defaults off (no `srcset`, zero
  behaviour change) and even flag-on keeps the original as `<img src>` with a per-image `onError` fallback, so a
  missing/un-backfilled variant never shows a broken image. **Owner follow-ups (filed-not-fixed):** install the
  extension on dev then prod (Blaze), backfill existing images, VERIFY the variant naming is `<stem>_WxH.webp`
  (the one thing the frontend can't self-check — see runbook §2), then flip the flag. **Verified** pre-merge:
  CI green (Vitest/Supertest/typecheck+build/Cypress all pass) + a runtime Playwright pass — flag **off** = 0
  variant requests / no `srcset` (identical to pre-I1); flag **on** = `srcset` emitted, browser selects the
  DPR-appropriate variant, and 9 malicious `recipeImage` payloads (HTML/attr/`javascript:`-injection, path
  traversal, malformed `%`-encoding, 9 KB URL) all rendered inert (no XSS/throw). **Local code review:** clean,
  no blocking issues. **Other live lanes untouched:** R1 claimed. **I2** (uid-key recipe images) is the natural
  next pair — keep resized variants in the same directory as their original if I2 re-keys the path.
- **2026-07-07** — **I2 claimed** (`worktree-feat+i2-uid-key-recipe-images`). Claim recorded directly on
  `development` (same convention as S4–S7/F1–F5) so concurrent sessions see the lane taken. Scope: recipe-image
  uploads land at `recipeImages/${imageFile.name}` (`src/api/recipes.ts:188`), keyed by the raw filename — so
  (a) two users uploading `photo.jpg` collide/overwrite and (b) `storage.rules:27-32` can only auth-gate the
  path, not scope writes to the owner (any signed-in user can overwrite/delete any recipe image). Re-key new
  uploads to `recipeImages/${uid}/${uuidv4()}` (both `AuthAPI.getUID()` and `uuidv4` are already imported in
  `recipes.ts`) and tighten the Storage rule to `request.auth.uid == uid` (mirroring the uid-scoped
  `profilePhotos/{userId}` at `:15-21`). **Constraint from I1** (#247, just merged): the owner-gated Firebase
  Resize Images extension writes variants in the *same directory* as the original, so the new `{uid}/` prefix
  must keep original + variants co-located (no separate variants path / rules split). Migrating existing
  filename-keyed objects is an owner-gated ops step (like I1's backfill) — the code re-key + rule tightening is
  the deliverable. **Disjoint from the one in-flight lane:** R1 (`src/pages/AddRecipe/**`) touches neither
  `src/api/recipes.ts` nor `storage.rules` (verified against its branch diff); F6 deferred into R2, C1 subsumed
  by R1. Verified the bug is still present, no forgotten/unmarked worktree exists (only R1 is live, on its
  marked track), and `development` in sync with origin (0/0) before claiming. Worktree not yet created.
- **2026-07-07** — **R1** implemented in `worktree-feat+r1-addrecipe-refactor` → PR
  [#248](https://github.com/jclind/prepify/pull/248) opened (`[P]`). The **create-recipe refactor**, owner-scoped
  to *moderate* (hook + section components), one lane, sequenced commits, **subsuming the live C1 cluster**.
  **Structural (behaviour-preserving), three commits:** (1) `recipeFormValidation.ts` — pure
  `validateRecipeForm(state) → errors` + `isRecipeFormValid`, lifted verbatim from the in-component `validate()`
  (same messages/rules; cook time, cuisine, diet stay optional), +8 unit tests; (2) `useRecipeForm.ts` — all form
  logic out of the 579-line god component into a hook: field state is a **typed `useReducer`** whose `SET_FIELD`
  supports the useState updater-fn form so child setters keep their `Dispatch<SetStateAction<T>>` contract
  (Ingredients/Instructions containers rely on functional updates), and the hook owns the draft
  hydration/URL-sync/validation effects + draft-autosave wiring + `handleSubmit`; ancillary UI/status state stays
  `useState`; (3) `FormField.tsx` — collapses the repeated `<div className='X input-field'>`+`SectionHeader`+inline
  error+control scaffold into one wrapper, **byte-identical DOM** (classes/header/error/aria) so CSS+tests are
  untouched. Net `AddRecipe.tsx` **579 → 257 lines**, purely presentational. **C1 folded in:** TimeInput
  clear-both-fields fix (emptying both fields now propagates `null` instead of silently keeping the stale time on
  edit — the `if (minutes||hours)` writeback never fired the all-empty case; gated behind a `hasUserEdited` ref so
  the pre-hydration render can't be mistaken for a user clear; closes the F1-filed follow-up) +2 tests;
  `/add-recipe` `noindex` meta (matches Account/Settings/CreateUsername); Cuisine/MealType selector unit tests
  (+12, incl. the fixed meal-type placeholder regression); `updateIngredients` +7 tests and removal of the
  long-dead commented `mixedToDecimal`/`decimalToFraction` block (the function is **live** — SingleRecipe servings
  stepper, not dead). **Deferred (filed-not-fixed):** the two *subjective visual* C1 items — dropdown/FormInput
  uniformity + group-label styling — are brand/design calls (the dropdowns' orange focus/hover was a deliberate
  recent `recipeSelectStyles.ts` fix vs FormInputs' teal `$secondary` per C5; converging them changes
  brand-orange→teal, owner-owned territory), left for a design pass. **Verified:** `tsc` clean, `npm run build`
  clean, Vitest **597 pass / 2 skip** (+29 new) incl. the 25-case `AddRecipe` suite that mounts the real
  component → `useRecipeForm` (real reducer/validation/effects) + the draft-resume flows; the authed
  real-component `addRecipe.cy.ts` (13 tests) runs as a **required CI check** and every DOM/class hook it selects
  (`.prep-time`/`.course`/`.cuisine`/`.instructions`/`.submit-btn` + all placeholders) is preserved by the
  FormField refactor (statically verified) — a full local Cypress run needs the reserved 3000/4000 ports +
  Admin token-minting, disproportionate for a behaviour-preserving refactor, so the authed E2E rides CI.
  **`[P]` flip recorded on `development` directly** (not the lane branch), same convention as C2–C5/I1/I3 — keeps
  backlog edits off the PR. **Anti-race:** a concurrent session claimed **I2** (`src/api/recipes.ts` +
  `storage.rules`) mid-lane — disjoint from R1 (`src/pages/AddRecipe/**`), its claim already committed to
  `development`; my R1 row + this entry are line-distinct. `development` was 0/0 with origin before this append.
- **2026-07-07** — **R2 claimed** (`worktree-feat+r2-account-refactor`). Claim recorded directly on
  `development` (same convention as S4–S7/F1–F5/C2–C5/R0/I3/F4/I1/R1) so concurrent sessions see the lane taken.
  **Third Wave-5 lane, and the last substantive open track** — the board is otherwise drained: **C1** is
  subsumed by **R1** (folded into #248), and **F6** ("defer to R2") folds into *this* lane. **Owner-authorized:**
  with R1 being landed/verified in a separate session, the Wave-5 "refactors serialize" guidance is moot here
  because R2's domain is **disjoint** from R1's — verified R1 #248's diff touches only `src/pages/AddRecipe/**` +
  its `src/test/*` selectors + `src/util/updateIngredients.ts`, **nothing** under `src/pages/Account/**` (R2's
  20-file exclusive domain: `Account.tsx`/`.scss`, `components/{accountTabs,SegmentedNav,ProfileControls,LevelCard,
  AchievementsModal}`, and the `Drafts`/`SavedRecipes`/`UserRatings`/`UserRecipes` sub-pages). **Scope (to be
  finalized in-lane against `docs/CONVENTIONS.md` + the planning docs, and presented to the owner before heavy
  implementation spend, per the R1 precedent):** the account-page refactor following the R0 standard, folding in
  the deferred **F6** (Saved/Ratings SegmentedNav polish). Overlaps the *already-merged* **C2** — `accountTabs.tsx`
  + the `ACCOUNT_*_PATH`/`activeAccountTab` route single-sourcing already landed, so R2 builds on it rather than
  colliding. **Worktree audit (no forgotten/unmarked work):** the two live worktrees each match their board rows —
  **I2** `[~]` (`feat+i2-uid-key-recipe-images`) is genuinely mid-implementation (uncommitted `src/api/recipes.ts`
  + `storage.rules` + `docs/IMAGE_PIPELINE.md` edits in its worktree, its scope files — correctly claimed, left
  untouched); **R1** `[P]` #248 (`feat+r1-addrecipe-refactor`) is CLEAN/all-6-checks-green/MERGEABLE, being landed
  elsewhere. The four stale local branches are merged; `moderation-pr-c-ratelimiter` is the known off-board orphan.
  `development` in sync with origin (0/0) before this append. Worktree not yet created.
- **2026-07-07** — **I2** implemented in `worktree-feat+i2-uid-key-recipe-images` → PR
  [#249](https://github.com/jclind/prepify/pull/249) opened (`[P]`). Recipe-image uploads landed at
  `recipeImages/{imageFile.name}` (`src/api/recipes.ts`), keyed by the **raw filename**, so (a) two users'
  `photo.jpg` collided/overwrote and (b) `storage.rules` could only *auth-gate* the path — any signed-in user
  could overwrite/delete **any** recipe image. Re-keyed uploads to `recipeImages/${uid}/${uuidv4()}` (`uid` from
  `AuthAPI.getUID()`, both already imported; **fails closed** if no uid rather than falling back to an unscoped
  path; no extension — Firebase sets `contentType` from the `File` and the I1 helper derives the srcset stem
  regardless). Tightened `storage.rules`: new `match /recipeImages/{uid}/{imageId}` enforces
  `request.auth.uid == uid` + 5 MB + `image/*` (mirrors `profilePhotos/{uid}`) and covers the I1 resize
  **variants** (same `{uid}/` dir) for public read; the legacy one-segment `match /recipeImages/{imageId}` (disjoint)
  is kept publicly **readable** so un-migrated images still render but **write-denied**, closing the old flat-path
  overwrite gap. **I1 compatibility preserved:** `RESIZED_IMAGES_PATH` stays empty (variants co-located under
  `{uid}/`); `INCLUDE_PATH_LIST=/recipeImages` leading-segment match still catches nested originals; server
  `parseStorageUrl` decodes the whole `/o/<enc>` segment so moderation/delete are depth-agnostic (**no server
  change**) — config/doc comments updated (`extensions/storage-resize-images.env`, `docs/IMAGE_PIPELINE.md`).
  Tests: `RecipesApi.test.ts` asserts the exact uid-keyed `ref` path + fail-closed throw; `firebaseStorage.test.js`
  covers nested-path extraction. Gates: `tsc` clean, Vitest **579 passed / 2 skipped**, `npm run build` clean,
  server Jest green. **Rules exercised under the Firebase Storage rules emulator — 11/11** (owner write; cross-uid,
  anon, oversize, non-image, legacy-flat writes all denied; public read on original + `_400x400.webp` variant +
  legacy; `profilePhotos` regression). **Owner-gated (ships inert like I1):** `firebase deploy --only storage`
  (dev→prod) + migrate existing filename-keyed objects to the uid path — until then the deployed flat rules keep
  today's uploads working. **Off-board note (pre-existing, not fixed):** `deleteRecipeImage` removes only the
  original, so a deleted recipe orphans its I1 resize variants (latent since I1, independent of this re-key). Lane
  disjoint from the two live tracks (R1 `AddRecipe`, R2 `Account`).
- **2026-07-07** — **R2** implemented in `worktree-feat+r2-account-refactor` → PR
  [#250](https://github.com/jclind/prepify/pull/250) opened (`[P]`). The **account-page refactor** — owner-scoped to
  **structural, behaviour-preserving** (F6 restyle deliberately excluded, see below), following `docs/CONVENTIONS.md`,
  four sequenced commits. **(1) `usePaginatedLoadMore`** (`src/pages/Account/usePaginatedLoadMore.ts`): the load-more
  state machine (page cursor, page-0-replaces/later-pages-append accumulation, `isMore` off `totalCount`,
  flash-guarded skeleton gate) was **triplicated** across the Saved/Ratings/Your-Recipes tabs — collapsed to one
  typed hook exposing primitives + a convenience `showList`; +5 unit tests. **(2) Wired all three list tabs** onto it:
  `UserRecipes`/`UserRatings` (DOM/CSS untouched, each keeps its exact `showList` gate incl. the `dataHasItems`
  flash-guard the two carry and SavedRecipes doesn't) and `SavedRecipes` (kept its collections/search/sort chrome,
  `blankSlate` logic, and the **F3 `useCallback(refreshAfterMutation)` memo** — the four `setCurrPage(0)` reset sites
  now route through the hook's `reset()`; no-flash-guard `showList` preserved byte-for-byte). **(3) Account shell
  tidy:** lifted the four header reads (username/profile/counts/gamification) + derived display strings into
  `useAccountData` and the newly-unlocked achievements toast into `useAchievementsToast` — `Account.tsx` **204 → 126
  lines**, now presentational. Net +426/−201 across 8 files. **F6 closed as stale (owner-confirmed):** the account
  section nav F6 names was **already redesigned** (#136 vertical rail, 2026-06-14) and token-normalized after; the F6
  line was a bulk backlog-seed added 2026-06-17 (three days *after* the rail shipped) with no concrete defect behind
  it — so R2 subsumes it by closing it, not restyling. **Verified:** gates — `tsc` clean, Vitest **582 passed / 2
  skipped** (577 baseline + 5 new hook tests), `npm run build` clean (eslint passes); **runtime `/verify`** (headless
  Chromium vs the running dev app, custom-token auth via `__cy_signIn__`) — authed `/account` rendered the shell + all
  four tabs with correct active-tab tracking and **zero console errors**, and the load-more path was driven against the
  **real** Saved component/hook over a **stubbed** `getSavedRecipes` multi-page payload (6 → Load-More → 9 accumulated,
  button hides at `totalCount`; search → reset-to-page-0 + refetch → 1 filtered, button gone; clear → 6 restored) —
  **no dev-DB writes / no mutation of the shared Cypress user** (chose the network-stub over seeding `test-cypress-user`,
  which has no saved/rated/created data and is used by CI). **`[P]` flip + F6 stale-closure recorded on `development`
  directly** (not the lane branch), same convention as C2–C5/I1/I3/R1 — keeps backlog edits off the PR. **Disjoint from
  the one live lane:** I2 (`src/api/recipes.ts` + `storage.rules`) — R2 owns `src/pages/Account/**`; R1 (`AddRecipe`)
  already merged/landing. `development` was 0/0 with origin (a sweep had carried the R2 claim + R1 doc entries up)
  before this append.
- **2026-07-07** — **R2 merged** ([#250](https://github.com/jclind/prepify/pull/250), merge `ecd23d7`, all 6 checks
  green) into `development`; worktree torn down. The load-more state machine that was triplicated across the Saved /
  Ratings / Your-Recipes tabs is now one typed, unit-tested hook (`usePaginatedLoadMore` — page cursor,
  page-0-replaces / later-pages-append accumulation, `isMore` off `totalCount`, flash-guarded skeleton gate), and the
  `Account` shell's data + achievements-toast were lifted into `useAccountData` / `useAchievementsToast` so `Account.tsx`
  is presentational (204→126 lines). Behaviour-preserving (structural-only): per-tab flash-guard differences kept
  (Saved retains its own inline `recipes.length>0 || isLoading` gate; the other two consume the hook's `showList`),
  distinct cache-key prefixes intact, F3 `refreshAfterMutation` memo preserved (stable `reset` identity). **Closed
  F6 as stale** (nav already redesigned #136 + token-normalized; no concrete defect) — `[dropped]` in both docs.
  Verified pre-merge via the running dev app (headless, custom-token auth): shell + all four tabs render, load-more
  accumulates/hides at `totalCount`, search resets to page 0 and refetches, zero console errors — no shared-user/DB
  writes (network-stub). Local code review found no correctness issues; three non-blocking notes filed-not-fixed
  (dropped defensive `Number(totalCount)` cast — still safe via JS coercion; unused `page` export; pre-existing
  load-more skeleton-swap while a never-cached page fetches — out of scope, carried forward untouched).
- **2026-07-07** — **R1 merged** ([#248](https://github.com/jclind/prepify/pull/248), merge `8b652fd`, all 6 checks
  green) into `development`; worktree torn down. The 579-line `AddRecipe.tsx` is now a presentational shell (257
  lines) over three extracted units: `useRecipeForm` (a `useReducer`-backed hook owning all field state, draft
  autosave/hydration/URL-sync, validation, and submit orchestration — with per-field setters that preserve the
  `Dispatch<SetStateAction<T>>` contract so `React.memo` child boundaries stay stable), a **pure**
  `recipeFormValidation` module (one source of truth for the field-error map, unit-testable in isolation), and a
  `FormField` section wrapper (collapses the header/error/control boilerplate every field repeated). Behaviour-
  preserving except one intended bug fix carried over from F1's review: **TimeInput now propagates `null` when the
  user clears both fields** (previously the all-empty writeback branch never fired, so clearing a time on edit left
  the stale value and the required-guard kept passing) — guarded by a `hasUserEdited` ref so the pre-hydration empty
  render can't be mistaken for a user clear. Added 38 tests (validation rules, TimeInput hydrate/clear regressions,
  Cuisine/MealType selector value↔option mapping, `updateIngredients` rescale). **Folded in part of C1** (noindex on
  `/add-recipe`, the two selector test suites, `updateIngredients` test + dead-code prune); **C1's three visual smalls
  stay open** (dropdown/`FormInput` uniformity, summary-bar sticky, group-label styling) → C1 flipped to `[~]` for a
  small tail lane. Verified pre-merge via the running dev app (headless, fresh user, custom-token auth): create flow
  publishes, validation gates + clears correctly, TimeInput clear-both invalidates, double-submit guarded, draft
  resume rehydrates, XSS payloads escape (React default) — all on dev infra. Local code review + full suite (597
  pass / 2 skip, tsc clean) green; whitespace-only-title guard gap left filed-not-fixed (pre-existing `!title` vs
  `.trim()`, BACKLOG.md Bugs, low). Board/doc edits committed on `development` in the main checkout, not the lane
  branch (same convention as C2–C5/I1/I3/R2).
- **2026-07-07** — **I2 merged** ([#249](https://github.com/jclind/prepify/pull/249), merge `5bab02e`, all 6 checks
  green) into `development`; worktree torn down. Recipe-image uploads are now keyed by owner uid at
  `recipeImages/{uid}/{uuid}` (was `recipeImages/{filename}`, which let two users' `photo.jpg` collide and carried no
  uid for the rules to scope on) — a random `uuid` makes the object collision-proof so the original filename is
  dropped (uploads are now **extensionless**). `uploadRecipeImage` **fails closed** (throws before touching the SDK)
  when there's no authenticated uid. `storage.rules` now enforces owner-scoped writes on the two-segment path
  (`request.auth.uid == uid`, mirroring `profilePhotos/{uid}`) and **denies** writes to the legacy one-segment flat
  path while keeping it publicly readable, so un-migrated recipes keep rendering. This completes the I1/I2 image pair:
  the Resize Images extension keeps writing variants into the same `{uid}/` directory (config unchanged — leading-
  segment `INCLUDE_PATH_LIST` match + empty `RESIZED_IMAGES_PATH`), covered by the two-segment read rule. **Inert on
  the live deployment until the owner runs the rollout** — the re-keyed client 403s against the still-deployed flat
  rules, so `storage.rules` and the client must deploy together, followed by the flat→uid object migration; both are
  documented in the new **"Runbook — I2 uid re-key rollout"** section of `docs/IMAGE_PIPELINE.md`. Verified pre-merge
  at two real runtime surfaces: a real-app upload captured the `recipeImages/{uid}/{uuid}` request (403 under the old
  deployed rules, as designed) and an 11-scenario `@firebase/rules-unit-testing` emulator matrix (owner-write allow,
  cross-uid deny, unauth deny, oversize/non-image deny, legacy read-allow/write-deny) went 11/11. Local code review
  found no correctness issues; the PR also folded in a fix to I1's variant-naming doc example (the helper's last-dot
  split already handled the now-extensionless `{uuid}` stem — doc/comment only, no code change). Server delete/
  moderation path needed no change (`parseStorageUrl` decodes the whole `%2F`-encoded nested path; added a regression
  test). Board/doc edits committed on `development` in the main checkout, not the lane branch (same convention as
  C2–C5/I1/I3/R1/R2).
- **2026-07-08** — **`exportMyData` own-recipes/drafts admin-stamp leak claimed** (`worktree-feat+export-own-recipes-projection`).
  Claim recorded directly on `development` (same convention as S4–S7/F1–F5/C2–C5/R0–R2/I1–I3) so concurrent sessions see the
  lane taken. **The Wave-1–5 board is fully drained** (all tracks `[x]`/`[dropped]`; C1's remaining tail is owner-owned
  brand/design calls) — this is a `BACKLOG.md` **Bugs**-section follow-up filed 2026-07-03 in the S2 review, the *last*
  unprojected account read in the #397/#446 recipe-projection leak class. Scope: `GET /exportMyData` (`server/routes/auth.js:346-347`)
  returns the owner's own `recipes`/`drafts` via `find({ userId: uid }).toArray()` with **no projection**, so the six internal
  admin stamps (`moderatedBy`/`moderatedAt`/`featuredBy`/`featuredAt`/`publishUpdatedBy`/`publishUpdatedAt`) on any recipe an admin
  ever moderated/featured leak into the JSON the non-admin owner downloads. Fix per the item's recommendation: strip **just** those
  six stamps (a shared `RECIPE_INTERNAL_STAMPS` exclusion in `server/util/recipeFields.js`, which already names them) while keeping
  the full user-authored body — an export should stay higher-fidelity than a public card, so *not* the `publicRecipeProjection`
  card whitelist the saved-recipe half (`:371`) uses. Verified still present against the tree + `development` in sync with origin
  (0/0) before claiming; no live worktree/branch matches (nothing silently in flight). Disjoint server-only lane (`auth.js` +
  `recipeFields.js`), Jest-backed. Also noted (not claimed): the whitespace-only recipe-title guard (`recipeFormValidation.ts:40`,
  `!form.title` w/o `.trim()`) remains the next open follow-up; BACKLOG.md:506 (numeric/array server validation) is *partially*
  closed by S1 #228 (numeric clamps + per-element caps shipped; array-shape bounding may remain) — left un-ticked. Worktree not yet created.
- **2026-07-08** — **`exportMyData` own-recipes/drafts admin-stamp leak** implemented → PR
  [#251](https://github.com/jclind/prepify/pull/251) opened (`[P]`). Added a shared `RECIPE_INTERNAL_STAMPS` constant
  (`server/util/recipeFields.js`) naming the six admin stamps once + a derived `recipeInternalStampsExclusion`
  (`{ field: 0 }`), and applied it as the projection on both the `recipes` and `recipeDrafts` finds in `GET /exportMyData`
  (`server/routes/auth.js`). **Exclusion, not the card whitelist** — an export stays higher-fidelity than a public card, so
  the owner's own body is kept in full minus only the six admin-uid stamps; the saved-recipe half is untouched (still
  `publicRecipeProjection`, since those are other users' recipes). Verified: extended the auth Jest suite with an
  own-recipes/drafts regression (seeds all six stamps + a non-whitelist `description`, asserts stamps gone from both arrays
  while the body incl. `description` survives — proves exclusion-not-whitelist); full server Jest **32 suites / 749 tests**
  green; server boots (`Connected to MongoDB`) + endpoint routes (401 unauth) with the new wiring. The worktree ran on
  ports client 3002 / server 4001 (main 3000/4000 untouched). `[P]` flip recorded on `development` in the main checkout
  (not the lane branch), same convention as C2–C5/I1–I3/R1–R2. Closes the last unprojected account read in the #397/#446
  leak class. **Next open follow-up remains the whitespace-only recipe-title guard** (`recipeFormValidation.ts:40`).
- **2026-07-08** — **`exportMyData` own-recipes/drafts admin-stamp leak merged** ([#251](https://github.com/jclind/prepify/pull/251),
  merge `4dbbf82`, all 6 checks green) into `development`; worktree torn down. `GET /exportMyData` returned the owner's own
  `recipes`/`drafts` as raw Mongo docs, so any recipe an admin ever moderated/featured leaked the six internal admin stamps
  (`moderatedBy`/`moderatedAt`, `featuredBy`/`featuredAt`, `publishUpdatedBy`/`publishUpdatedAt` — admin Firebase uids) into the
  JSON the non-admin owner downloads. Fixed with a shared `RECIPE_INTERNAL_STAMPS` constant (`server/util/recipeFields.js`,
  single source of truth for what the public whitelist also excludes) + a derived `recipeInternalStampsExclusion` (`{ field: 0 }`)
  applied as the projection on both owner finds — an **exclusion, not the card whitelist**, so an export stays higher-fidelity
  (full authored body) minus only the admin PII. Saved-recipe half untouched (still `publicRecipeProjection` — other users' recipes).
  **Verified two ways:** extended the auth Jest suite with an own-recipes/drafts regression (seeds all six stamps + a non-whitelist
  `description`, asserts stamps gone from both arrays while the body incl. `description` survives — proves exclusion-not-whitelist);
  full server Jest **32 suites / 749 tests** green; **plus a live `/verify` run** — minted a real Firebase ID token through the
  actual `verifyToken` middleware, seeded a stamped own-recipe+draft in dev Mongo, hit the running endpoint (200) and confirmed
  `LEAKED stamps = (none)` on both while `title`/`description`/`ingredients`/`status` were retained, then cleaned up docs + the
  throwaway Auth user. **Closes the #397/#446 recipe-projection leak class** (last unprojected account read). No follow-ups filed.
  **Board fully drained; the next open BACKLOG.md Bugs follow-up is the whitespace-only recipe-title guard** (`recipeFormValidation.ts:40`,
  `!form.title` w/o `.trim()`).
- **2026-07-08** — **whitespace-only recipe-title guard claimed** (`worktree-feat+whitespace-title-guard`). Claim recorded directly on
  `development` (same convention as the S/F tracks + the #251 follow-up) so concurrent sessions see it taken. Scope (BACKLOG.md:61,
  filed off the R1 runtime verification): an all-spaces title (`"     "`) is truthy, so the client's `!form.title` check
  (`src/pages/AddRecipe/recipeFormValidation.ts:40`) and the server's `val === ''` emptiness test
  (`validateRequiredRecipeFields`, `server/util/recipeLimits.js:63-71`) **both** pass it → a recipe publishes with a blank `<h1>`.
  Fix: guard the client on `!form.title.trim()` (+ trim the submitted payload) and make the server treat a whitespace-only required
  string as missing (defence-in-depth). **Disjoint from the in-flight C1-tail lane** (`worktree-feat+c1-tail-audit`, AddRecipe *styling*
  — `recipeSelectStyles.ts` + `_exports.module.scss`): this touches the validation module + server bounds, not those files, so no
  collision despite both being AddRecipe-adjacent (the item itself authorizes "a small F-track"). Verified both halves still present
  and `development` in sync with origin (0/0) before claiming. Worktree not yet created.
- **2026-07-08** — **whitespace-only recipe-title guard** implemented in `worktree-feat+whitespace-title-guard` → PR
  [#253](https://github.com/jclind/prepify/pull/253) opened (`[P]`). Fixed at **both** layers: client `validateRecipeForm` now
  trims before the presence check (`!form.title.trim()`, length cap on the trimmed value) and `useRecipeForm.handleSubmit` trims
  the title in the `formData` payload (covers create + edit); server `validateRequiredRecipeFields` treats a whitespace-only
  required string as missing (defence-in-depth — drafts untouched, they use `validateRecipeBounds` only). +regression tests
  (`recipeFormValidation.test.ts` whitespace case; new `server/__tests__/recipeLimits.test.js` pinning the predicate). Gates:
  `tsc` clean, Vitest **614 pass / 2 skip**, `build` clean, server Jest **753/753** (incl. the `recipes.test.js` route-level
  `POST /addRecipe` "Missing required fields" 400 that exercises the server predicate through the real Express app). Runtime
  surface verified through the two-layer test suites driving the exact `"     "` input through the production validator + predicate
  (a live authed dev-Mongo POST would need seeding an active user + Firebase user + image — disproportionate for this low-sev
  data-quality guard). Disjoint from the in-flight C1-tail styling lane; no collision.
- **2026-07-08** — **C1-tail lane claimed** (`worktree-feat+c1-tail-audit`) to finish the C1 AddRecipe cluster
  (the last `[~]` track on the board). Approached as an **audit** — the owner had already done the bulk of the
  create-recipe visual overhaul, so each of the three remaining smalls was re-checked against the current tree
  (post-R1 #248 / #204 FormInput-converge / the type-scale + hover + focus-ring sweeps) plus the git history of
  the exact files. Verdict: **① dropdown/`FormInput` uniformity — genuinely still live** (the selects' only
  substantive touch, `e274b33`, just deduped the three copies + fixed the orange-hover bug; it never harmonized
  them with the `compact` field — objective mismatch: 2px default-grey border vs 1px `$tertiary-text`, orange
  focus w/ no ring vs teal `$secondary` + glow, default radius/height vs the token/40px). **② summary-bar
  sticky — still true but an explicit design decision** (`position: sticky; bottom:0; margin-top:auto`
  unchanged since #164; not a regression; owner keeps release-at-end). **③ group labels — subjective, and the
  view-side already reads intentional** post-overhaul. Per the owner's call: **fix ① only; close ②/③ as decided,
  no code change**, so C1 stops lingering as `[~]`.
- **2026-07-08** — **C1-tail ① implemented** in `worktree-feat+c1-tail-audit`. `recipeSelectStyles.ts` now
  mirrors the shared `FormInput` `compact` field: teal `$secondary` focus border + the `@mixin focus-glow` halo
  (was orange `$primary`, no ring), 1px `$tertiary-text` resting border (was a 2px react-select default grey),
  the `$border-radius` token (10px), a 40px `min-height`, a 1rem `valueContainer` inset, and no orange hover
  shift (the text fields give none). Three tokens (`secondary` / `borderRadius` / `focusGlow`) surfaced through
  `_exports.module.scss` so the values stay single-sourced with the SCSS (build output confirmed
  `secondary:#00adb5`, `borderRadius:10px`, `focusGlow:0 0 0 3px rgba(0,173,181,0.15)`). Gates: `tsc` clean,
  `npm run build` clean, Vitest **613 passed / 2 skipped** (83 files, unchanged). **Verified visually** via an
  authed headless pass over `/add-recipe` (real signup → `/add-recipe`, playwright-core): resting, focused
  (teal border + glow), and selected states all now match the neighbouring `SERVINGS`/`TITLE` text fields; no
  console errors. Two-file diff (`recipeSelectStyles.ts` + `_exports.module.scss`). ②/③ ticked in `BACKLOG.md`
  as **decided — no change**. C1 cluster now fully resolved.
- **2026-07-08** — **C1-tail merged** ([#252](https://github.com/jclind/prepify/pull/252), merge `4bd0b73`,
  all 6 checks green — Backend / Frontend / Static / E2e / Fallow / GitGuardian) → `[x]`; worktree torn down.
  The one real fix: the Cuisine / Course / Diet `react-select` controls now mirror the shared `FormInput`
  `compact` field (1px `$tertiary-text` border, teal `$secondary` focus + `focus-glow` ring, `$border-radius`
  10px, 40px `min-height`, 1rem inset, no orange hover shift), with `secondary` / `borderRadius` / `focusGlow`
  single-sourced through `_exports.module.scss`. The other two C1 smalls closed as **decided, no code change**
  (summary-bar sticky = owner keeps release-at-end, not a regression; group labels = intentional post-overhaul).
  **Verified via `/verify`** before land: authed headless pass over the running `/add-recipe` (real signup),
  `getComputedStyle` confirming `1px solid rgb(102,108,117)` / `10px` / `40px` across all three selects, plus
  probes — hover stays neutral (no orange), the Diet multi-select grows gracefully with chips, the teal focus
  ring wraps the control even over chips, zero console errors. **Rebased onto `development` before merge** to
  clear a `BACKLOG_ROADMAP.md` status-log conflict (the #253 whitespace-title-guard claim had landed since the
  fork) — that `DIRTY` state had suppressed the `pull_request` CI workflow (only GitGuardian ran) until the
  rebase cleared it, the same trap S3 hit; post-rebase all six checks ran and passed. **This closes the C1
  cluster and drains the entire parallel backlog board** — every named track across Waves 1–5 is now `[x]`,
  `[dropped]`, or (I1/I2) merged-but-owner-gated; what remains is the Deferred/post-1.0/owner section. No
  follow-ups filed.
- **2026-07-08** — **whitespace-only recipe-title guard merged** → [#253](https://github.com/jclind/prepify/pull/253)
  (`e7318c9`), closing the last open BACKLOG.md Bugs follow-up. Shipped the two-layer fix from the PR-open entry
  above **plus a server-side title-trim added after review**: a code review flagged that the server *rejected* an
  all-blank title but still *persisted* `body.title` verbatim, so a direct (non-browser) API call could store a
  padded title like `"  Soup  "`. Added a shared `normalizeRecipeInput(body)` (`server/util/recipeLimits.js`) that
  trims the title in place, wired into **both** the create (`POST /addRecipe`) and edit (`PUT /editRecipe`) routes
  right after the required-field check and *before* the bounds check — so the length cap and the persisted value
  both see the trimmed title, matching the client. `typeof`-guarded so a non-string title can't throw; drafts stay
  untouched (`validateRecipeBounds` only). **Verified live at the real surface** (not just the test suites): drove
  the running dev API with a real minted Firebase token — POST `title:"  Live Probe Soup  "` persisted as
  `"Live Probe Soup"` read straight from dev Mongo (`client.db('prepify')`), then deleted via the API and removed
  the throwaway auth user (net-zero dev data). Gates green on the pushed commit: Backend Supertest, Frontend
  Vitest, Static (typecheck+build), E2e Cypress, Fallow, GitGuardian all pass; server Jest suite 134/134 on the
  two recipe suites (adds 3 `normalizeRecipeInput` unit cases). Remote branch deleted, worktree torn down.
- **2026-07-08** — **I2 recipe-image migration script merged** ([#254](https://github.com/jclind/prepify/pull/254),
  merge `c2e413d`, all 6 checks green) into `development`; worktree torn down. Ships the **migration half** of the
  I2 uid re-key rollout (the code half was #249): `server/scripts/migrateRecipeImagesToUid.js` moves already-uploaded
  flat `recipeImages/{filename}` objects under their owner's uid prefix (`recipeImages/{uid}/{uuid}`) and repoints
  `recipes.recipeImage`. Read-first ops script in the S6 mould — **dry-run by default**, `--apply` to write,
  `--delete-old` to purge the old object, `--id=`/`--limit=` for cautious/targeted runs. Per flat recipe: parse
  bucket+path (**mixed-bucket → copies within the object's own bucket**), resolve owner uid (`userId` →
  `authorUsername` → `usernames`), copy + ensure a Firebase download token + repoint at the tokened URL.
  **Idempotent** (already-uid paths skipped), **non-destructive by default** (old object kept, still public-read),
  per-object try/catch so a foreign/unreadable bucket is reported + skipped (exits non-zero if any failed).
  **Verified against dev** (`prepify-dev-58579`) with a controlled inject → `--apply` → assert → cleanup loop
  (10/10: copy+repoint, same-bucket, token-URL public-readable `200`, old-object retention, `--delete-old`,
  idempotent re-run, dry-run-writes-nothing; dev catalog restored to baseline) + a 7-case unit test
  (`server/__tests__/migrateRecipeImagesToUid.test.js`, pins `classifyImage` + `downloadUrl` encoding); full
  server Jest **34 suites / 763** green. `docs/IMAGE_PIPELINE.md` step 2 now points at the script. **Note:** dev's
  own catalog images live in the legacy `prepify-9b974` bucket the dev SA can't write, so a real dev `--apply`
  over them reports per-object failures (expected) — the real object moves happen at the **owner-run prod
  cutover** wherever the service account owns the target bucket. Not a new board track — this is owner tooling
  for the already-merged I2; the board stays drained.
- **2026-07-08** — **Wave 6 filed (Obsidian-note triage).** Jesse's running note (21 new items, filed
  2026-06-17→07-02) verified item-by-item with 7 parallel read-only agents. **7 already fixed** by the
  late-June/July work, several the same day they were filed: review kebab/report menus (#166), drafts
  action-row squish (`5d91e7a`), load-more unification (`2d99d3a`), Home "see all" (`d430ec1`), navbar
  Recipes hover (`b6305fc`), settings save-bar flash (`ready` gate in `ProfileSection`), and the delete-user
  "bucket" error (never a crash — best-effort catch + explicit-bucket branch predate the report; only the env
  remained → N7). **4 tracked/deferred elsewhere:** parser overhaul superseded by the v2 migration (#190);
  drop-Edamam already open (Deferred); Home orange-hover split is the owner's brand-orange recolor; avatar
  customizer → `FEATURE_IDEAS.md`. **Survivors boarded as N1–N7** (+ the reviewer-avatar fold-in to
  RELEASE_PLAN §D); item write-ups added to `BACKLOG.md` tagged *(triaged 2026-07-08)*. Also flipped the
  stale "Press `/` to focus search" Features line to `[x]` (shipped in C4 #238). No tracks started yet.
- **2026-07-08** — **N1 claimed** (main-checkout investigation, no worktree). Claim recorded directly on
  `development` (same convention as the Wave-1 S-tracks) so concurrent sessions see the lane taken. Verified
  first that Wave 6 was fully open (no N-track claim anywhere in the log, only the main checkout in
  `git worktree list`, the lingering `worktree-feat+*` branches are stale refs from torn-down Wave 1–5 lanes,
  `development` in sync with origin 0/0). N1 is **investigate-first** per rule 8 / the kickoff note — a dev-DB
  script run + data spot-check, *not* a code lane yet, so it runs solo in the main checkout rather than a
  worktree. Scope of the investigation: (1) run `server/scripts/backfillServingPrice.js` (dry-run) against the
  **dev** DB to measure stored-`servingPrice` drift and prove whether an `--apply` has ever landed; (2) pull
  the "$10 parfait" recipe's per-ingredient `totalPriceUSACents` and attribute the absurd total to a mis-parsed
  quantity/unit (`updateIngredients.ts`) vs a bad proxy gram-estimate vs stale v1-era stored prices — **then**
  decide the actual fix lane. No code changed under this claim yet.
- **2026-07-08** — **N1 investigation complete** (read-only, dev DB; all probes torn down, tree clean). Three
  findings, attributing the "$10 parfait" decisively:
  **(1) Zero `servingPrice` drift on dev.** `backfillServingPrice.js` dry-run over all **13** dev recipes:
  `would update: 0`, `unchanged: 13`, `skipped: 0`. So the stored `servingPrice` already equals the recompute
  from stored per-ingredient prices everywhere — the **PR #152 division bug (flat ~$1.00) does not manifest on
  dev**, and the *ops half* (the un-proven `--apply`) is a **no-op on dev**. (Prod may still carry pre-#152
  docs, but that bug's signature is a flat ~$1.00, not a $10 parfait — a separate thing.)
  **(2) The "$10 parfait" is real and is a bad price ESTIMATE, not a parse or division bug.** Recipe *"Yogurt
  and Fruit Parfaits"* (`63fe34ad3d057633b6e2970e`), `servingPrice` **$10.85** (= sum $43.41 / 4, so the
  math is internally correct). Its per-ingredient `parsedIngredient` quantities/units **all parsed correctly**
  (`1 cup` strawberries, `3 cup` yogurt, `1 pint` blackberries, `1 cup` granola) — so **not** a
  quantity/unit parse bug. The total is dominated by one line: **`1 cup strawberries` = `totalPriceUSACents`
  2533.86 → $25.34**, ~15–25× a sane price (1 cup ≈ 150 g ≈ $1–1.65). Yogurt ($8.09) and blackberries
  ($8.38) are also 2–3× high. Root cause = the enrichment's **gram-estimated proxy price** (the route comment
  in `ingredients.js` names it: *"v2 prices are gram-estimated floats"*), and the parfait's stored
  `ingredientData` is **v1-era** (`dateAdded` 1677013118622 = 2023-02-21, carries the legacy
  `names`/`dateAdded`/`originalName` shape) — stale enrichment that **won't self-heal** unless the recipe is
  re-saved/re-enriched under v2.
  **(3) It's the lone real offender on dev.** Of 13 recipes only 2 tripped the outlier flags; the second
  (*"Testing Title"*, `2 pound chicken breast` = $8.07) is a sane price on a throwaway test doc. Every other
  recipe's per-ingredient prices look plausible.
  **Side note:** a live re-enrich probe of the four parfait strings through the current v2 hosted proxy
  **threw `Ingredient proxy request failed` on all four** — the proxy was erroring at investigation time, so
  no fresh comparison number was obtained (and any re-enrich backfill is **proxy-availability-gated**).
  **Fix-lane options (owner's call — the mandate was investigate-then-decide, and this is 1 dev recipe +
  proxy-paired + prod-ops-gated, so no code was written):**
  **(A) Re-enrich backfill** — a `server/scripts/` script (sibling to `backfillServingPrice.js`) that re-runs
  v2 enrichment per ingredient, rewrites `totalPriceUSACents`, and recomputes `servingPrice`. Heals stale v1
  prices catalog-wide; **depends on the proxy** (down right now), spends Spoonacular quota, and inherits
  whatever imprecision the v2 gram-estimate still has. Owner-gated prod run, same as the other backfills.
  **(B) Write-time outlier guard / telemetry** — cap or flag per-ingredient prices above a sane per-unit
  ceiling at enrichment/`updateIngredients` time so a future $25 cup of strawberries is caught before it's
  stored. Defensive regardless of proxy; **folds naturally into N6** (ingredient-miss telemetry — same
  best-effort write surface). **(C) Minimal** — owner re-saves the one parfait (new/edited recipes already
  re-enrich under v2); fixes the symptom, not the systemic garbage-in. **Recommendation:** don't rush a code
  lane — (B)'s guard is the durable win and should ride N6's telemetry surface; (A) is an owner ops decision
  once the proxy is healthy. N1 stays `[~]` pending that call.
- **2026-07-08** — **N6 claimed** (`worktree-feat+n6-ingredient-telemetry`), **folding in N1's outlier guard**
  (fix-option B) per the owner's call. Claim recorded directly on `development` (same convention as the Wave-1
  S-tracks) so concurrent sessions see the lane taken. Scope: (1) the N6 build proper — a best-effort upsert
  into a new `ingredientMisses` collection from `POST /parse` on an enrichment miss (`{ _id: normalized(str),
  raw, count: $inc, lastSeen, type }`), a read-only admin route, and a `src/pages/Admin/Ingredients` list
  sorted by count desc (mirrors the Users/Reports pattern); the write stays try/catch'd so telemetry never
  affects the parse response, and the route gets the `getDB()` handle it currently lacks. (2) N1's guard as a
  **second event `type` on the same surface** — when `/parse` enriches a row whose `totalPriceUSACents`
  exceeds a high per-row ceiling (the $25-strawberries class), record a `price_outlier` telemetry event so
  admins can spot bad proxy estimates. **Flag, not clamp** — the stored price is untouched (clamping would
  mangle legitimately expensive rows like a pound of saffron); the guard is pure observability. N1's row
  updated: option-B is now this lane; the re-enrich backfill (option A) stays owner/proxy-gated. Disjoint from
  every other N-lane (owns `ingredients.js`/`admin.js`/`src/pages/Admin`). Verified `development` in sync with
  origin before claiming and no in-flight worktree on these files.
- **2026-07-08** — **N6 implemented** in `worktree-feat+n6-ingredient-telemetry` → PR
  [#255](https://github.com/jclind/prepify/pull/255) opened (`[P]`). `POST /api/ingredients/parse` now writes
  best-effort telemetry into a new **`ingredientMisses`** collection — `miss` (a clean Spoonacular miss, which
  was `console.warn`-only) and, folding in **N1**'s guard, `price_outlier` (an enriched row whose
  `totalPriceUSACents` clears a **$15/row ceiling** — the "$10 parfait" class, e.g. `1 cup strawberries` =
  $25.34 on dev). Upsert keyed `${type}:${normalized}` with a `$inc` counter + `firstSeen`/`lastSeen`; the
  write is `try/catch`'d so a telemetry/DB failure never affects the parse response, and the route finally
  gets the `getDB()` handle it lacked. **Flag, not clamp** — the returned/stored price is untouched (clamping
  would mangle legitimately expensive rows like a pound of saffron); the guard is pure observability. Surfaced
  read-only via `GET /admin/ingredients` (admin-gated, count-desc, `type` filter) + a new **Admin › Ingredients**
  page mirroring the Audit list (type tabs, pagination). Tests: server integration (real app + real Mongo) 9
  cases — parse writes `miss`/`price_outlier`/nothing + increments; admin auth/list/filter — and frontend
  component 3 cases (render both types + formatted $25.34, filter refetch, empty state). Gates: `tsc` clean,
  Vitest 617, Jest 772, `npm run build` clean; live dev server route-mount confirmed (401 parity with
  `/admin/audit`), nodemon reloaded cleanly. **N1's re-enrich backfill (option A) stays owner/proxy-gated** —
  out of this PR's scope (the hosted v2 proxy was erroring during the N1 investigation).
- **2026-07-08** — **N6 merged** ([#255](https://github.com/jclind/prepify/pull/255), merge `c7ae1fc`) → `[x]`.
  Runtime-verified before merge by driving the live server end-to-end (minted admin Firebase token + a stub
  proxy via `INGREDIENT_PARSER_PROXY_URL` on an isolated instance, since the hosted v2 proxy was still down):
  all three write branches fired against real dev Mongo (`miss`, `price_outlier` @ $45.36 returned to client
  unchanged = flag-not-clamp, normal row wrote nothing), the repeat probe incremented a single doc's counter
  (×3, not 3 docs), and `GET /admin/ingredients` sorted count-desc + honored the `type` filter behind the
  admin gate (401 without a token). A local code review then caught that the route mirrors `/admin/audit` but
  **`ingredientMisses` had no index** while `auditLog` carries its sort-key + compounds — folded the fix into
  the PR (`server/db.js`: `{count:-1,lastSeen:-1}` for the "All" tab + `{type:1,count:-1,lastSeen:-1}` for the
  filtered tabs). Follow-ups filed-not-fixed (review Low notes): `miss` keys are quantity-fragmented (weakens
  the count ranking used for cache-seeding) and the collection is unbounded (no TTL/cap). **N1 stays `[~]`** —
  its re-enrich backfill (option A) is still owner/proxy-gated.
- **2026-07-08** — **N2 claimed** (`worktree-feat+n2-report-reason-incorrect-info`). Claim recorded directly on
  `development` (same convention as the S/N tracks) so concurrent sessions see the lane taken. Scope: add an
  `incorrect_info` report reason across the three lists that must stay aligned — `ReportReason` (`src/types.ts:247`),
  `REASON_OPTIONS` (`src/Components/ReportControl/ReportControl.tsx:29`), and `REASONS`
  (`server/routes/reports.js:55`, validated `:99`). Open design nuance to resolve in-lane: `REASON_OPTIONS`
  renders unfiltered for all target types (recipe/review/user), so either gate the new reason to
  `targetType === 'recipe'` (it's really about recipe content/price) or accept it on review/user reports —
  leaning toward recipe-gating since "incorrect info / price" is recipe-specific. Verified all three sync points
  still match the write-up and `development` is in sync with origin (0/0) before claiming; confirmed no other
  worktree/branch/PR is in flight on these files (board is the only checkout, no open PRs). Additive union member
  in shared `types.ts` → merge-trivial, but rebase before PR (rule 8a). Worktree not yet created.
- **2026-07-08** — **N3 claimed** (`worktree-feat+n3-auth-page-home-links`). Claim recorded directly on
  `development` (same convention as the S/N tracks) so concurrent sessions see the lane taken. Scope: the Login
  and Signup pages render outside `Layout` (no navbar), so their "P" brand mark is a dead end — a plain
  `<div className='brand-mark'>P</div>` (`Login.tsx:39`, `Signup.tsx:49`) with no way back to home. Wrap it in
  `<Link to='/'>` on both so the mark navigates home (aria-label for the icon-only link). Fully disjoint from
  the in-flight **N2** lane (`types.ts`/`ReportControl`/`reports.js`) — different files, no collision. Verified
  the defect is still present (both marks are bare `<div>`s), no other worktree/branch/PR touches these auth
  pages, and `development` is in sync with origin before claiming. Worktree not yet created.
- **2026-07-08** — **N2 implemented** in `worktree-feat+n2-report-reason-incorrect-info` → PR
  [#256](https://github.com/jclind/prepify/pull/256) opened (`[P]`). Added an `incorrect_info` report reason,
  **recipe-gated** (the owner's call — wrong quantities / bad price estimate is a recipe-content complaint, not
  a review/user one). Touched the three synced lists plus one display surface the write-up didn't enumerate:
  `ReportReason` (`types.ts`); `REASONS` + a new `RECIPE_ONLY_REASONS` guard in `reports.js` that **400s** the
  reason on review/user targets (the authoritative check, with a target-specific error, not "Invalid reason");
  `REASON_OPTIONS` in `ReportControl` gains a `recipeOnly` flag and the rendered list is filtered by
  `target.targetType` (default/reset reason `spam` stays in every filtered set, so `reason` can't point at a
  hidden option); and the admin queue's reason pill now spaces underscores so `incorrect_info` reads as
  "incorrect info" (it rendered the raw value — fine for the prior single-word reasons). Tests: server 3 (accept
  on recipe, reject on review + user via the gate), frontend 2 (option shown+submittable on recipe, hidden on
  review/user). Gates: `tsc` clean, Vitest 14 (ReportControl + Reports), server Jest 60 (reports), `npm run
  build` clean. Additive union member → rebase before merge if the board moved (rule 8a).
- **2026-07-08** — **N4 claimed** (`worktree-feat+n4-singlerecipe-profile-links`). Claim recorded directly on
  `development` (same convention as the S/N tracks) so concurrent sessions see the lane taken. Verified the
  two live worktrees are on their marked tracks with no forgotten/unmarked work (**N2** = PR #256 open; **N3**
  = PR #257 open, so its board row is stale at `[~]` — left for the N3 lane to flip, not this lane's row) and
  `development` is in sync with origin (0/0) before claiming. **Scope — deliberately narrowed to the two
  §D-disjoint halves:** (1) the recipe **author byline** (`SingleRecipe.tsx:410-411`, a bare
  `<strong>@{authorUsername}</strong>` inside `.author-row`) → wrap in `<Link to={'/u/' + username}>`
  (ideally the whole author-row incl. avatar), matching what the admin pages already do; (2) the
  **servings-pill** visual check (pixel batch a, `SingleRecipe.scss:286-330`) — screenshot first, likely a
  no-op after the same-day a11y resize (`51fb2ac`) or a confirm-wanted Lucide `+`/`−` swap. **Yielded to §D:**
  the **reviewer-name** link (`Reviews/RecipeReview.tsx:77`) sits inside the RELEASE_PLAN §D Ratings & Reviews
  overhaul's file surface (rule 8b) — §D is an unstarted blocker that redesigns that file end-to-end, so a
  link added here now would just be rewritten; §D absorbs it. Worktree not yet created.
- **2026-07-08** — **N2 merged** ([#256](https://github.com/jclind/prepify/pull/256), merge `76e2f6f`). The
  recipe-only `incorrect_info` report reason landed across all four surfaces: the `ReportReason` union
  (`types.ts`), the client `REASON_OPTIONS` (new `recipeOnly` flag, filtered by `target.targetType`), the
  server `REASONS` + a new `RECIPE_ONLY_REASONS` gate (`reports.js` 400s `incorrect_info` on review/user
  targets, ordered after the `TARGET_TYPES`/`REASONS` checks and before the DB lookup), and the admin queue
  reason pill (underscore→space). **Verified:** `/verify` drove the live server on :4001 with a minted Firebase
  token — recipe+`incorrect_info` → 201 & persisted (409 on retry proves the write), review/user+`incorrect_info`
  → 400 with the target-specific message, adjacent `Invalid reason` path intact, review+`offensive` → 201 (gate
  doesn't over-reject); GUI filter + admin pill covered by component tests + build (not browser-driven). A
  local code review confirmed the four surfaces are the complete set (no 5th consumer: the `reason` refs in
  `admin.js`/`email.js` are the unrelated account-status free-text reason) with no correctness/security
  findings. CI green (Backend, Frontend, E2e, Static, Fallow, GitGuardian). Rebased the concurrent **N4** claim
  (`321ba49`→`0322d8c`) onto the merge before pushing. No follow-ups.
- **2026-07-08** — **N3 merged** ([#257](https://github.com/jclind/prepify/pull/257), merge `ad004dc`) → `[x]`.
  The Login and Signup pages render outside `<Layout>` (no navbar), so their "P" brand mark was a dead-end
  `<div>` with no route home; wrapped it in `<Link to='/' aria-label='Prepify home'>` on both
  (`Login.tsx:39`, `Signup.tsx:49`), and updated the shared `.brand-mark` rule (`FormStyles.scss`) to strip the
  anchor underline, keep the tile flat (chrome doesn't lift) with a `brightness(1.06)` hover + a `focus-glow`
  ring on `:focus-visible`. **Verified** via `/verify` — headless Playwright drove the live pages on :3006:
  clicking the mark on `/login` and `/signup` navigates to `/`; Tab focuses it first (accessible name "Prepify
  home"), Enter activates → `/`, and the `:focus-visible` ring renders; hover applies `brightness(1.06)`;
  `text-decoration-line: none` (no underline regression); tile visually unchanged. Gates green (tsc, Vitest
  617/2-skipped, build; no server changes). CI green (Backend, Frontend, E2e, Static, Fallow, GitGuardian).
  Merged after the concurrent **N2** land + **N4** claim advanced the board; no rebase needed (disjoint files,
  the N3 claim commit `06ff786` had already reached origin via N2's push). No follow-ups.
- **2026-07-08** — **N5 claimed** (`worktree-feat+n5-polish-sweep`). Claim recorded directly on `development`
  (same convention as the S/N tracks) so concurrent sessions see the lane taken. Verified the only other
  in-flight worktree is **N4** (`worktree-feat+n4-singlerecipe-profile-links`, still `[~]` — its PR not yet
  opened) with no forgotten/unmarked work, no `n5`/`n7` branch exists anywhere (local or remote), and
  `development` is in sync with origin before claiming. **Scope — the four disjoint polish smalls, each in its
  own file:** (1) the **skip-link overscroll** bug (`Layout/Layout.scss:25-43`) — the one confirmed defect:
  the negative-`top` hide pattern parks painted geometry above the viewport that iOS/Android rubber-band
  overscroll reveals, so switch to a clip-based visually-hidden pattern (`clip-path`/1px box, full size only on
  `:focus`) — the keyboard-Tab reveal must survive; (2) **RecipeNotFound copy + search emphasis**
  (`RecipeNotFound/*`) — de-AI the body copy (needs Jesse's voice → **draft options, don't invent**) + a
  clearer search treatment; (3) **/recipes search-button asymmetry** (`Recipes.scss:26-67`) — screenshot-gated
  one-line `right`-offset nudge if confirmed; (4) **footer "Report a bug" centering** (`Footer.scss:121-137`) —
  screenshot + owner decision (centered vs. by-design), then relayout or close. N5 is the next actionable Wave-6
  track — **N7**'s substance is owner-gated env vars (only a 3-line early-return in code), **N1** is
  investigate-done/owner-pending. Worktree not yet created.
- **2026-07-08** — **N4 implemented** in `worktree-feat+n4-singlerecipe-profile-links` → PR
  [#258](https://github.com/jclind/prepify/pull/258) opened (`[P]`). Shipped the two §D-disjoint halves of the
  lane. **(1) Author byline → profile link:** the byline was a plain `<div>` with a bare
  `<strong>@{authorUsername}</strong>` while the admin pages already linked handles; the **whole author-row**
  (avatar + `@handle` + date) is now one `<Link to={'/u/' + authorUsername}>` — reuses the existing
  `.author-row` class on the anchor (`inline-flex` + `align-self:flex-start` so the hit area hugs the byline,
  link resets, underline-on-hover/focus **on the handle only**, `@mixin outline()` focus ring), with an
  `aria-label` for the icon-only avatar. **(2) Servings-pill (pixel batch a):** screenshotted first — the pill
  reads fine after the same-day a11y resize (`51fb2ac`), so the residual nit was the raw `−`/`+` **text
  glyphs** riding font optical metrics for centering; per the owner's call, swapped them for house-family
  Lucide `MinusIcon`/`PlusIcon` (new `LuMinus` export in the icons barrel) which flex-center crisply in the
  32px buttons. Buttons keep their `aria-label`s + icons are `aria-hidden` → labels/increment behaviour
  unchanged. **Yielded to §D (rule 8b):** the reviewer-name link (`Reviews/RecipeReview.tsx`) — the unstarted
  Ratings & Reviews overhaul rewrites that file end-to-end. Gates: `tsc` clean, Vitest **620 passed / 2
  skipped** (incl. the icon single-source guard), `npm run build` clean; runtime-verified on the dev-infra
  worktree app (rendered `<a class="author-row" href="/u/aaa">`, `/u/:username` route resolves, pill
  before/after screenshots). +1 regression test (byline links to `/u/:username`). Rebased onto `development`
  (N3 #257 merge + N5 claim) before the PR; the feature branch deliberately doesn't touch this roadmap, so
  the board flip lives here on `development`.
- **2026-07-08** — **N5 implemented** in `worktree-feat+n5-polish-sweep` → PR
  [#259](https://github.com/jclind/prepify/pull/259) opened (`[P]`). Of the four polish smalls, **two shipped
  as code, two closed by-design** (owner-confirmed via clarifying questions). **(1) Skip-link overscroll (the
  one confirmed bug):** `.skip-to-content` hid via `position:absolute; top:-3rem`, and since `.app-shell` sets
  no `position` the offset resolved against the document and scrolled with the page, so iOS/Android rubber-band
  overscroll exposed the parked link. Switched to a **clip-based visually-hidden box** (`top:0.5rem;
  clip-path:inset(50%); 1px; overflow:hidden`) so there's no off-viewport geometry to reveal; the keyboard-Tab
  reveal survives (full size on `:focus`). Runtime-verified headless (390px): hidden = 1px box at `top:8`;
  after one Tab = `activeElement`, 170×38, "Skip to content" with the focus ring. **(2) RecipeNotFound copy:**
  de-AI'd into the owner's voice — owner picked *"That recipe's off the menu. It may have been removed, or the
  link might be broken. Try a search below."* from drafted options (constraint: no em dash). **(3)
  RecipeNotFound search emphasis:** the shared `SearchRecipesInput` renders a white borderless input that
  vanished on the white card; gave it a bordered pill (`$gray-400` border, `$primary-background` fill,
  `@mixin focus-glow($primary)`), mirroring the `/recipes` toolbar, right gutter reserved for the "Search"
  button that mounts on typing. **Closed by-design (no code):** the `/recipes` search-button 6px inset is a
  consistent nested-control gap (≈4px vertical inset), not meant to mirror the 17.6px decorative *text* gutter
  (measured both); and the footer "Report a bug" left-adjacency (owner kept it — a lone centered link in the
  legal strip reads oddly). Gates: `tsc` clean, Vitest **619 passed / 2 skipped**, `npm run build` clean; no
  server changes. Files: `Layout.scss`, `RecipeNotFound.{tsx,scss}` — disjoint from the in-flight N4 lane; the
  feature branch doesn't touch this roadmap, so the board flip lives here on `development`. **N5 is the last
  actionable Wave-6 code lane** — only **N7** (owner-gated env + 3-line early-return) and **N1**
  (owner-pending) remain open on the board.
- **2026-07-08** — **N5 merged** ([#259](https://github.com/jclind/prepify/pull/259), merge `a775e60`) → `[x]`.
  All CI green incl. **E2e (Cypress)**. Landed: the skip-link overscroll fix (clip-based visually-hidden) and
  the RecipeNotFound copy + bordered-pill search. Also **folded in a follow-up** not in the original scope: after
  the by-design call on the footer "Report a bug" placement, the owner flagged it read a size *smaller* than the
  © / version spans on the legal row (root cause: the shared `.bug-report-trigger.btn` compact `$text-fine`
  style). Fixed with a `.footer-legal`-scoped `font-size/weight/line-height: inherit/inherit/normal` override
  (specificity 0,3,0 > the component's 0,2,0), landing all three on the shared `align-items:center` baseline;
  the trigger keeps its compact style everywhere else. Verified at runtime (headless): all three items
  13.6px / fw600 / vertically centered on desktop; on narrow viewports the version tag wraps to line 2 by the
  strip's pre-existing `flex-wrap` + `margin-left:auto` (not a regression). Local code review before landing:
  clean, CSS/copy-only, selectors target real markup, tokens respected; two non-blocking notes — the skip-link
  reveal is now instant (dropped the `top` transition, which no longer applies) and RecipeNotFound's `0.14s`
  transition is a raw value mirroring the `/recipes` field rather than a motion token. **Wave 6 code lanes are
  now drained** — only **N7** (owner-gated) and **N1** (owner-pending) remain.
- **2026-07-08** — **N4 merged** ([#258](https://github.com/jclind/prepify/pull/258), merge `aa26478`) → `[x]`.
  Shipped the two §D-disjoint halves of the SingleRecipe lane. **(1) Author byline → profile link:** the byline
  was a plain `<div>` with a bare `<strong>@{authorUsername}</strong>` while the admin pages already linked
  handles; the **whole author-row** (avatar + `@handle` + date) is now one `<Link to={'/u/' + authorUsername}>`
  — reuses the existing `.author-row` class on the anchor (`inline-flex` + `align-self:flex-start` so the hit
  area hugs the byline, link resets, underline-on-hover/focus **on the handle only**, `@mixin outline()` focus
  ring), with an `aria-label` for the icon-only avatar. **(2) Servings-pill (pixel batch a):** screenshot-gated
  first — the pill read fine after the same-day a11y resize (`51fb2ac`), so the residual nit was the raw
  `−`/`+` **text glyphs** riding font optical metrics for centering; swapped for house-family Lucide
  `MinusIcon`/`PlusIcon` (new `LuMinus` export in the icons barrel), which flex-center crisply in the 32px
  buttons. Then rebalanced the pill spacing on owner feedback (narrowed `.serv-input` 28→25px + a small input
  left-margin and larger `serv` right-margin) so the number↔"serv" gap is a comfortable middle and the buttons
  keep their breathing room — verified 8/24/88 counts don't collide. Buttons keep their `aria-label`s + icons
  are `aria-hidden` → labels/increment behaviour unchanged. **Yielded to §D (rule 8b):** the reviewer-name link
  (`Reviews/RecipeReview.tsx`) — the unstarted Ratings & Reviews overhaul rewrites that file end-to-end.
  Verified: `tsc` clean, Vitest **620 passed / 2 skipped** (incl. the icon single-source guard), `npm run
  build` clean, and a `/verify` runtime pass driving the live app with Playwright (byline **click →
  `/u/aaa`** renders the full public profile, 0 console errors; pill `+`/`−` rescale servings 8→9→8 and
  ingredients `3 cup → 3 3/8 cup`; byline keyboard-focusable; bogus recipe id → "Recipe not found", no crash).
  +1 regression test (byline links to `/u/:username`). No follow-ups filed. Fifth Wave-6 track done (N4 with
  N2/N3/N5/N6 all `[x]`); only **N1** (owner-pending) and **N7** (owner-gated env) remain open on the board.
- **2026-07-08** — **N7 claimed** (`worktree-feat-n7-storage-bucket-env`). Claim recorded directly on
  `development` (same convention as the Wave-1/6 lanes) so concurrent sessions see the lane taken. Scope: the
  **code half only** (the env half — set `FIREBASE_STORAGE_BUCKET` in prod+dev server envs — stays owner-gated).
  `deleteProfilePhoto` (`server/util/firebaseStorage.js:41-55`) falls back to `getStorage().bucket()` when the
  env is unset, but Admin init passes no default `storageBucket` (`middleware/auth.js:10-12`), so that fallback
  **throws** and gets swallowed — logging an error on every account deletion and silently orphaning the avatar.
  The `.env.example:19-24` comment promises "leave empty to skip profile-photo cleanup" — so the fix is an
  early-return (`return false`) when `FIREBASE_STORAGE_BUCKET` is empty/unset, making behaviour match the
  documented contract instead of throw-and-swallow. Verified N7 is still `[ ]`/unstarted (no branch, no
  worktree), only the merged N4 worktree remained on disk, and `development` is current before claiming.
  Worktree created on free ports (client 3006 / server 4001).
- **2026-07-08** — **N7** implemented in `worktree-feat-n7-storage-bucket-env` → PR
  [#260](https://github.com/jclind/prepify/pull/260) opened (`[P]`). `deleteProfilePhoto` now early-returns
  `false` when `FIREBASE_STORAGE_BUCKET` is empty/unset, **before** touching Storage — so the "leave empty to
  skip" `.env.example` contract is real instead of the throw-and-swallow (argless `getStorage().bucket()` →
  "Bucket name not specified", caught, but a spurious `console.error` on every account deletion + orphaned
  avatar). Named-bucket path unchanged, so the owner setting the env (the ops half) turns cleanup back on with
  no further code change. Only caller is the best-effort account-deletion cascade (`auth.js:550`, return value
  ignored) → no behaviour change beyond the removed log noise. Tests: new `deleteProfilePhoto` block in
  `firebaseStorage.test.js` (named-bucket delete asserting bucket + `profilePhotos/{uid}` path, skip-when-unset,
  skip-when-empty-string, invalid/missing uid, error-swallow); `auth.test.js` D5 cascade sets the env
  (scoped `beforeAll`/`afterAll`) so the profile-photo deletion path is still exercised. Server Jest
  **780/780** green. Sixth Wave-6 track PR'd; only **N1** (owner-pending fix-lane) remains open on the board.
- **2026-07-08** — **N1 closed as resolved** → `[x]` (owner's call; no worktree — a doc close, no code). The
  investigation had already attributed the "$10 parfait" decisively: a **bad v2 gram-estimated proxy price on
  one stale v1-era dev recipe** (`1 cup strawberries` = $25.34), **not** a parse or division bug (0
  `servingPrice` drift across all 13 dev recipes on the `backfillServingPrice.js` dry-run). The durable
  defensive win — **option B**, the write-time price-outlier flag — already shipped in **N6**
  [#255](https://github.com/jclind/prepify/pull/255) ($15/row ceiling → `price_outlier` telemetry, flag-not-clamp,
  surfaced in Admin › Ingredients), so future bad estimates are caught going forward. What remained on N1 was
  only **option A** (a catalog-wide re-enrich backfill), which is **speculative** (unknown whether prod carries
  dirty pre-#152 / v1-era docs — dev has just the one), **proxy-gated** (the v2 hosted proxy was erroring at
  investigation time), and a **prod ops decision**, not a backlog code lane. Rather than leave N1 dangling at
  `[~]`, closing it — **option A is re-filable as a fresh owner-driven ops task** if/when prod is proven dirty
  and the proxy is confirmed healthy (nothing is lost by closing). **Option C** (owner re-saves the one parfait
  in the UI → it self-heals under v2) stays available as a 30-second manual fix. With N1 `[x]`, only **N7**
  (owner-gated env half, code PR'd in [#260](https://github.com/jclind/prepify/pull/260)) remains on the board.
- **2026-07-08** — **N7 merged** ([#260](https://github.com/jclind/prepify/pull/260), merge `6bc3cf2`) → `[x]`;
  worktree torn down. `deleteProfilePhoto` (`server/util/firebaseStorage.js`) now early-returns `false` when
  `FIREBASE_STORAGE_BUCKET` is empty/unset, **before** touching Storage — killing the throw-and-swallow of the
  argless `getStorage().bucket()` ("Bucket name not specified", caught but logging a spurious `console.error`
  on every account deletion + orphaning the avatar). Named-bucket path unchanged, so the env being set simply
  turns cleanup back on. Only caller is the best-effort account-deletion cascade (`auth.js:550`, return value
  ignored) → no behaviour change beyond the removed log noise. Tests: new `deleteProfilePhoto` block in
  `firebaseStorage.test.js` (named-bucket delete asserting bucket + `profilePhotos/{uid}` path, skip-when-unset,
  skip-when-empty-string, invalid/missing uid, error-swallow); `auth.test.js` D5 cascade sets the env (scoped
  `beforeAll`/`afterAll`) to keep exercising the profile-photo path. Server Jest **780/780**, CI green
  (Backend/Frontend/E2e/Static/Fallow/GitGuardian). **Owner half done:** Jesse confirmed
  `FIREBASE_STORAGE_BUCKET` is set on **both dev and prod** (dev = `prepify-dev-58579.firebasestorage.app`;
  prod value mirrors the prod frontend's `VITE_FIREBASE_STORAGE_BUCKET`) — so profile-photo cleanup is live,
  not just skip-safe. **With N7 `[x]` and N1 closed, the entire Wave-6 board (N1–N7) is drained — nothing open
  remains on the active board.**
- **2026-07-08** — **S6 owner-gated prod ops run executed** (the `--apply`-against-prod-Mongo run the S6 rows
  left owner-gated for cutover — see the 2026-07-06 S6 entries). Ran the two read-first S6 scripts against the
  **prod** cluster (`prepify-prod`, `MONGO_URI` temporarily swapped in, restored to dev after): (1)
  `checkMigrationState.js` (read-only) surfaced `8` legacy string-`_id` recipes + `1` rating missing `userId`;
  aggregate-field + `reportedUid` checks clean. (2) `reconcileRatingAggregates.js` dry-run found **1** drifted
  aggregate (`6a2057…`: stored `rateCount 2` vs 1 visible rating) → `--apply` healed it, idempotent re-run 0.
  (3) The `1` missing-`userId` rating was an **unresolvable orphan** — QA account `settings_test_edit` with no
  `usernames` doc, so the backfill couldn't fill it (`--apply` = 0 rows); deleted the orphan rating doc
  directly (owner-authorized). That rating (5★ on live recipe `6408d2…`) had been counted in that recipe's
  aggregate, so the direct delete (bypassing the app's recompute) left a fresh drift → re-ran
  `reconcileRatingAggregates.js --apply` to heal `6408d2…` (`9 ratings/3.89` → `8/3.75`), idempotent re-run 0.
  **Final prod state: 12/12 recipe aggregates in sync; `userId`/`reportedUid`/aggregate-field checks all 0.**
  Only the **8 legacy string-`_id` recipes** remain flagged — shim-handled (`util/recipeIdQuery.js`), no
  migration script exists, filed as a fresh **Tech-debt** dev task in `BACKLOG.md` (insert-new + repoint
  foreign refs; not a 1.0 blocker). This closes the S6 "prod run stays owner-gated" loop.
- **2026-07-09** — **Wave 7 boarded + W1 claimed** (overnight session, owner asleep — lanes picked to be
  provably disjoint from the in-flight §D reviews-overhaul stack: checked `gh pr view 266/267 --json files`
  before boarding; the skipped-for-collision items are listed in the Wave-7 section as the natural Wave 8).
  **W1 scope:** `server/scripts/migrateLegacyRecipeIds.js` (new) — for each recipe whose `_id` is a plain
  string, insert a copy under a fresh native `ObjectId`, repoint `ratings.recipeId`, `reports.recipeId`, and
  `userRecipeData` saved/made list entries (all store the string id), delete the string doc — inside a
  transaction (the test harness's `MongoMemoryReplSet` supports them), dry-run/report by default,
  `--apply` to execute, `DB_NAME` honored like the S6 siblings; plus a new Jest test file (no edits to any
  existing test — those are §D PR-A's surface). Prod run stays owner-gated. Also reconciled the stale
  "untested utils" headline in BACKLOG.md Testing (`updateIngredients` gained a 7-case Vitest suite in R1
  #248). Claim recorded directly on `development` per convention; worktree next.
- **2026-07-09** — **W1** implemented in `worktree-feat+w1-legacy-id-migration` → PR
  [#268](https://github.com/jclind/prepify/pull/268) opened (`[P]`). **Design pivot off the real data:** the
  BACKLOG sketch (fresh ObjectId + repoint `ratings`/`reports`/`userRecipeData` refs) proved unnecessary —
  inspection showed **all 8 legacy `_id`s (prod+dev) are genuine 24-char hex, collision-free**, so the script
  re-inserts each doc under `ObjectId(sameHex)` + deletes the string doc in one transaction; `String(_id)` is
  byte-identical and every ref site stores the *string* id (verified: ratings 20/20, reports 15/15-with-recipeId,
  userRecipeData lists) → refs resolve untouched, **zero writes outside `recipes`**. Non-hex/collision docs
  (none exist) are reported + skipped; exit 2 gates a cutover like `checkMigrationState.js`. Dry-run default,
  `--apply`, `--id=` targeted first-run, `DB_NAME` honored. Verified: new 9-case Jest suite drives the real
  transaction on the in-memory replica set; full server Jest **789/789**; live dev pass — dry run listed exactly
  the 8 real docs, a synthetic legacy probe was served by `GET /getRecipe` + counted by `/getReviews` before AND
  after `--apply --id=<probe>` on the same URLs, dev restored to baseline. **Prod `--apply` stays owner-gated.**
  **⚠ Ops finding for the owner (surfaced in the PR):** the local :4000 server is connected to **prod** Mongo —
  started 2026-07-08 17:21 around the S6 prod ops run's temporary `MONGO_URI` swap and still holding that
  connection (prod-matching aggregates; dev `views` unmoved by hits). Restart it so local traffic stops
  hitting prod.
- **2026-07-09** — **W2** implemented in `worktree-feat+w2-addrecipe-a11y` → PR
  [#269](https://github.com/jclind/prepify/pull/269) opened (`[P]`). Both AddRecipe a11y follow-ups, attribute-only:
  (1) `SectionHeader` takes a stable id (`section-<row-className>`) and `FormField`'s wrapper is now
  `role='group' aria-labelledby={headerId}` — the label's governance is programmatic for every row at once,
  and in error the group carries `aria-describedby` to the alert (this is what covers the ingredient/
  instruction list containers, where no single input can own the message). (2) Control-level wiring:
  `TimeInput` threads new `invalid`/`describedBy` props to both time fields (prep-time wired in AddRecipe);
  `ImagePicker`'s empty-state dropzone announces the section error and/or the draft-image hint (hint given an
  id); the Course react-select gets the **gated** `aria-invalid`/`aria-errormessage` pair (react-select has no
  aria-describedby prop; aria-errormessage is AT-exposed only while aria-invalid is set). Cuisine/Diet have no
  validation/hint copy — group labelling covers them. +8 regression tests (new FormField suite; TimeInput/
  ImagePicker/MealTypeSelector a11y blocks, react-select double extended). tsc clean, Vitest 633/86 files,
  build clean. **W3 claimed** in the same commit (housekeeping smalls: CI actions v4→v5 + `VITE_APP_VERSION`
  define).
- **2026-07-09** — **W3** implemented in `worktree-feat+w3-housekeeping` → PR
  [#270](https://github.com/jclind/prepify/pull/270) opened (`[P]`). (1) `actions/checkout` + `actions/setup-node`
  v4→v5 on all 10 uses (v4 targets the deprecated Node-20 actions runtime; the annotation on every CI run goes
  with it), and the now-no-op `FORCE_JAVASCRIPT_ACTIONS_TO_NODE24` env removed (v5 is Node-24-native) — the PR's
  own CI run validates the bump. (2) `VITE_APP_VERSION` define (wired in `vite.config.ts` off `package.json`,
  typed in `vite-env.d.ts`) replaces the in-src `package.json` imports in `ReleaseNotes.tsx` **and**
  `footerData.ts` — a second, untracked importer found in-pass; the footer chunk no longer bundles the manifest
  (verified in build output). tsc clean, Vitest 625/85 files, build clean. **All three Wave-7 lanes are now
  `[P]`** (#268 / #269 / #270) — merge order is free (mutually disjoint); tick the matching BACKLOG.md boxes on
  merge per the protocol.
- **2026-07-09** — **Wave 7 landed** — all three lanes merged to `development` (owner-approved, after a local
  review pass): **W1** #268 (merge `2c8bf1e`), **W2** #269 (`25a6b11`), **W3** #270 (`d342471`); all six required
  checks green on each, merged in order with no conflicts, remote branches deleted, worktrees torn down. Board
  rows flipped `[P]`→`[x]`; matching BACKLOG.md boxes ticked (W1 Tech-debt migration script; W2 two A11y
  follow-ups; W3 CI-actions bump + `ReleaseNotes` version import). Review verified the risk areas by hand: W1's
  convert is transactional with the `findOne` inside the txn and `tls`-block identical to the six sibling ops
  scripts (prod `--apply` remains **owner-gated**); W2's new `aria-describedby`/`aria-errormessage` refs are each
  gated on the same `errors.*` that renders their `error-*` target, so no dangling references; W3's
  `VITE_APP_VERSION` define is confirmed injected in the built bundle. **Wave-8 candidates** (the §D-collision
  skips — `createdAt` server-stamp, `RecipeCardType` typing, orphaned-image-on-failed-create, server-Jest
  flakiness) remain ready to board once §D fully lands.
- **2026-07-09** — **§D reviews-overhaul stack landed** (not a board track — logged here because its file
  ownership gated lane-cutting): [#266](https://github.com/jclind/prepify/pull/266) server →
  [#267](https://github.com/jclind/prepify/pull/267) frontend plumbing →
  [#271](https://github.com/jclind/prepify/pull/271) V3 redesign, merged in order (merge commits `e19ef95`,
  `ce260e5`, `2a6efc0`), all six checks green each, remote branches deleted. Ownership of
  `server/routes/{reviews,recipes}.js`, `src/types.ts`, `src/api/recipes.ts`, `Reviews/**` is **released**;
  Wave-8 candidates are clear to board. Details + release-day prod-backfill note live on the RELEASE_PLAN
  §D item / 2026-07-09 audit-log entry; two new §D-surfaced BACKLOG lines filed (legacy rating-type
  migration → Bugs; `UserRatings` dead `newAdd` sort → Tech debt).
- **2026-07-09** — **Wave 8 boarded (X1–X4)** now that §D released the shared file surface, and **X1 merged**
  ([#272](https://github.com/jclind/prepify/pull/272), merge `f97b600`) into `development`. `createdAt`/`editedAt`
  were client-supplied and sat in `CREATABLE_RECIPE_FIELDS`, so a forged/skewed client clock could back- or
  forward-date a recipe — and `createdAt` is the key for the Newest/Oldest browse sort, so a far-future value
  would pin a recipe to the top of Newest indefinitely. Fix: dropped both from `CREATABLE_RECIPE_FIELDS` (so
  `pickFields` can't copy them from the body), stamped them in the `addRecipe` handler — `createdAt` as a
  13-digit ms-epoch string matching the edit path's `editedAt` format, so the lexicographic sort stays
  chronological and **no migration is needed** — and re-added both to `PUBLIC_RECIPE_FIELDS` so reads still
  return them. **Folded in** the client-payload cleanup surfaced in local review: the client `addRecipe` body
  now sends only what the server reads on create (`CREATABLE_RECIPE_FIELDS`), dropping the server-seeded
  `rating`/`views`/`numTimesSaved`/`numTimesMade` it used to send redundantly. **Verified two ways:** a new Jest
  test asserts a client-forged `createdAt:'9999999999999'`/`editedAt:'5000'` is ignored and the stored
  `createdAt` lands in `[before, now]` with `editedAt` null; and `/verify` drove `POST /addRecipe` → `GET
  /getRecipe` → `DELETE` against a live server (dev Firebase + dev Mongo, real ID token) confirming the forged
  value is dropped, a 13-digit server value returned, and the omitted-value case still stamped. All six checks
  green; remote branch deleted. **Still open in Wave 8:** X2 (`RecipeCardType` typing), X3
  (orphaned-image-on-failed-create — overlaps X2's `src/api/recipes.ts`), X4 (server-Jest flakiness).
  *(X2 has since landed — see 2026-07-09 X2 merge entry below.)*
- **2026-07-09** — **X2** implemented in `feat/x2-recipecard-typing` → PR
  [#273](https://github.com/jclind/prepify/pull/273) opened (`[P]`). The recipe list/read endpoints ship a lean
  card **projection**, not the full doc, but the client typed them `RecipeType[]`/`RecipeType` — so a component
  reaching for an unprojected detail field (`ingredients`/`instructions`/`nutritionData`/`description`/`userId`/
  `createdAt`/…) compiled while the field was `undefined` at runtime. Root cause: the three server projections
  (`PUBLIC_RECIPE_CARD_FIELDS` in `recipeFields.js`; `SAVED_CARD_PROJECTION`/`CREATED_CARD_PROJECTION` in
  `users.js`) genuinely **differ**, so there's no single "card shape" — introduced **three** card types mirroring
  them exactly (shared `RecipeCardBase` of the 6 common fields): `RecipeCardType` (public — browse/trending/
  For-You/random/profile tiles, 10 fields), `SavedRecipeCardType` (saved grid, base+cuisine), and
  `CreatedRecipeCardType` (My-Recipes grid, base + createdAt/views/saves/made). Typed the six list methods +
  `getPublicProfileRecipes` + `PublicProfile.recipes` against them; `getRecipe` stays `RecipeType` (detail
  endpoint = full projection). Also dropped the phantom `page`/`filters`/`entries_per_page` from
  `RecipeDBResponseType` (server returns only `{ recipeList, total_results }`). Consumer prop/annotation updates
  (RecipeCard's prop = `RecipeCardType | SavedRecipeCardType`, HomeRecipeCard, MealRow, UserRecipeThumbnail,
  HomeCookSuggestion, the `usePaginatedLoadMore`/`useQuery` generics, PublicProfile `extraPages`) fell out of the
  narrowing — **tsc drove every one and confirmed no consumer currently over-reads** (matches the backlog
  FE-read check → typing-only, no runtime behaviour change). Gates: `tsc --noEmit` clean, Vitest **645 passed**,
  `npm run build` succeeds; live dev `GET /api/recipes` returned exactly `{ recipeList, total_results }` with the
  10-field card shape. **X3** (orphaned-image cleanup) still overlaps X2's `src/api/recipes.ts` — serialize onto
  this once it lands.
- **2026-07-09** — **X2 merged** ([#273](https://github.com/jclind/prepify/pull/273), merge `d9bc51c`) into
  `development`; `[P]` → `[x]`, remote branch deleted. A one-line follow-up (`8a49ea9`) swapped the last
  card-path helper (`homeFormat.ratingLabel`) off `RecipeType['rating']` to `RecipeCardType['rating']` — same
  `RatingAggregate`, no behaviour change — so no card code reaches into the full-doc type anymore. All six CI
  checks green (Backend/Supertest, E2e/Cypress, Frontend/Vitest, Static typecheck+build, Fallow, GitGuardian);
  local review re-verified the three card types mirror the server projections field-for-field and `tsc --noEmit`
  clean. Types-only — erased at build, no runtime diff. **X3** (orphaned-image-on-failed-create) is now
  unblocked on `src/api/recipes.ts` and is the next Wave-8 lane; X4 (server-Jest flakiness) also open.
- **2026-07-09** — **Error/empty conflation fix merged** ([#274](https://github.com/jclind/prepify/pull/274),
  merge `6c0cabd`) into `development`; remote + local branches deleted. Out of the RELEASE_PLAN §A empty/error
  states sweep (run the same day, headless client against a dead API port, logged-out + logged-in as the cypress
  test user): with the API unreachable, the four account tabs (Saved / Ratings / Your Recipes / Drafts) and the
  recipe page's reviews list waited out the react-query retry budget and then rendered their **empty** states —
  a user with data on a flaky connection read "No Recipes Saved Yet". Fix: `usePaginatedLoadMore` now surfaces
  `isError`/`refetch`; the tabs branch on it before their empty state with an `EmptyState`-styled error panel
  ("Couldn't load your …" + alert icon + `Try again` → `refetch()`), `Drafts` does the same on its bare
  `useQuery`, and the reviews list shows inline "Couldn't load reviews." copy. The conflation was codified —
  `loading-states.md`'s canonical snippet routed `isError` into `<EmptyState />`; corrected, with a new "Error
  is not empty" section. Regression tests: hook (isError surfaced + `showList` stays false; refetch recovers)
  and account sections (error ≠ empty via the transient-mount spy; Try-again refetches into content). Gates:
  tsc clean, Vitest 650 green, all six CI checks; live re-verify against a dead API showed every fetching page
  settling on real error copy (~8–15s = documented retry backoff), and real-API empty states unchanged. This
  closes the RELEASE_PLAN §A "Empty / error / loading states sweep" item (`[~]` → `[x]`, flipped in the PR).
- **2026-07-09** — **X3 orphaned-image-on-failed-create merged** ([#275](https://github.com/jclind/prepify/pull/275),
  merge `3398f76`) into `development`; `[P]` → `[x]`, remote + local branches deleted. When a recipe create/edit
  failed **after** the image had already uploaded to Firebase Storage (moderation reject, validation, network),
  the orphaned object leaked with no recipe pointing at it. Fix: a best-effort `deleteRecipeImage` in
  `src/api/recipes.ts` removes the just-uploaded object in the `catch` of both `addRecipe` and `editRecipe`
  (resolving the object from its download URL via `ref(getStorage(), url)`); it swallows its own errors so the
  real submit failure still surfaces, short-circuits on the empty-URL and Cypress cases before touching the SDK,
  and on the edit path only deletes a **newly** uploaded image (a reused existing image stays live). Verified
  end-to-end by driving the real dev app headless (Playwright): a forced `POST /api/addRecipe` 500 after a real
  upload showed `POST 200` (upload) → `DELETE 204` (cleanup) on the same object path. That drive surfaced a
  **rules gap** — the delete 403'd, because on a delete `request.resource` is null so the I2 write rule's
  size/contentType guards evaluate false; folded in a resource-free `allow delete: …uid == uid` grant on
  `recipeImages/{uid}/{imageId}` (`storage.rules`), redeployed to dev (403 → 204), and documented in
  `IMAGE_PIPELINE.md` (the grant rides the same file as the I2 rules, so the owner's prod cutover deploy carries
  it — until then X3 cleanup is inert on prod, logged-and-swallowed, no user-facing regression). Tests: 5 new
  `RecipesApi.test.ts` cases (delete-on-failure, not-on-success, cleanup-failure-still-surfaces-error, edit
  new-image deleted, edit reused-image untouched); all 16 in-file + all six CI checks green. Local review folded
  in a test-env-cleanup hardening and a documented known-limitation (resize-extension variants aren't cleaned up
  — near-impossible today since variants are gated off until the I1 cutover). **Follow-ups filed-not-fixed:** a
  *successful* editRecipe image-swap still orphans the **old** object (separate from X3's failed-submit scope);
  the `allow delete` grant is owner-broad by necessity (rules can't tell "just-uploaded" from "in-use"). **Wave
  8:** only X4 (server-Jest flakiness structural fix) remains open.
- **2026-07-09** — **X4 server-Jest flakiness structural fix merged** ([#276](https://github.com/jclind/prepify/pull/276),
  Wave 8, closes the "Server Jest suite is flaky under CPU contention" Tech-debt item). The boarded diagnosis named
  two vectors; stress-testing during verification surfaced three more, including the dominant one. **All five, in
  the order they bite:** (1) each of the ~36 suites booted and tore down its **own** `MongoMemoryReplSet` — replaced
  with one run-wide instance (`__tests__/globalSetup.js`/`globalTeardown.js`) that every file connects to and drops
  its own database from in `setup.js`'s `afterAll` (isolation preserved; suite ~53s→~33s). (2) One-shot
  `getAuth.mockReturnValueOnce` auth overrides in `reviews.test.js`/`security.test.js` could be eaten by a stray
  async `getAuth()` (leaked fire-and-forget audit/email work) and shift identity onto the wrong request — replaced
  with sticky `asUser(uid)`/`asAdmin()` helpers the shared `beforeEach` resets. (3) Jest's default 5s `testTimeout`
  raced a busy CPU rather than catching hangs → 30s, plus the test-only `connectDB` path keeps the driver's default
  30s server-selection window instead of prod's 5s fail-fast. (4) **The dominant vector:** supertest binds a
  brand-new ephemeral server per request (~800 listen/connect/close cycles/run); under socket churn a connect
  occasionally ETIMEDOUT'd or hit a stale listener and returned a phantom 404/401 from a route that provably exists
  (proven forensically: the repeatedly-failing port sat inside the run's own ephemeral-allocation window) — fixed
  with a `__mocks__/supertest.js` auto-mock (same adjacent-mock mechanism as firebase-admin) that keeps one shared
  server per app per file, zero test-file changes. (5) A regression the shared mongod introduced: an ad-hoc
  `npx jest <pattern>` matching several files (e.g. `reports` → reports + bugReports) runs them in **parallel
  workers** against one database and they stomp each other — fixed with per-worker DB names
  (`prepify-test-${JEST_WORKER_ID}`, plumbed through a test-only `connectDB(uri, dbName)` param; prod unchanged).
  Verified 24/24 stress runs green (12 sequential, 12 with two full suites concurrent; pre-fix was 8/12 and 14/16
  under the same load, 10–30% fail per run at baseline). Local review found no correctness issues; two cosmetic
  follow-ups noted-not-filed (an `afterAll` guard so a `beforeAll` connect failure prints cleanly; `asAdmin` could
  add `getUsers` to future-proof enrichment routes). **Wave 8 fully landed** — the §D-collision tail is drained.
- **2026-07-10** — **Wave 9 boarded (B1–B6)** from the [2026-07-09 multi-agent bug hunt](./sweeps/BUG_HUNT_2026-07-09.md).
  The hunt confirmed ~30 findings across all 8 subsystems (three runs — the first two hit session limits; the
  resume finished clean, 71 agents / 0 errors). The clear-cut fixes (H1, M2, M4, M5, M6, M9, L4, L7, D1) and the
  gamification/count-drift cluster (G1, G2, M7, L8, L9 — split `getGamificationCountsFor` off the tab-badge
  counts so XP/achievements derive from visibility-filtered counts, closing the public-profile leak; `saved`
  badge now matches the Saved-tab total) shipped in [#279](https://github.com/jclind/prepify/pull/279) with
  tests (frontend 659, backend 809 green). The un-fixed survivors are boarded here as **B1–B6** (all filed into
  BACKLOG.md under Bugs / UX / Tech debt, tagged with their finding ids). Lanes are mostly disjoint; **B1** and
  **B6** carry a #279 rebase/merge dependency (shared `useRecipeForm.ts` / `accountCounts.js`). The documented
  **won't-fix** findings (L1, L5, L6 — L6 was already a BACKLOG Bugs item — plus A1, L2) are intentionally not
  boarded: known DRIFT / accepted design per `API_CONTRACT.md` + `DATA_INTEGRITY_AUDIT.md`.
- **2026-07-10** — **B1 claimed** (`feat/b1-addrecipe-enrichment-draft-safety`). Claim recorded directly on
  `development` (same convention as S4–S7) so concurrent sessions see the lane taken. Scope: the Wave-9
  AddRecipe safety lane — **M3** (gate submit while any ingredient row's enrichment is in flight, so a create
  can't persist `ingredientData:null` + an understated `servingPrice` forever; `useRecipeForm.ts` /
  `IngredientsContainer.tsx`) and **D3** (pre-title content is never autosaved — draft creation gated on
  `canCreateDraft = !!title.trim()`; trigger on any substantive content or warn on unload, preserving the
  no-stray-keystroke-drafts intent; `useDraftAutosave.ts`). Both share the AddRecipe file surface → one lane.
  #279 (which rewrote `useRecipeForm.ts`) is already merged, so the branch forks from current `development` —
  no rebase pending. Verified `development` in sync with origin (0/0) and no Wave-9 lane in flight before
  claiming. Worktree not yet created.
- **2026-07-10** — **B1** implemented in `worktree feat+b1-addrecipe-enrichment-draft-safety` → PR
  [#281](https://github.com/jclind/prepify/pull/281) opened (`[P]`). **M3:** the per-row enrichment status map
  was container-local, so `handleSubmit` couldn't see in-flight lookups — lifted it into `useRecipeForm`
  (`IngredientStatus`/`withIngredientStatus` moved to the `ingredientEnrichment.ts` leaf module) and gated
  submission through the validator: pending rows → `errors.ingredients` + invalid-styled button + a neutral ⏳
  toast on a blocked click; the error clears **reactively** when enrichment settles (bounded by the 12s
  timeout), and rows settled as *errored* stay submittable (informed-degradation design unchanged). Edit mode
  gets the same gate for free. **D3:** `canCreateDraft` swapped from title-only to `hasDraftableContent()` —
  any non-default content field creates the draft (untitled drafts already fully supported server-side + in
  the Drafts UI); an all-default form still never creates one, preserving the no-throwaway-drafts intent.
  Tests: +12 across the validator / AddRecipe integration (blocked-while-loading, errored-doesn't-block,
  reactive clear, unmount flush persists pre-title content, pristine form creates nothing) /
  `hasDraftableContent` units. Gates: tsc clean, Vitest 687/87 files, build OK (no `server/` change).
  Runtime-verified end-to-end on the live dev stack (real signup; enrichment request held open 8s → submit
  blocked → self-clear → publish; untitled description-only draft appears in the Drafts tab; artifacts
  cleaned up).
- **2026-07-10** — **B1 local review** (8-angle finder fan-out on [#281](https://github.com/jclind/prepify/pull/281))
  surfaced one real gap, fixed in-lane (`11c7d50`): **the draft/edit path bypassed the new enrichment gate** —
  a draft autosaved mid-lookup persists `ingredientData:null` and resumed with an empty status map, so the row
  rendered settled and publish went through with null data (M3 back via the draft path D3 makes common). Fixed
  by seeding `missingDataStatuses()` as `error` (retryable) on draft hydration + edit-mode init (also heals
  pre-gate recipes stored with null rows); runtime-verified (resume → retry badge → retry heals). Polish folded
  in: removed-row late-settle no longer toasts/resurrects status; blocked-submit toast only when pending is the
  sole blocker (copy single-sourced); `hasDraftableContent` rebuilt on a mapped type over
  `Required<RecipeDraftContent>` (a new form field breaks the build until classified — kills the silent-exclusion
  D3-recurrence risk); `useCallback` per CONVENTIONS §2.7; stale title-gate comments corrected. **Three
  follow-ups filed to BACKLOG.md, not fixed:** server-side `servingPrice` recompute (out of lane surface, pairs
  with B3), `beforeunload`/`pagehide` draft flush, signed-out draft-error badge copy. Vitest 691 green (+4).
- **2026-07-10** — **B2 merged** ([#283](https://github.com/jclind/prepify/pull/283), CI green — Backend/Frontend/
  E2e/Fallow/Static/GitGuardian all pass) into `development`; worktree torn down. Root cause: the accumulate
  effect in `usePaginatedLoadMore` keyed purely on the `data` object reference, so a background refetch of the
  already-loaded page (e.g. react-query's default `refetchOnWindowFocus` firing after a rating changes on a
  saved recipe) produced a new `data` reference for the same page and got appended again instead of replacing
  it — duplicate cards, duplicate React keys, inflated `isMore`. Fix tracks the last-merged page + a snapshot of
  `items` from before it (`mergedPageRef`/`baseItemsRef`); a same-page refetch now replaces that page's slice.
  Verified beyond the gates (`tsc`, full Vitest 677 green, build): live-reproduced the exact bug against the real
  dev DB/Firebase auth in a headless browser (loaded page 1, mutated a page-1 recipe's rating, dispatched the
  `visibilitychange` event react-query's focus manager listens for → 8→10 cards + React duplicate-key warning on
  the pre-fix hook), then confirmed the identical repro holds clean on the fixed hook (stays at 8, no dupes, no
  warnings). Test fixtures cleaned up after. First Wave-9 track done.
- **2026-07-10** — **B4 claimed** (`feat/b4-quantity-display-fractions-ranges`). Claim recorded directly on
  `development` (same convention as S4–S7/B1) so concurrent sessions see the lane taken. Scope: the Wave-9
  quantity-rendering lane — **I2** (`closestFraction` in `src/util/formatQuantity.ts:22` snaps every non-integer
  to one of 9 fractions and never rounds up past 7/8, so `[0.9375, 1.0)` renders "7/8" instead of the next whole
  number, and every non-"nice" amount carries up to ~1/16 error) and **I3** (ingredient ranges like "2-3 cups"
  are flattened to the low end everywhere — `ParsedIngredient` carries `minQty`/`maxQty` but no renderer reads
  them: `SingleRecipe.tsx`, `PrintableRecipe.tsx`, `IngredientItemText.tsx` show only `quantity`, and
  `updateIngredients.ts` scales only `quantity`). Both are one quantity-rendering surface → one lane; `SingleRecipe.tsx`
  overlaps nothing else this wave, and the lane is disjoint from the in-flight B1 (AddRecipe hooks/container).
  Verified `development` in sync with origin (0/0) before claiming. Worktree not yet created.
- **2026-07-10** — **B1 merged** ([#281](https://github.com/jclind/prepify/pull/281), merge commit `a6fa8ef`; CI
  green — Backend/Frontend/E2e/Fallow/Static/GitGuardian all pass) into `development`; worktree torn down.
  Rebased onto the B2-merged base first (only the `BACKLOG_ROADMAP.md` board/log chokepoint conflicted — both
  sides kept — no code conflict, since B2 was pagination-only). **M3:** the per-row enrichment status map, once
  container-local, is now lifted into `useRecipeForm` and gated through the validator — a submit while any row's
  lookup is in flight is blocked (`errors.ingredients` + invalid-styled button + a ⏳ toast **only** when pending
  is the sole blocker), and the block clears **reactively** when enrichment settles (bounded by the 12s timeout);
  rows that settled *errored* stay publishable (informed-degradation unchanged), so a recipe can no longer persist
  `ingredientData:null` + an understated `servingPrice`. Edit mode inherits the gate. **D3:** draft creation
  swapped from title-only (`!!title.trim()`) to `hasDraftableContent()` (a mapped type over
  `Required<RecipeDraftContent>`, so a future field can't silently fall out of the gate) — any real content now
  autosaves as an "Untitled draft"; a pristine form still creates nothing. **Local review** (8-angle fan-out)
  caught + fixed in-lane the draft/edit gate-bypass (resumed/edited rows with null data rendered settled → seed
  them `error`/retryable on hydration + edit-init, which also heals pre-gate recipes). Verified beyond the gates
  (tsc, Vitest 691 green, build) with a full runtime drive on the live dev stack (real signup; enrichment held
  open 8s → submit blocked → self-clear → publish with the enriched row; untitled description-only draft lands
  in the Drafts tab; mid-enrichment draft resumes with the retry badge, retry heals; sole-blocker toast
  suppression confirmed as a probe); all test data cleaned up. **Three follow-ups filed to BACKLOG.md, not
  fixed:** server-side `servingPrice` recompute (out of lane surface, pairs with B3), a `beforeunload`/`pagehide`
  draft flush (a hard refresh inside the 1.5s debounce still loses edits), and auth-aware copy for the signed-out
  draft-error badge.
- **2026-07-10** — **B4** implemented in `worktree-feat+b4-quantity-display-fractions-ranges` → PR
  [#284](https://github.com/jclind/prepify/pull/284) opened (`[P]`). Both quantity-rendering bugs from the bug
  hunt: **I2** — `closestFraction` snapped every remainder to one of 9 fractions topping out at 7/8, so decimals
  in `[0.9375, 1)` rendered "7/8" instead of rounding up (`0.95`→"7/8"); now rolls over to the next whole number
  when the remainder is at least as close to 1 as to the nearest fraction (0.9375 ties up) → `0.95`→"1",
  `1.96`→"2", while sub-threshold `1.9`→"1 7/8" is unchanged. **I3** — `ParsedIngredient` carried
  `minQty`/`maxQty` but no renderer read them, so "2-3 cups" flattened to "2 cups" on the recipe page, printable
  view, and add-recipe row; added `formatIngredientQuantity()` as the single display entry point (renders
  `min–max` when a distinct upper bound was captured, else the single quantity) and routed all three renderers
  through it; `updateIngredients` now scales `minQty`/`maxQty` alongside `quantity` so a range rescales with
  servings (2–3 → 4–6). Tests: rollover cases + `formatIngredientQuantity` range/single/empty +
  `updateIngredients` range scaling. Gates green (`tsc`, Vitest 682, build). Runtime-verified headless against
  the dev client+API: "2-3 cups flour"→"2–3", "0.95 lb beef"→"1", servings-double→"4–6". Left one labeled dev
  test recipe (consistent with the existing add-recipe smoke tool).
- **2026-07-10** — **B3 claimed and implemented** (`worktree-feat+b3-ingredient-parse-limiter-rate-limited`) →
  PR [#282](https://github.com/jclind/prepify/pull/282) opened (`[P]`). Scope: I1's two-part fix. **(1)** the
  `parseLimiter` on `POST /api/ingredients/parse` sat at the factory default (30/min) while `MAX_INGREDIENTS`
  is 50 and the add-recipe flow fires one parse per ingredient plus edits/retries — a max-size recipe alone
  tripped the 429 on its tail rows; raised the limit to `MAX_INGREDIENTS + 40` (90/min) and exported
  `MAX_INGREDIENTS` from `recipeLimits.js` so the two stay coupled. **(2)** the frontend silently ignored the
  server's `RATE_LIMITED` code: `getIngredientData` (`src/api/recipes.ts`) now detects the 429 + code, reads
  the `Retry-After` header, and returns an honest wait message plus a `retryAt` timestamp (added to
  `IngredientsType`'s error variant in `types.ts`); `IngredientsContainer.tsx` and `IngredientItem.tsx` toast
  that honest message and disable the row's retry button until the cooldown passes (a self-clearing
  `useEffect` timer in `IngredientItem`, no polling) instead of the old "Retry" affordance that immediately
  re-429'd. New `server/__tests__/ingredientParseLimiter.test.js` exercises the *real* limiter instance (not
  mocked) end-to-end via supertest. Full gates green (server Jest 843/843, Vitest 682/682, `tsc --noEmit`,
  `npm run build`). Runtime-verified against the live dev server via a minted Firebase custom token exchanged
  for a real ID token: a concurrent burst past the new limit came back `429` with `code:'RATE_LIMITED'` and a
  real `Retry-After: 59` header — the exact contract the client now branches on. (Couldn't runtime-verify the
  full add-recipe browser UI: the real ingredient-enrichment proxy isn't reachable from this sandbox's
  network, so every non-429 lookup hangs; the API-layer burst test plus the component test suite cover the
  same behavior without that dependency.)
- **2026-07-10** — **B3 follow-up: live UI verification + local review.** Ran a headless-Chromium `/verify`
  pass against the running dev server (signed in via the app's own `window.__cy_signIn__` Cypress-style
  bootstrap): pre-exhausted a uid's parse-limiter bucket via a direct HTTP burst, then drove the real
  add-recipe ingredients UI — confirmed the honest "hit the ingredient lookup limit" toast, a disabled Retry
  button (🔍 clicking it fired zero new `/api/ingredients/parse` requests), and the button self-clearing
  ~60s later via the `useEffect` timer alone, no reload — superseding the "couldn't runtime-verify the full
  add-recipe browser UI" caveat two entries up. Verdict: PASS. A local code review then flagged one real gap
  — the edit-path (`IngredientItem.tsx`'s `handleEditSubmit`) `RATE_LIMITED` toast/branch had no test coverage,
  only the add path did — closed by a new test in `src/test/IngredientItemEdit.test.tsx` (Vitest 683/683).
  That same review surfaced an unrelated pre-existing bug worth tracking separately: submitting an edit via
  Enter re-fires `handleEditSubmit` a second time, because its own trailing `editInputRef.current.blur()`
  call re-triggers `FormInput`'s `onBlur` (wired to the same handler) — double network calls/toasts on every
  edit-submit. Not part of B3's scope; not fixed here.
- **2026-07-10** — **B3 merged** ([#282](https://github.com/jclind/prepify/pull/282), merge commit `310dee1`;
  CI green — Backend/Frontend/E2e/Fallow/Static/GitGuardian all pass) into `development`; worktree torn down.
  Rebase note: the branch had gone `DIRTY`/`CONFLICTING` against `development` (B1 and B2 both merged in the
  interim, both touching the `BACKLOG_ROADMAP.md` board/log chokepoint) — which silently suppressed the
  `pull_request` CI trigger entirely (no error, just zero workflow runs, even after a retrigger push and a
  close/reopen). Root-caused via this doc's own landing gotcha note, rebased onto current `development`
  (board/log conflicts resolved keeping both sides; one real code conflict in
  `src/test/IngredientsContainer.test.tsx` where B1's new "row removed mid-flight" test and B3's new
  "rate limited" tests landed at the same anchor — kept both blocks), full gates re-verified post-rebase
  (Vitest 699/699, Jest 843/843, `tsc` clean), then CI ran for real and passed. Scope recap: raised the
  ingredient-parse limiter from the factory default (30/min, below `MAX_INGREDIENTS`=50) to
  `MAX_INGREDIENTS + 40` (90/min); the client now detects a `RATE_LIMITED` 429, reads `Retry-After`, and
  shows an honest wait toast + a self-clearing disabled retry button instead of silently understating price.
  A local code review (post-open) closed an edit-path test gap and filed one unrelated pre-existing bug
  (edit-submit-via-Enter double-fires via its own `blur()` call) to `BACKLOG.md`, not fixed in this PR.
- **2026-07-10** — **B5 claimed** (`worktree-feat+b5-draft-put-concurrency-guard`). Claim recorded directly on
  `development` (same convention as prior lanes) so concurrent sessions see the lane taken. Scope: `PUT
  /drafts/:id` (`server/routes/drafts.js:112`) does a full-document `$set` of the client's whole
  `draftContent` with no `updatedAt`/version precondition, so two tabs editing the same draft last-write-wins
  clobber (tab B's stale full body silently erases tab A's ingredient additions) — add a version/timestamp
  guard on the update and surface a conflict response instead of silently overwriting. Verified no existing
  B5 branch/worktree and `development` in sync with origin before claiming. Worktree not yet created.
- **2026-07-10** — **B6 claimed** (`worktree-feat+b6-account-counts-badge-parity`). Claim recorded directly
  on `development` (same convention as prior lanes) so concurrent sessions see the lane taken. Scope:
  `getAccountCountsFor` (`server/util/accountCounts.js`) returns raw `countDocuments` for `recipes` and
  `ratings`, but their tabs filter the list they sit on — `getCreatedRecipes` (`users.js:80`) applies
  `RECIPE_OWNER_VISIBLE`, and `getSingleUserReviews` (`reviews.js:321`, `returnRecipeData=true` path) applies
  `REVIEW_VISIBLE` *and* drops any rating whose recipe isn't `RECIPE_VISIBLE` — so a badge can read higher
  than its list for a user with hidden/unpublished recipes or hidden-recipe ratings. Fix: filter each count
  to match. Dependency on [#279](https://github.com/jclind/prepify/pull/279) (rewrote this file, added the
  `saved` filter this mirrors) is satisfied — confirmed merged. Verified no existing B6 branch/worktree and
  `development` in sync with origin before claiming. Worktree not yet created.
- **2026-07-10** — **B6** implemented in `worktree-feat+b6-account-counts-badge-parity` → PR
  [#285](https://github.com/jclind/prepify/pull/285) opened (`[P]`). `getAccountCountsFor`'s `recipes` badge
  now filters `RECIPE_OWNER_VISIBLE` (matches `getCreatedRecipes`); the `ratings` badge goes through a new
  `countVisibleRatings`, excluding moderation-hidden ratings and ratings whose recipe isn't `RECIPE_VISIBLE`
  (matches `getSingleUserReviews`'s `returnRecipeData` join). A medium-effort local code review found one
  simplification: the first pass duplicated `reviews.js`'s correlated `$lookup`/`$expr`/`$toString` join;
  since `ratings` carries a unique `{userId, recipeId}` index, `countVisibleRatings` was rewritten to the
  cheaper id-list + `countDocuments` shape `countVisibleSaved` already uses in this file — no correlated
  subquery, no duplicated join logic. Extended `server/__tests__/users.test.js` (owner `pending_review` kept,
  hidden/unpublished excluded from the recipes badge; ratings on hidden/unpublished/pending_review recipes
  excluded; moderation-hidden ratings excluded) — server Jest 846/846, Vitest 699/699 (2 pre-existing skips),
  `tsc` clean, build green.
- **2026-07-10** — **B6 merged** ([#285](https://github.com/jclind/prepify/pull/285), CI green — Backend/
  Frontend/E2e/Static/Fallow/GitGuardian all pass) into `development`; worktree torn down. Runtime-verified
  end-to-end against the live dev server + dev Mongo (not just Jest): minted a real Firebase ID token, seeded
  a test account with a published/`pending_review`/`hidden`/`unpublished` recipe and ratings on a visible
  recipe / a since-hidden recipe / a moderation-hidden review, then confirmed `GET /api/getAccountCounts`'s
  `recipes`/`ratings` badges matched `GET /api/getCreatedRecipes` and `GET /api/getSingleUserReviews`'s list
  lengths exactly (2 vs 2, 1 vs 1). A follow-up probe confirmed a rating with a dangling `recipeId` (hard-
  deleted recipe) degrades to excluded, not a crash. All scratch data cleaned up and independently confirmed
  removed from dev Mongo. Last open Wave-9 track — the board is now fully drained again.
- **2026-07-10** — **B4 merged** ([#284](https://github.com/jclind/prepify/pull/284), merge `05659be`). Both
  quantity-rendering bugs from the bug hunt shipped. **I2** — `closestFraction` now rolls a remainder over to
  the next whole number when it's at least as close to 1 as to the nearest table fraction (0.9375 ties up), so
  `0.95`→"1", `1.96`→"2" instead of snapping to "7/8"; sub-threshold `1.9`→"1 7/8" unchanged. **I3** — added
  `formatIngredientQuantity()` as the single display entry point (renders `min–max` when a distinct upper
  bound was captured, else the single quantity, else '') and routed SingleRecipe, PrintableRecipe, and the
  add-recipe row through it; `updateIngredients` scales `minQty`/`maxQty` alongside `quantity` so a range
  rescales with servings (2–3 → 4–6). Folded in during review: (a) `formatIngredientQuantity` renders '' for a
  falsy (0/null) quantity, matching the prior truthiness guards — caught by /verify as a "0 salt" regression
  before merge; (b) a narrow range whose bounds round to the same fraction collapses to the single value
  instead of reading "1–1". Verified: gates green (`tsc`, Vitest, build) + runtime-verified headless against
  the dev client+API (ranges, rollover boundary both sides, servings rescale, zero-quantity rows). Left two
  labeled dev test recipes (consistent with the existing add-recipe smoke tool). No follow-ups filed;
  `closestFraction` snapping tiny above-whole decimals up to 1/8 (`2.03`→"2 1/8") is pre-existing and out of
  scope.
- **2026-07-10** — **B5 merged** ([#286](https://github.com/jclind/prepify/pull/286), merge `abb890b`). Closed
  **D2**: `PUT /drafts/:id` did a full-document `$set` with no version precondition, so two tabs autosaving the
  same draft would silently clobber each other (last write wins). The client now sends the `updatedAt` of the
  draft version it's editing from; the server conditions the `findOneAndUpdate` on the stored draft still
  carrying that value and 409s `{code: 'DRAFT_CONFLICT', draft: <latest>}` on mismatch (distinguished from a
  genuine 404 if the draft was deleted in the interim) instead of overwriting. `useDraftAutosave` tracks the
  known version internally (bumped from each successful save's response, re-seeded only when `draftId` itself
  changes so a stale parent re-render can't clobber it), surfaces the conflict via a toast, and stops retrying
  against that draft until reload. Gates green (`tsc`, Vitest 701/701, Jest 845/845, build); verified twice at
  runtime — a direct two-tab HTTP simulation against the dev API, then a full real-browser two-tab session
  (Firebase sign-in via the Cypress bridge, `test-cypress-user` fixture, three pages sharing one browser
  context) confirming the conflict toast/status surface in the stale tab and the other tab's content survives.
  Folded in a "driving a signed-in flow" recipe into `.claude/skills/run-prepify/SKILL.md` (auth via
  `window.__cy_signIn__` + a minted custom token, the `test-cypress-user` fixture gotcha, multi-tab-via-shared-
  context pattern) for future verify passes. No follow-ups filed.
- **2026-07-10** — **Wave 10 boarded + batch one claimed** (V2/V3/V4/V6/V7). Wave 9 drained fully today
  (B1–B6 all merged), so the wave-9 review tail (filed off #281/#282) + the open test-quality-audit
  findings were boarded as 8 file-disjoint lanes V1–V8. **Orchestrated run:** a single session is
  dispatching one subagent per lane in its own worktree (model-matched per lane: Haiku on V2, Sonnet on
  V3/V4/V6/V7; Opus reserved for V5/V8 in batch two), each stopping at PR-open — merges + board flips stay
  serialized in the orchestrator to avoid the B1-style docs-rebase conflicts. Batch two (V1/V5/V8) goes
  out after a quality read on batch one. Verified before claiming: `development` 0/0 with origin, no live
  worktrees (B1/B3's torn down post-merge), no unmerged claims anywhere. Branches:
  `feat/v2-reports-pagination-guard`, `feat/v3-draft-cap-toctou`, `feat/v4-blocklist-unicode-fold`,
  `feat/v6-ingredient-edit-double-submit`, `feat/v7-client-contract-nits`.
- **2026-07-10** — **Wave 10 batch one landed** (V2 [#289] merge `a322c6b`, V3 [#291] `6d3673d`, V4 [#288]
  `aa266d9`, V6 [#287] `56df0d4`, V7 [#290] `47847a2` — all CI-green, merged serially by the orchestrator
  after per-PR diff review; owner approved the merge policy for green Wave-10 PRs). First orchestrated
  wave: one model-matched subagent per lane in an isolated worktree, stop-at-PR-open, merges/board-flips
  serialized here. **Quality read:** Sonnet lanes strong (V4 found the pre-`tokenize()` fold requirement
  the filing missed; V3 justified post-insert-trim over a guarded write; V6 proved its pin by stash-out;
  V7 navigated the FormInput string-at-runtime gotcha). Haiku (V2) fixed the bug correctly but made two
  out-of-scope punctuation/copy edits (reverted in `d45db94`) — future mechanical lanes stay on Sonnet.
  **Process lesson recorded:** three agents initially wandered into the MAIN checkout instead of their
  worktrees (two self-corrected verifiably; V2 didn't notice) — batch two prompts now open with a hard
  `git rev-parse --show-toplevel` discipline check. Follow-ups filed in BACKLOG.md: `InstructionItem`
  double-submit sibling (V6), `collections.js` cap TOCTOU sibling (V3), `FormInput` unchecked-cast
  type-safety (V7). Worktrees/branches torn down.
- **2026-07-10** — **Wave 10 batch two: V1 + V5 landed** (V1 [#292] merge `32f78c4`, V5 [#293] `21a9d22`;
  CI-green, diff-reviewed, merged under the owner-approved green-Wave-10 policy). **V1** (Sonnet):
  `server/util/calculateServingPrice.js` mirrors the client util with one deliberate, commented divergence
  (the client's `<= 0` guard misses NaN — comparisons with NaN are false — so the server uses
  `!(Number(s) > 0)`); create+edit both recompute and ignore the client value; edit falls back to stored
  `servings` when the body omits it; `backfillServingPrice.js` deduped onto the shared helper. **V5**
  (Opus): `normalizeRatingTypes.js`, house ops-script shape (dry-run default, `--apply`, exit-2-on-pending
  as a cutover check); nulls/empties untouched, garbage reported never written, idempotent; 11 tests.
  **V5's key catch (filed):** `addReview` still WRITES string `reviewCreatedAt`, and the New sort works
  today *because* the field is uniformly string-typed — so the prod `--apply` and the write-path numeric
  flip must ship as one cutover step, in neither order alone. Both worktrees/branches torn down.
  **V8 (Opus) still in flight** — last batch-two lane.
- **2026-07-10** — **V8 merged ([#294] merge `3ae9313`) — Wave 10 fully drained** (8/8 lanes `[x]` in one
  day). V8 (Opus) closed both items: the `fetch`-keepalive unload flush (sync token cache off the axios
  interceptor + `warmAuth`; carries B5's `updatedAt`; bfcache-guarded) and the signed-out badge — the
  latter with a **stale-premise correction**: `/add-recipe` already sits in the `PrivateRoute` group, so
  the filed symptom is unreachable via routing; the calm badge shipped as defense-in-depth. Merge was
  gated on **live browser verification** (the keepalive-past-teardown claim is unprovable in jsdom):
  all four checks passed against the dev stack, and the verification **exposed + fixed a pre-existing B5
  bug** — mounting AddRecipe with `?draftId` (the drafts-list resume flow) never seeded `updatedAtRef`,
  so every autosave 409'd into the conflict latch; regression test proven failing on the old deps.
  **Wave 10 orchestration retro:** 8 lanes, 8 first-pass PRs, 0 rework rounds beyond one reverted
  scope-creep (Haiku/V2) and one directed verification pass (V8); three follow-ups + one cutover-sequencing
  hazard filed; the InstructionItem/collections.js/FormInput siblings + the rating-cutover pair are the
  natural seeds of a small Wave 11. Orphaned dev servers from pre-wave worktrees (ports 3001/3003/3004)
  killed during cleanup. All worktrees/branches torn down; board clean.
- **2026-07-10** — **Wave 11 boarded + batch one claimed** (T1/T2/T4; T3 held for batch two). The
  Wave-10 review-tail seeds: **T1** `InstructionItem` Enter double-submit (V6's shape, ref-guard
  mirror of [#287]) · **T2** `collections.js` 50-cap TOCTOU (V3's shape, post-insert-trim mirror of
  [#291]) · **T4** API contract normalization — `deleteReview` 403 → 404 to match `removeRating`
  (design decision pre-made from the `drafts.js` convention: 404 = no such doc, 403 = exists but not
  yours) + `bug-reports` `submitLimiter` plain-text 429 → house `{ error, code: 'RATE_LIMITED' }`
  JSON, with `docs/API_CONTRACT.md` updated to match. Boarding verification: the filed
  API-contract item's `GET /api/reports` unclamped-pagination bullet is **already fixed** (V2 [#289]
  landed the coerce/clamp/cap — confirmed on disk at `reports.js:198-201`), so T4 shrinks to the two
  normalizations. **T3** (`FormInput` `setVal(next as T)` type-safety) is claimed-at-dispatch in
  batch two because `FormInput`'s consumers include T1's file. The `addReview` numeric write-path
  flip stays **un-boarded** (owner-cutover-coupled, see the V5 warning). Same orchestration pattern
  as Wave 10: subagent-per-lane in worktrees (Sonnet on T1/T2/T4, Opus on T3), agents stop at
  PR-open, merges/board-flips serialized here under the owner's green-wave merge policy.
- **2026-07-10** — **Wave 11 batch one landed** (T2 [#296] merge `4ec54a8`, T1 [#295] `3d6a634`, T4 [#297]
  `c855126`; CI-green, diff-reviewed, merged under the owner-approved green-Wave-11 policy — re-confirmed
  via AskUserQuestion per the standing protocol). **T2** (Sonnet): post-insert trim adapted from V3 to the
  array-on-one-doc shape ($push position = commit order, keep-oldest-50, $pull overflow); filed the missing
  per-uid rate limiter on `POST /collections`. **T1** (Sonnet): ref-guard mirror of #287 — and the
  orchestrator's diff review caught a latent stuck-flag edge in the #287 pattern itself (a genuine
  click-away leaves the suppress flag set because the trailing self-`blur()` no-ops on an already-blurred
  element; the NEXT session's click-away submit is then swallowed and edit mode sticks open). jsdom masked
  it (`fireEvent.blur` doesn't move real focus), so the rework hardened BOTH `InstructionItem` and the
  already-merged `IngredientItem` with reset-on-edit-entry, pinned by two-session regression tests that
  move REAL focus (`element.focus()`), each proven failing pre-fix. Pattern note for future blur-wired
  handlers: prefer real-focus-movement tests over `fireEvent.blur`. **T4** (Sonnet): 404 standardization
  (deleteReview + the folded-in editReview case) and the submitLimiter house-JSON 429; the orchestrator
  added one commit striking the contract doc's stale pagination DRIFT bullet (fixed by #289). The
  `resolveBugReport` 409-without-`code` wart stays recorded in API_CONTRACT.md DRIFT (not re-filed). **T3
  claimed + dispatched** (batch two, Opus) — last lane of the wave. Ops note: a `gh pr checks --watch`
  poll tripped GitHub's secondary rate limit; switched to 60s-interval monitors.
- **2026-07-10** — **T3 merged ([#298] merge `2edf337`) — Wave 11 fully drained** (4/4 lanes `[x]`,
  boarded and landed the same day, same-day as Wave 10). T3 (Opus) chose the honest-string surface over a
  parse-prop design (a parse prop would relocate rather than delete the cast and touch ~11 string call
  sites): `FormInput` drops its generic, numeric consumers (`ServingsInput`, `TimeInput`) coerce at their
  own boundaries, `RecipeFormState.servings` is honestly `string` with `String()` at both hydration points.
  Orchestrator review pressure-tested the zero-runtime-change claim across persistence boundaries and it
  holds: the draft `draftContent` builder already `Number()`-coerced servings pre-PR (draft docs keep
  storing numbers), submit is pinned by a `typeof payload.servings === 'number'` assertion, hydrated
  strings render/validate/re-save identically. Future numeric misuse is a compile error, self-verified by
  `@ts-expect-error` type-tests — which had to live in a new `src/test-d/` because `src/test` is
  tsconfig-excluded; that type-coverage gap is filed, along with a sweep for other compound inputs hiding
  the TimeInput child-feeds-numeric-object shape. **Wave 11 retro:** 4 lanes, 4 PRs (#295–#298), one
  directed rework round (T1's stuck-flag hardening — the orchestrator diff review catching a latent bug in
  the already-merged #287 pattern was the wave's highest-value find), zero worktree-discipline violations
  (the hard preamble held again), three follow-ups + one rate-limiter gap filed. Worktrees/branches torn
  down; 14 stale merged `worktree-*` placeholder branches from earlier waves pruned
  (`worktree-feat+moderation-pr-c-ratelimiter` kept — it holds unmerged commits, owner to disposition).
- **2026-07-10** — **Wave 12 boarded + all three lanes claimed/dispatched** (U1 collections per-uid
  rate limiter [Sonnet] · U2 typecheck-the-tests [Opus, **scope-gated**: tsc error count reported
  before fixing, pause for an orchestrator scope call past ~25 errors or any non-typing fix; merge
  gated on a typing-only diff] · U3 compound-input sweep [Sonnet, **audit-first**: findings before
  fixes, fix phase gated on an explicit go]). Seeds are the three filed off Wave 11's lane reviews;
  the `addReview` numeric flip stays held for the owner's V5 cutover.
- **2026-07-10** — **U3 closed clean, no code change** — the compound-input audit (Sonnet, read-only)
  found **zero live instances** of the pre-#298 string-into-number lie: every `FormInput` consumer
  (13 checked), every raw `<input>` outside `FormInput`, and every compound aggregation point is
  honest-string state or coerces at the correct boundary (`SingleRecipe`'s servings stepper already
  mirrors the reference pattern). 9 sweep angles run and enumerated in the report; zero commits, clean
  worktree. Watch items recorded on the BACKLOG tick rather than filed (no action today): inert
  `RecipeFormState.fridgeLife`/`freezerLife` numeric fields with no UI control, and
  `Analytics.tsx`'s un-annotated button-driven `days`.
- **2026-07-10** — **U1 merged ([#299] merge `9fc5ad1`)** — `collectionWriteLimiter` (30/min default,
  justified vs the recipe surface's 12/min by no per-write paid cost) on `POST /collections` +
  `PATCH /collections/:id` with one shared bucket (the editRecipe/editReview convention); delete and
  membership-toggle left unlimited, matching every sibling delete/toggle route, with in-code rationale.
  Pinned by a real-429 `NODE_ENV`-flip test (mixed create+rename budget drain) + wiring-test cases; Jest
  879 green; diff-reviewed against the sibling mounts; merged on verified head `b51000a`, all 6 CI checks
  green. API_CONTRACT.md collections routes updated for the limiter/429. Lane finds filed in BACKLOG.md:
  **`drafts.js` mounts no limiter at all** (corrects this item's premise; flagged as NOT copy-paste — the
  draft PUT is the 1.5s-debounce autosave path and #294's unload flush must not eat a 429) and
  **collection names skip `moderateText`** (decide owner-private visibility first; may be won't-fix).
  Wave 12 remaining: U2 (typecheck-the-tests) still in flight.
- **2026-07-10** — **U2 merged ([#300] merge `2cb1fbe`) — Wave 12 fully drained** (U1/U2 merged + U3
  closed clean, boarded and landed the same day as Waves 10 and 11). The scope gate earned its keep:
  the agent measured first (1292 errors under a naive main-include — the Cypress config files inject a
  global Chai `expect` that shadows Vitest's; 17 honest errors; 12 after an ES2022 lib bump), paused at
  the decision gate with 9 clean fix-forwards and 3 judgment calls, and the orchestrator ruled: a
  type-level `getIngredientData` return narrowing in `src/api/recipes.ts` (authorized — zero runtime
  effect, fixes a real prod-type gap), `@ts-expect-error` over rewriting the unreachable numeric-0
  servings assertion (follow-up filed), and a declared `toHaveBeenCalledOnce`→`toHaveBeenCalledTimes(1)`
  swap. Also removed the vestigial pre-Vitest `@types/jest` (the suite had been typed against Jest's
  matcher shapes). CI's Static job now runs `tsc --noEmit -p tsconfig.tests.json`, so test-type drift
  fails CI. Merge gate held: diff verified typing-only, suite totals byte-identical (735/2), merged on
  verified head `ecb861c`, all 6 checks green. **Wave 12 retro:** 3 lanes → 2 PRs (#299, #300) + 1
  clean-audit close; one scope-gate pause resolved by directed rulings (no rework rounds); zero
  worktree-discipline violations; 3 follow-ups filed (drafts.js limiter w/ autosave caveat,
  collection-name moderation decision, numeric-0 test modernization) + 2 watch items noted.
- **2026-07-11** — **Independent audit of Waves 10–12: CLEAN.** A separate read-only Opus session
  adversarially verified all 15 lanes against disk/git/fresh test runs (all gates green at the
  yesterday baselines: tsc 0, tests-tsc 0, Vitest 90/735/2, build, Jest 40/879; every behavioral
  claim confirmed pinned, incl. both TOCTOU concurrency tests, both real-focus double-submit
  guards, and #300's typing-only diff). Two findings, both fixed same-day by the orchestrator:
  **(1) doc-drift** — API_CONTRACT.md's `GET /api/reports` inline Request text still described the
  pre-#289 unclamped pagination (T4/#297 struck the DRIFT bullet but missed the endpoint's own
  prose; now rewritten with correct reports.js:190/:198-201 refs); **(2) branch residue** — Wave
  10's 8 merged `origin/feat/v*` branches + merged `origin/worktree-feat+button-hover-audit` +
  local merged `feat/b1`/`feat/b2` deleted after re-verifying 0 unmerged commits each
  (`feat/legal-pages` and the unmerged `worktree-feat+moderation-pr-c-ratelimiter` untouched).
  Not-verifiable items (unchanged, by design): V5 prod `--apply`, #294's live-browser unload flush
  (code + regression tests confirmed; browser pass was done at merge time).
- **2026-07-11** — **Wave 13 boarded + both lanes claimed/dispatched** (F1 drafts.js POST-only
  per-uid rate limiter · F2 numeric-0 servings test modernization — the final two code seeds off
  Wave 12; the third seed, collection-name moderation, closed won't-fix by owner decision the same
  day). Same orchestrated pattern: subagent-per-lane in worktrees (both Sonnet — mechanical,
  pattern-mirroring lanes), agents stop at PR-open, merges/flips/ticks serialized in the
  orchestrator. F1 carries a pre-made design call (limit POST only; PUT is the autosave path —
  see the Wave 13 section); F2's merge gate allows Vitest-total drift only from its own rewritten
  assertions. Merge approval to be re-confirmed via one AskUserQuestion at merge time.
- **2026-07-11** — **F1 + F2 merged — Wave 13 fully drained, board empty of code seeds.** F2
  ([#301](https://github.com/jclind/prepify/pull/301), merge `afbcd5b`, head `349920a`) and F1
  ([#302](https://github.com/jclind/prepify/pull/302), merge `5e56b6b`, head `6e1361d`), both
  diff-reviewed and merged after all 6 checks green on their exact head SHAs. Close-out: both
  BACKLOG.md items ticked; API_CONTRACT.md drafts section updated — the flagged POST 429 plus
  incidental pre-existing drift fixed (the PUT entry predated #286: its required `updatedAt`
  precondition, the `DRAFT_CONFLICT` 409 with the current-doc payload, and the delete-race
  404-not-200-null behavior were all undocumented, and the drafts handler line refs were stale;
  the "DRIFT — collections/drafts/gamification" summary's `200 null` claim corrected likewise).
  Teardown: both agent worktrees removed, lane branches deleted local+remote (the merged
  `worktree-agent-*` placeholders pruned with `-d`), `git branch -r --merged` swept clean.
  **Wave 13 retro:** 2 lanes → 2 PRs, zero worktree violations, zero rework rounds — both
  pre-made design calls (POST-only limiter; in-place assertion rewrite) came back implemented
  verbatim, with F1's agent independently handling the DRAFT_LIMIT-409-below-the-rate-cap test
  interaction correctly. Remaining board: owner-gated ops only (V5 sequencing-critical cutover,
  W1, I1/I2) + two branches awaiting owner disposition.
- **2026-07-11** — **Wave 14 merged (five overnight-authored PRs) — the sweep's fix lanes are
  drained.** The overnight cutover-readiness session had left lanes A–E open with merges held;
  this session diff-reviewed all five and merged after all-green CI on each head: #304 `0642768`
  (IngredientItem in-flight guard, deferred-promise + real-focus tests) · #307 `0bcd854` (drafts
  404-wedge recovery: hook refs + caller id/URL cleared, re-create on next edit, flush pinned) ·
  #306 `421f239` (pagination floors on 9 routes + 11 tests) · #305 `e2adec9` (prod hardening:
  live /health ping 200/503, graceful shutdown, fatal-error Sentry+exit, quiet CORS 403, /api
  JSON 404, FRONTEND_URLS warning, CI `release` trigger) · #308 `ce301b3` (D1 ratings index
  boot-provisioned with script-identical spec, `requireActive` on /parse, structural
  no-limiter-on-PUT pin; its DEVIATION — keeping `username_1` because the setUsername rename
  cascade still queries ratings by username — verified against auth.js:191-194 before merge).
  Review also hand-verified what CI can't see: #305's index.js shutdown path (`closeDB` export)
  and the #306↔#308 cross-PR seed/unique-index composition; full local gates re-run on the
  merged HEAD: tsc 0 ×2, Vitest 739/2, server Jest 43/902. Close-out: BACKLOG sweep items
  ticked (3 P2 + 10 P3 fixed; 7 P3 remain deliberately unclaimed + 1 new seed filed: migrate
  the setUsername cascade onto userId, then drop `username_1`); API_CONTRACT.md updated
  (/health semantics, CORS-403/JSON-404/lifecycle notes, /parse requireActive + 403, pagination
  floors on all affected endpoints incl. striking getCreatedRecipes' stale "not floored" text);
  lane branches deleted local+remote. PR #303 stays parked `[DO NOT MERGE]` for the V5 cutover.
- **2026-07-11** — **Independent audit of Waves 13–15: FINDINGS (1 live, low-sev), everything
  substantive VERIFIED.** A read-only session verified all 11 PRs (#301–#312) at their merge
  commits and tracked survival to HEAD; all gates reconciled exactly (incl. arithmetically
  across Wave 16's landings). Three findings were historical and already corrected by Wave 16;
  the one live finding is fixed in this commit: **db.js's "DEAD INDEX" comment on
  `ratings.username_1` was false** — three queries still filter ratings by bare username
  (admin.js user-list tally :103, user-detail recentReviews :~250, reports.js legacy fallback
  :232-238); the comment (and ensureIndexes.test.js's twin) now name the three real consumers
  and the drop condition. Wave 16 had already parked the dropIndex lane on the same evidence.
- **2026-07-11** — **Adversarial runbook audit: GO-WITH-FIXES — all fixes applied to
  RELEASE_RUNBOOK.md this commit.** Verified against the scripts on disk before applying:
  (1) **2e is the cutover's riskiest moment** — the unique `{userId,recipeId}` build can E11000
  on historical duplicate ratings, the script exits 1 (gateable) but the db.js boot path SWALLOWS
  the same failure, so #308 is not a safety net → 2e is now a HARD exit-0 gate before §5's
  deploy, fed by a new §1 duplicate-ratings pre-check aggregation; (2) §2's "every script exits
  0 only when nothing is pending" was false — `reconcileRatingAggregates` and
  `backfillRatingUserIds` always exit 0 (gate them on checkMigrationState, never `$?`; both also
  hardcode `db('prepify')`); 2c gained an explicit checkMigrationState re-run gate; (3) §1 now
  notes checkMigrationState has NO V5 coverage; (4) 3a gained the prod-SA acquisition step (the
  SA JSON is a different credential from the firebase-CLI login); (5) §5 gained a functional
  post-deploy CORS curl check and the rolling-deploy drain caveat before 2d-(v)/(vi); (6) the
  rehearsal-coverage claim was tightened (2b ran 2026-07-09 separately; 2e never rehearsed
  end-to-end — dev had 0 updatable rows). Stale #308-still-open and username_1 notes refreshed.
- **2026-07-11** — **Security & abuse audit landed ([#316](https://github.com/jclind/prepify/pull/316)
  `2e030b8`) — [`docs/SECURITY_AUDIT_2026-07-11.md`](./SECURITY_AUDIT_2026-07-11.md).** Exhaustive
  static + live-exploit pass across 9 dimensions against the dev stack; every finding reproduced on a
  running `:4000` with minted user/second-user/admin Firebase tokens. **32 confirmed** (1 high, 12
  medium, 17 low, 2 info), **3 refuted**. Perimeter verified solid — no NoSQL injection, no
  mass-assignment privilege escalation (`CREATABLE_RECIPE_FIELDS` allowlist holds), IDOR on edit/delete
  enforced by `req.uid`, admin routes gated by `requireAdmin`. Confirmed themes are info-leak +
  business-logic abuse: **H1** paid third-party APIs have no aggregate/daily cost ceiling → Sybil quota
  drain; **M1** public review endpoints over-return reviewer + admin Firebase UIDs and recipe internal
  stamps; **M2** ratings/reviews never load the target recipe → self-rating, ghost targets, XP farming;
  plus author impersonation (`authorUsername`), `servingPrice` bounds bypass, ranking-counter inflation,
  username integrity, moderation-queue flooding, and two write routes missing `requireActive`. Doc-only
  landing — **no fixes yet**; remediation is queued as follow-up work (suggested order + per-finding
  evidence/repro in the doc), to be picked up verify-first in a fresh session.
- **2026-07-11** — **Security audit remediation batch 1 landed ([#317](https://github.com/jclind/prepify/pull/317)
  `0b5842d`) — H1, M1, M2, M3, M4, L1 all fixed.** Every finding was **reproduced live against the dev
  `:4000` stack first** (minted user/second-user/admin Firebase tokens), fixed, then re-run to prove closure
  with a passing legitimate control; remediation status table added to `docs/SECURITY_AUDIT_2026-07-11.md`.
  **H1** (paid-API cost ceiling): new `server/util/paidQuota.js` — per-account **+ global** daily counters
  (`paidQuota` collection, TTL-reaped via a new `db.js` index) mounted on `/ingredients/parse`,
  `/nutrition/details`, and recipe creates; `ingr` array length-capped at `MAX_INGREDIENTS`. The global
  ceiling is the Sybil defeater — live-proved a **fresh** account gets 429'd once the aggregate is spent
  despite being under its own per-account cap. Caps env-overridable (`PAID_QUOTA_<SURFACE>_USER_DAILY`/
  `_GLOBAL_DAILY`, documented in `CLAUDE.md`); a `console.error` fires on the global trip as an
  aggregate-spend alert hook. **M1**: inclusion projection on `getReviews`/`getSingleUserReviews` +
  `publicRecipeProjection` on the `$lookup` sub-pipeline — reviewer `userId`, `moderatedBy`/`moderatedAt`/
  `moderationHidden`, and recipe internal stamps no longer reach public callers (`ReviewType.userId` made
  optional in `src/types.ts` to match). **M2**: `addRating`/`newReview` now load the target recipe — 404 on
  missing/hidden, 403 on self-rating. **M3**: `authorUsername` removed from `CREATABLE_RECIPE_FIELDS`,
  derived server-side from `req.uid` at create (**behaviour change:** a create now requires a username →
  400, consistent with `addRating`/`newReview`). **M4**: `servingPrice` recomputed onto the body **before**
  `validateRecipeBounds` on create + edit, closing the gap #292's recompute left (it ran after the check).
  **L1**: `requireActive` added to `/nutrition/details` + `/acknowledgeAchievements`. Tests: server **928
  green** (44 suites, +19 incl. new `paidQuota.test.js`), frontend **757 green**, `tsc` clean; CI green incl.
  the E2e/Cypress run. All `SECAUDIT-` dev fixtures (incl. residue from the audit's own run) purged.
  **Deferred to follow-up waves: M5/M6/M7 + remaining LOW/INFO (L2–L6, I1–I2).**
- **2026-11-01** — **1.0.2 promoted to prod ([#334](https://github.com/jclind/prepify/pull/334), `15eb648`), then
  visitor-facing fixes merged to `development` ([#337](https://github.com/jclind/prepify/pull/337) `bd4379e`).**
  Found by the 2026-09-28 read-only review and a logged-out walkthrough of prod. Search no longer slugifies the
  query, so "gluten-free", "mac & cheese" and "café" reach the title regex intact (`slugify` dependency dropped).
  Canonicals and `og:url` moved from `www.prepifymeals.com`, which 301s, to the apex; the sitemap lists only
  public pages and `robots.txt` names it. The `/recipes` filter drawer gets Escape, a focus trap and a scroll
  lock through a new shared `src/hooks/useModalFocus.ts`, which the mobile nav menu now uses too. The public
  contact address is `apps@jesselind.com`. Landed the GLM test pass (13 files; notes in
  `docs/sweeps/GLM_TESTS_2026-09-28.md`) with its two display fixes ("1 minutes ago", "NaN years ago",
  "10.0k"). Verified: Vitest 837 passed / 2 skipped, `tsc` 0 on both configs, build OK, all CI green incl.
  Cypress. Not yet in prod. Still open from that review: the `useOwnRating` race where a star tapped before
  the user's review loads can be reset (unconfirmed in a browser), and recipe pages are not in the sitemap.
- **2026-11-01** — **Author-entered ingredient prices merged ([#338](https://github.com/jclind/prepify/pull/338)
  `add174c`), plus parser 2.3.0 ([#339](https://github.com/jclind/prepify/pull/339) `7cf23be`).** Entering the
  first meal-prep recipes on prod left rows like chia seeds, feta and cilantro unpriced: the proxy had per-gram
  prices, but the parser declines a volume measure with no density. Parser 2.3.0 (published to npm) adds cup
  weights for chia, granola, crumbled feta, edamame, mixed/frozen berries and the jack/blend cheeses, sourced
  from USDA FDC; leafy greens and fresh herbs stay unpriced on purpose. #338 turns a row's "needs price" chip
  into an "add price" button that opens a dollar field (`priceBasis: 'author'`), and asks before publishing
  with any row still unpriced (`UnpricedIngredientsModal`, owner's request). Server: every present row price
  must be a number ≥ 0 on create, edit and draft save, and an author price is capped at $500. Parser prices
  stay uncapped, since drafts run the same check and a pound of saffron is real. A review agent caught that
  the first cut capped parser rows too, plus a blur focus trap; both fixed before merge. Verified: Vitest 849,
  Jest 963, `tsc` clean, CI green incl. Cypress. Not yet in prod. Still open from the backlog item: overriding a
  price the parser did produce, and pricing a row whose lookup failed (it keeps its retry button).
- **2026-11-02** — **Same-origin API through a Netlify Edge Function merged ([#343](https://github.com/jclind/prepify/pull/343)
  `7d33efb`, [#344](https://github.com/jclind/prepify/pull/344) `b59e431`).** On the owner's MacBook network the site
  loaded with no recipes: that network's DNS refuses `*.railway.app`, every API call failed with
  `ERR_NAME_NOT_RESOLVED`, and it followed the new `api.prepifymeals.com` CNAME to the same block. Fix: the browser
  calls `prepifymeals.com/api/*` and `netlify/edge-functions/api-proxy.ts` forwards it to `API_PROXY_TARGET`
  (Netlify env, prod or dev Railway per context), sending the visitor IP (`context.ip`) and `EDGE_PROXY_SECRET`.
  Server (#343): `server/middleware/edgeProxy.js` sets `req.ip` from `X-Prepify-Client-Ip` only when the secret
  matches, so both per-IP limiters keep seeing visitors, and every `/api` response is `private, no-store` (they
  had an ETag and no Cache-Control, which a CDN could share across users). Ingredient parse times out at 15s.
  Client (#344): `VITE_API_URL=same-origin` resolves to `window.location.origin`. The plan was checked by an
  independent review agent first; its four blockers (no headers on `_redirects` rules, SPA-fallback order,
  relative-path resolution with an empty base URL, cross-user caching) shaped the final design. Netlify's build
  command lost `printenv`, which would have logged the secret. Verified: Jest 974, Vitest 852, `tsc`, build,
  CI green; the edge function under Node against an echo server; a CLI deploy against dev (`/api` on the same
  host, 200s, no-store, no added latency). Not yet in prod: needs `EDGE_PROXY_SECRET` on Railway, a promotion,
  then production `VITE_API_URL=same-origin` (rollback: set it back to `https://api.prepifymeals.com`).
- **2026-11-02** — **Same-origin API live in prod ([#345](https://github.com/jclind/prepify/pull/345) `72d1b4d`).**
  Production `VITE_API_URL=same-origin`; the live bundle and a signed-in save/unsave as the Prepify account went
  through `prepifymeals.com/api/*` with 200s. Verified the visitor IP: edge-forwarded requests and a direct
  request carrying the secret plus the tester's real IP shared one rate-limit count, and a wrong secret was
  ignored. Found along the way, not fixed: a request straight to Railway is keyed by a Railway proxy address
  rather than the caller (`trust proxy` 1), so before this change every visitor shared the global per-IP
  budget; browsers now take the edge path, so only scripts hitting Railway directly are still pooled. Railway
  also appears to run two instances with in-memory limiter stores, so each limit is about double its number.
- **2026-11-02** — **Author photo on recipe pages ([#347](https://github.com/jclind/prepify/pull/347) `32bbc89`) and an
  unreachable-server notice ([#348](https://github.com/jclind/prepify/pull/348) `cef96db`).** The recipe byline
  always drew `DefaultAvatar`, so a profile photo never showed there; `getRecipe` now attaches `authorPhotoURL`
  from the author's Firebase Auth record (fail-soft to null) and the byline uses `UserAvatar`. A request with no
  response now shows one toast ("Could not reach Prepify…", or an offline variant) instead of a silently empty
  page; cancelled requests and server answers stay quiet. Also: server-dashboard #34 added a `prepify-site`
  probe on `prepifymeals.com/api/recipes?limit=1` that requires JSON, so a missing edge function (SPA fallback
  HTML with a 200) alerts. A Codex review of #337-#346 found nothing. Not yet in prod: needs a promotion.
- **2026-11-03** — Merged [#349](https://github.com/jclind/prepify/pull/349): new site icon (white Montserrat
  SemiBold 600 italic "P" on flat `#FF5722`) across favicon, apple-touch, manifest and maskable icons; the auth
  pages' brand tile P goes to 600 italic (the font request swaps italic 300 for 600); the footer wordmark now
  matches the navbar (Bold 700 italic). Share card unchanged until real recipe photos land. Not yet in prod.
- **2026-11-04** — Merged [#350](https://github.com/jclind/prepify/pull/350): failed recipe sections (home
  Trending, the three meal cards, /recipes) show a dashed tray the size of the missing content instead of a
  line of "Couldn't load" text, so nothing jumps on recovery. `LoadError` says why (offline, can't reach
  Prepify, or the server failed, using the toast's `isUnreachableError`) with Try again, which refetches every
  failed query (or, after a failed Load more, that page). `loadErrorView` keeps the tray through a retry
  (status `error`, or `pending` with `errorUpdateCount > 0`) so keyboard focus stays on the button. Design
  picked from three variants (dashed tray won). Four Codex passes found 8 issues, all fixed with tests; the
  last found none. Follow-up: account pages keep their generic copy. Not yet in prod.
- **2026-11-04** — Merged [#351](https://github.com/jclind/prepify/pull/351), fixes from the adversarial Codex
  review of the #347-#350 promotion: author photos and review identities go through
  `server/util/authorIdentity.js` (`resolveAuthorIdentities`): one batched Firebase lookup plus the
  `userProfiles` privacy check, both under 1.5s, null on timeout. Private profiles show no real photo or display
  name on recipes and reviews, except to themselves and admins. The auth listener resets React Query's cache on
  a uid change. `isUnreachableError` requires a sent axios request (token-refresh failures go to Sentry as
  `kind: request-setup`), and cancelled requests are no longer reported. Follow-ups (pre-existing, in-place
  account switch only): `usePaginatedLoadMore` keeps the previous user's pages in state; a slow write from the
  previous account (MadeRecipeBtn, useSaveRecipe rollback) can land in the reset cache.
- **2026-11-05** — Merged [#355](https://github.com/jclind/prepify/pull/355), the README rewrite: live link,
  three screenshots of the live site in `docs/screenshots/`, an architecture section (Netlify Edge Function in
  front of Express on Railway), how `@jclind/ingredient-parser` prices recipes, the test suites, and local
  setup. Feature claims checked against the code. Dropped the old MIT line, since the repo has no LICENSE
  file. The GitHub repo homepage now points at https://prepifymeals.com. Docs only; not yet in prod.
- **2026-11-05** — Merged [#359](https://github.com/jclind/prepify/pull/359), the critical finding from the
  2026-11-05 abuse-and-cost and docs-vs-code reviews (#357 finding 1, #358 F1): `deleteRecipeImage` handed the
  bucket and path from the client-supplied `recipeImage` to the Admin SDK, so a free account could delete
  another user's photo or avatar by pointing a recipe at it and deleting the recipe. It now takes the owner uid
  and deletes only `recipeImages/{uid}/{file}`; both callers (`DELETE /deleteRecipe`, `POST /deleteAccount`)
  pass it. Anything else, including legacy flat paths, is left as an orphan. 8 new tests fail on the old code;
  Codex review found nothing. Still open: write-time validation of `recipeImage` (#357 finding 2). Not yet in prod.
- **2026-11-06** — Released **1.2.1** to prod ([#361](https://github.com/jclind/prepify/pull/361), `release` at
  `c2d72da`; #354, #355, #359, #360). `/version` reports 1.2.1 at `c2d72da` and Netlify published the same
  commit. Smoke test on prod: published a throwaway recipe with a photo as @Prepify (stored at
  `recipeImages/{uid}/{uuid}`), deleted it, and the photo's download URL stopped loading while another recipe's
  image still loaded, so the #359 guard allows the owner's own delete with real prod URLs.
- **2026-11-06** — Merged [#363](https://github.com/jclind/prepify/pull/363), PR 1a of the review fix plan
  (#362; CR-6, AC-4, code half of DV-2): `POST /updatePhoto` and `PUT /editRecipe` with a changed image now
  charge a shared daily `vision` paid-quota surface (20 per account, 1000 global, env-overridable), after
  validation and only when a scan will run. New `chargePaidQuota` in `server/util/paidQuota.js` charges from
  inside a handler; the middleware wraps it. 5 of 8 new route tests fail on the old code; full server suite
  999/999; Codex review found nothing. The audit docs' H1 status line is left for plan step 5a. Not yet in prod.
- **2026-11-06** — Merged the rest of Phase 1 of the review fix plan except 1e, each with tests shown failing
  on `development` first and a Codex review with no findings. None is in prod yet.
  - [#364](https://github.com/jclind/prepify/pull/364) (1b; AC-2, CR-34, rest of AC-1): `addRecipe`,
    `editRecipe` (changed image only) and `updatePhoto` 400 any image URL that isn't an https Firebase Storage
    download URL in this project's bucket under the caller's `recipeImages/{uid}/` or `profilePhotos/{uid}`.
    `moderateImage` fails closed on a non-string; `deleteRecipeImage` checks the bucket; the uid migration's
    `--delete-old` keeps a flat object shared by two recipes. All 18 prod recipes pass the new check.
  - [#365](https://github.com/jclind/prepify/pull/365) (1c; run 2 #2, CR-18 reports part): review takedown
    takes `{recipeId, userId}` from `report.reportedUid`, the takedown email goes by uid, and a rename
    relabels only reports whose `reportedUid` is the renaming account. Legacy review reports with no uid
    can't be actioned from the queue.
  - [#366](https://github.com/jclind/prepify/pull/366) (1d; AC-6, CR-9): autocomplete 400s a query over
    `TITLE_MAX_LENGTH` and the input stops sending one; trending `limit` clamps to 1..20.
  - [#367](https://github.com/jclind/prepify/pull/367) (1f; AC-P1 partial): `storage.rules` allows only new
    objects under `recipeImages/{uid}/` (`resource == null`; the emulator counts an overwrite as `create`).
    New `npm run test:rules` (emulator, not in CI). Jesse deployed the rules to `prepify-9b974` the same day,
    so this one is live ahead of the server release.
  - Left: 1e (quota after validation), which waits on nothing now.
- **2026-11-06** — Merged [#368](https://github.com/jclind/prepify/pull/368) (1e; AC-5 first half), the last
  Phase 1 PR. Recipe create, ingredient parse and nutrition now charge the daily paid quota inside the handler
  after validation, through `chargePaidQuota`, so a malformed body, a caller with no username, or missing
  Edamam keys no longer spend the shared global allowance. A valid call is still charged before the upstream
  call, so a failed upstream call still counts. `makePaidQuotaLimiter` is gone. 5 of 8 new tests fail on the
  old code; server suite 1048/1048; Codex review found nothing. Phase 1 is complete on `development`.
- **2026-11-07** — Released **1.2.2** to prod ([#370](https://github.com/jclind/prepify/pull/370), `release` at
  `3fbe16a`; #363 to #368 plus the #369 bump), which ships all of Phase 1 of the review fix plan. `/version`
  reports 1.2.2 at `3fbe16a` and Netlify published the same commit. Before merging, a local 1.2.2 server on dev
  infra passed the full suites and a signed-in smoke run with a throwaway account (foreign photo URL 400, no
  username 400, empty parse and nutrition 400, non-admin moderation 403, no quota counter left by any of them).
  On prod: site and recipes page 200, autocomplete returns titles and 400s a 51-character query, trending
  honors `limit=3`, and the changed write routes 401 without a token. The signed-in and admin checks in the
  PR are left for Jesse.
- **2026-11-08** — Merged [#372](https://github.com/jclind/prepify/pull/372) (2a; CR-1), the first Phase 2 PR
  of the review fix plan. The recipe page computes its scaled ingredient list with `useMemo` from the current
  recipe and servings instead of keeping a copy in state that only rebuilt when servings changed, so moving
  between two recipes with equal servings no longer shows the first recipe's ingredients. The new test fails
  on the old code; frontend suite 880 passed, 2 skipped; Codex review found nothing. Not yet in prod.
- **2026-11-10** — Merged [#373](https://github.com/jclind/prepify/pull/373) (2b; CR-2, CR-25). The save
  popover's create button waits for the recipe's memberships to load, the rule toggling already had, so a
  create during the load or after a failed load no longer files the recipe into only the new collection and
  drops the rest. The first-save "Saved" toast waits for the save; a failed save shows an error instead. 4 of 5
  new tests fail on the old code; frontend suite 885 passed, 2 skipped; Codex review found nothing. Not yet in
  prod. Left over, not in any plan PR: unsaving from the popover's "All saved" row also fails silently.
- **2026-11-12** — Merged [#374](https://github.com/jclind/prepify/pull/374) (2c; CR-3, fixes #371). "Load more"
  on the Account tabs and recipe reviews advances one page per click, retries a failed or null page instead of
  skipping it, and keeps loaded cards on screen while the next page loads, so the grid no longer jumps (#371).
  Offline, the button says it's waiting and the page loads on reconnect; a background or paused refresh of a
  loaded page no longer blocks it (Codex finding, fixed in the PR). Every new test failed on the code before
  it; frontend suite 896 passed, 2 skipped; Codex's second review found nothing. Not yet in prod. Queued after
  Phase 2, approved by Jesse: an inline loading shell in `index.html` so a slow first load isn't a white page.
- **2026-12-02** — Merged [#377](https://github.com/jclind/prepify/pull/377) (`229baac`): `@jclind/ingredient-parser`
  2.3.0 to 2.4.0 in both trees. For a new or edited ingredient line, `1,000 g water` is 1000 grams, `1-1/2 cups`
  is 1.5, `1 large can coconut milk` is one can, and a price from a volume moves where the density moved (almond
  milk now weighs as milk). Each proxy lookup gives up after 10 seconds, and the comment above
  `PARSE_TIMEOUT_MS` now says why the 15 second cap stays. Saved recipes keep what they stored. Known and left
  alone: `1 avocado (for topping)` loses "for topping" from `comment`, so the print view drops that note.
  Frontend suite 896 passed, 2 skipped; server suite 1048 passed; the installed 2.4.0 parsed the lines above as
  described. PRs into `development` get no deploy preview, so nobody checked it in a browser. Not yet in prod.
- **2026-12-02** — Released **1.2.3** to prod ([#379](https://github.com/jclind/prepify/pull/379), `release` at
  `9de2c9a`; #372, #373, #374 and #377 plus the #378 bump), which ships the three Phase 2 client fixes (2a, 2b,
  2c) and `@jclind/ingredient-parser` 2.4.0. `/version` reports 1.2.3 at `9de2c9a`, and Netlify and Railway both
  published that commit. Before merging, a local run of `development` at `6bd28ff` on dev infra passed a
  signed-in smoke run with a throwaway account: the six parser lines on Add Recipe, Load more on 14 saved
  recipes (double click, a forced failed page, offline and reconnect), the save toast and its failure path, a
  second collection that left the first one's membership alone, and three 4-serving recipes in a row. Jesse ran
  the same flows at desktop width, then the post-deploy list on prod, and all passed. Filed, not fixed: offline,
  Load more shows six skeleton cards that pulse until the browser reconnects; a failed save shows two toasts;
  the white "Saved" toast is hard to see over a recipe photo.
- **2026-12-04** — Released **1.2.4** to prod ([#381](https://github.com/jclind/prepify/pull/381), `release` at
  `ba74f05`; [#376](https://github.com/jclind/prepify/pull/376) plus its 1.2.4 bump). Dependency fixes only, root
  tree: `npm audit fix` limited to releases two weeks old, axios 1.16.0 to 1.21.1, firebase 12.13.0 to 12.19.0,
  react-router-dom 7.18.0 to 7.18.5, the vitest pair to 4.1.12. Audit went from 30 to 10 (production only, 12 to
  5, no critical). `/version` reports 1.2.4 at `ba74f05`, and Netlify and Railway both published that commit.
  Before merging, CI passed, and Codex drove the #381 deploy preview (the first preview prepify has had) through
  30 page checks at desktop and phone width, all passing. Jesse ran the signed-in steps on the preview. Found
  there: the dev Firebase project only authorizes localhost and its own Firebase domains, so Google sign-in on a
  deploy preview fails with `auth/unauthorized-domain` until that preview's host is added in the console, and the
  sign-in catch in `AuthContext.tsx` shows "Something went wrong" without logging the code. Still open: the
  `server/` audit fix ([#380](https://github.com/jclind/prepify/pull/380), 17 to 8 production vulns) waits to ship
  alone as 1.2.5, and `websocket-driver` and `cross-spawn` clear with a rerun after 2026-12-12.
- **2026-12-04** — Released **1.2.5** to prod ([#383](https://github.com/jclind/prepify/pull/383), `release` at
  `5e49915`; [#380](https://github.com/jclind/prepify/pull/380) plus the [#382](https://github.com/jclind/prepify/pull/382)
  bump). Server dependency fixes only: `npm audit fix` in `server/` limited to releases two weeks old, lockfile
  only, production vulnerabilities 17 to 8 (critical 3 to 1, and none of the cleared ones was reachable as
  configured). express 4.22.3, body-parser 1.20.9, proxy-addr 2.0.8, qs 6.16.2 and other transitives.
  `/version` reports 1.2.5 at `5e49915`, `/health` is ok, and Netlify and Railway both published that commit.
  Before merging: #380 rebased in a local merge onto `development` passed 1048 server tests; Railway's dev
  service ran the release build, and Codex drove the #383 preview against it, 30 of 30 page checks with API
  response shapes matching prod; Jesse ran the signed-in steps on the preview with email login. Left for the
  2026-12-12 rerun: `cross-spawn` and `websocket-driver` in both trees.
- **2026-12-10** — Merged [#375](https://github.com/jclind/prepify/pull/375) (2d; CR-14, CR-27). A public
  profile that fails to load says so and offers Try again, instead of claiming the cook doesn't exist; only a 404
  says "Profile not found". "Load more" retries a failed page instead of skipping its recipes, and a first load
  offline keeps its skeleton until the browser reconnects. All four new tests failed on the code before it; CI
  passed on `development` after the merge; Codex review found nothing. Not yet in prod.
- **2026-12-10** — Merged [#395](https://github.com/jclind/prepify/pull/395) (2e; CR-4). A section label no
  longer takes a step number, so steps after one count on from the last step. Publishing or saving an edit
  numbers the steps again, which fixes older drafts and recipes on their next save. Both new tests failed on the
  code before it, and adding, removing, and dragging steps were checked in Chrome; Codex review found nothing.
  The dev copy of the 18 live recipes had no wrong numbers. Not yet in prod.
- **2026-12-10** — Merged seven review fixes. Codex review found nothing in any of them, CI passed on each, and
  each has a new test that failed on the code before it. Not yet in prod.
  - [#396](https://github.com/jclind/prepify/pull/396) (2f; CR-7, CR-P3). A slow ingredient lookup can't
    overwrite a newer edit or bring back a removed row, and an edited ingredient has the same 200-character
    limit as a new one.
  - [#397](https://github.com/jclind/prepify/pull/397) (2g; CR-5). The recipe filters come from the URL, so
    Back, Forward, and refresh keep them, and a search no longer drops them.
  - [#398](https://github.com/jclind/prepify/pull/398) (2h; CR-8). A review without a rating shows no stars, and
    the review's own date.
  - [#399](https://github.com/jclind/prepify/pull/399) (2i; CR-26). A draft that fails to delete says so, and the
    number on the Drafts tab updates.
  - [#400](https://github.com/jclind/prepify/pull/400) (2j; CR-31). A suspended account no longer sees the same
    achievement toast on every visit.
  - [#401](https://github.com/jclind/prepify/pull/401) (2k; CR-29, CR-30). 1.05 cups reads "1", not "1 1/8", and
    the servings control goes up to 1000.
  - [#402](https://github.com/jclind/prepify/pull/402) (2o; DV-20 client). Past the daily ingredient lookup limit,
    the form says to retry tomorrow.
- **2026-12-10** — Merged the last three review fixes, which finishes Phase 2 of the fix plan (#362). Codex and
  Gemini reviewed all three, and each was tested in Chrome with Firebase emulators, the real API, and a local
  database. Not yet in prod.
  - [#403](https://github.com/jclind/prepify/pull/403) (2n; CR-P4). A draft that won't load shows an error with
    Try again instead of an empty form that could save over it. Moving between drafts with Back, Forward, or
    Resume can't save one over another.
  - [#404](https://github.com/jclind/prepify/pull/404) (2l; CR-15, CR-P7). Signing in returns to the page you
    came from, Back works through the sign-in pages, and a new user can't skip choosing a username.
  - [#405](https://github.com/jclind/prepify/pull/405) (2m; CR-24, CR-P8). A username can change its capitals, a
    profile save that fails partway says what it saved, and an account with no display name can save its profile.
- **2026-12-10** — Released 1.2.9 through [#407](https://github.com/jclind/prepify/pull/407) (`c56a937`): the rest
  of Phase 2 of the review fix plan, #375 and #395 to #405. The API reports 1.2.9 and the main pages load.
- **2026-12-10** — Released 1.2.10 through [#411](https://github.com/jclind/prepify/pull/411) (`d098bc9`): the fixes
  from the 1.2.9 smoke test, #408 and #409. The rest of the 1.2.9 smoke test passed, Google sign-in included.
  Filed, not fixed: on the account page, Edit profile is 34px tall beside two 38px icon buttons.
- **2026-12-10** — Released 1.2.11 through [#414](https://github.com/jclind/prepify/pull/414) (`1457900`): the loading
  screen, #412. Jesse's check of 1.2.10 passed.
- **2026-12-10** — Released 1.2.12 through [#418](https://github.com/jclind/prepify/pull/418) (`46c38f2`): the loading
  screen now shows in Safari, #415. Jesse's check of the 1.2.11 loading screen passed.
  Filed, not fixed: on a phone, the recipe page's top photo runs past the right margin of the cards below it.
- **2026-12-11** — Merged D1 of the review fix plan. Not yet in prod: both ship together, with a production
  backfill (`server/scripts/backfillPublicIdentity.js`).
  - [#417](https://github.com/jclind/prepify/pull/417). Public names and photos go through moderation.
  - [#419](https://github.com/jclind/prepify/pull/419). New accounts' names and photos do too.
- **2026-12-11** — Merged [#420](https://github.com/jclind/prepify/pull/420): slow first visits show an outline of the
  page instead of a spinner, the font comes from this site, and pages no longer shift as they load. It also fixes the
  phone photo overflow filed with 1.2.12. Not yet in prod.
- **2026-12-11** — Released 1.2.13 through [#422](https://github.com/jclind/prepify/pull/422) (`7ade70e`): D1 (#417,
  #419) and the loading outline (#420). `backfillPublicIdentity.js --apply` ran against production before the merge
  (5 names and 4 photos approved, out of 6 users with a username) and again after (nothing left to do). One Cypress
  test failed on `release` from a Firebase emulator outage, so Railway skipped the deploy; it passed on rerun, and
  the server was deployed with `railway redeploy --from-source`. The API reports 1.2.13.
- **2026-12-11** — Merged [#423](https://github.com/jclind/prepify/pull/423) (`fe86f15`): a public profile leads with
  the name, with the @handle under it, as the owner asked after the 1.2.13 smoke test. A user with no public name
  shows only the @handle, where before the header and tab title repeated the username. Two new tests fail on the old
  component; ui-check ran at 1440 and 390 on a long two-line name and a no-name user. Not yet in prod.
- **2026-12-11** — Merged D2 of the review fix plan, [#424](https://github.com/jclind/prepify/pull/424) (`72ecaa9`):
  `GET /getSingleUserReviews` runs `optionalAuth`, and a private profile's list comes back empty (the same answer as
  an unknown handle) to everyone but its owner and admins. Names on individual reviews stay. Three of six new tests
  fail on the old route. Not yet in prod.
- **2026-12-11** — Merged D3 of the review fix plan, [#425](https://github.com/jclind/prepify/pull/425) (`c9909db`):
  when the daily quota counter errors, Vision and recipe create fail closed (`503 QUOTA_CHECK_UNAVAILABLE`, no paid
  call), and ingredient parse and nutrition fail open as before. Tests break the counter for real (a string `count`
  makes `$inc` throw); four fail on the old limiter. Not yet in prod.
- **2026-12-11** — Merged D5 of the review fix plan, [#426](https://github.com/jclind/prepify/pull/426) (`c6477bc`):
  saved and made lists stop at 2,000 each (`409 LIST_FULL`), checked inside the atomic push on save, the
  collections auto-save, and made. Unsave is never capped. The made route now retries a duplicate-key upsert, and the
  collections route no longer answers `saved: true` for a push that didn't land. Codex's one finding (the client
  shows a generic "try again" at the cap) was skipped: about 18 recipes exist. Teardown 4f stays in Phase 4. Not yet
  in prod.
- **2026-12-11** — Merged D7 of the review fix plan, [#427](https://github.com/jclind/prepify/pull/427) (`cf73c14`):
  `GET /getRecipe` shows the author's current handle, looked up from `usernames` by `userId` in parallel with the
  photo (`withAuthorIdentity`), on the public, owner and admin paths. A missing record, error or timeout keeps the
  saved handle. Three of five new tests fail on the old route. Not yet in prod.
- **2026-12-11** — Merged D8 of the review fix plan, [#428](https://github.com/jclind/prepify/pull/428) (`d29d355`):
  the recipe page saves a serving size only when the reader changes it, with the recipe's base servings
  (`src/util/servingsMemory.ts`); a changed base or stepping back to the base forgets it, and old entries with no
  base are ignored. Checked in headless Chrome against the dev API. Not yet in prod.
- **2026-12-11** — Merged D9 of the review fix plan, [#429](https://github.com/jclind/prepify/pull/429) (`95f4848`),
  which closes CR-28: a 0-minute prep time loads back as 0 when editing a recipe or resuming a draft
  (`prepMinToHrMin`, and `TimeInput` shows a zero time as `0`), so saving again no longer fails "Prep time is
  required". Cook time is unchanged. The first CI run failed on an unhandled rejection from the new test's unmocked
  `editRecipe`; fixed in the PR. Phase 3 of the plan (D1 to D9) is now merged. Not yet in prod.
- **2026-12-11** — Merged [#430](https://github.com/jclind/prepify/pull/430) (`3adec55`), two fixes from an
  adversarial Codex review of the whole 1.2.14 release (7ade70e..eb48364). `PUT /editRecipe` now answers through
  `withAuthorIdentity`, so after a rename the edit response no longer puts the old handle (and no photo) into the
  client cache. The save, made, and collections routes refuse a `recipeId` over 64 characters with 400, so 2,000
  huge ids can't bloat a user document past what D5 meant to bound. Codex round 2 was clean, and a live check on
  dev passed 60/60. Not yet in prod.
- **2026-12-12** — Released 1.2.14 through [#432](https://github.com/jclind/prepify/pull/432) (`51fcf03`): #423
  (profile header), D2 to D9 (#424 to #429), the two adversarial-review fixes (#430), and the bump (#431). CI on
  `release` passed and Railway deployed on its own. The API reports 1.2.14 at `51fcf03`, and the site bundle is
  1.2.14. One Cypress flake on the `development` push run (the add-recipe double-click test timed out in setup)
  passed on rerun. Phase 3 of the review fix plan is in prod.
- **2026-12-12** — Merged [#433](https://github.com/jclind/prepify/pull/433), from Jesse's 1.2.14 smoke test: a
  Google sign-up's name and photo went public at signup (#419's background approval) though the create-username
  page showed an empty, optional name box and no photo, and Settings refused a blank display name. Now the page
  fills the box with the Google name and shows the photo with Remove/Undo, and only what the user leaves in place
  is published (`setUsername?keepPhoto=1`, `/updateDisplayName`); a blank name removes it. Codex round 1 found a
  failed-save Undo that couldn't restore a removed photo (fixed in the PR), round 2 clean. Live check on dev 19/19,
  and the same script reproduced both bugs on development's code. Existing users unchanged. Not yet in prod.
- **2026-12-12** — Released 1.2.15 through [#435](https://github.com/jclind/prepify/pull/435) (`989eda8`): #433 (a
  Google sign-up's name and photo go public only when the user keeps them; blank display names allowed) and the
  bump (#434). CI on `release` passed and Railway deployed on its own. The API and the site bundle report 1.2.15.
- **2026-12-12** — Merged [#436](https://github.com/jclind/prepify/pull/436), from Jesse's 1.2.15 smoke test: an
  account with both Google and a password linked was asked for the password to delete itself (and to change its
  email or password) even when signed in through Google, so a user who never knew that password couldn't delete
  the account. The reauth method now follows the ID token's `sign_in_provider` (`src/util/reauthMethod.ts`): a
  Google session confirms through the Google popup, a password session still enters the password. Codex round 1
  found the email change opening the popup after a network wait (popup could be blocked), round 2 found a rejected
  Google sign-in landing on the hidden password field; both fixed in the PR. Live check on dev: password path 9/9,
  Google path 12/12 with the sign-in provider stubbed (a real Google sign-in can't run headless).
- **2026-12-12** — Released 1.2.16 through [#438](https://github.com/jclind/prepify/pull/438) (`3bc2511`): #436 and
  the bump (#437). CI on `release` passed and Railway deployed on its own. The API and the site bundle report 1.2.16.
- **2026-12-12** — Phase 4 of the review fix plan, first group, merged into `development` (each with a test shown
  failing on `development` first, green CI, and a Codex review with no findings):
  [#439](https://github.com/jclind/prepify/pull/439) 4a (CR-11, an automod hold no longer overwrites an admin
  takedown that lands during the moderation calls), [#440](https://github.com/jclind/prepify/pull/440) 4b (CR-21,
  a non-object ingredient row is a 400, not a 500 or a stored bad row),
  [#441](https://github.com/jclind/prepify/pull/441) 4c (AC-P3, ingredient parse rejects strings over 200 characters
  before the quota, proxy, telemetry, and logs), [#442](https://github.com/jclind/prepify/pull/442) 4m (AC-19 and
  CR-33, reports need an existing recipe; a repeated admin `query` param is a 400), and
  [#443](https://github.com/jclind/prepify/pull/443) 4n (CR-37, review sorts end in `_id`; the two `getReviews`
  indexes now end in `_id: -1`, and the old two-key ones stay on existing databases as unused prefixes). Full server
  suite on the merged `development`: 1,149 of 1,149. Noticed, not fixed: the reports, bug-reports, and audit-log
  admin lists also page on `createdAt` alone; a review report isn't checked against a real review.
- **2026-12-12** — Phase 4, second and third groups, merged into `development` (tests failing on `development`
  first, green CI, Codex at xhigh): [#445](https://github.com/jclind/prepify/pull/445) 4i (CR-20, collection
  filing that races a save or unsave finishes the filing or returns `409 SAVE_CONFLICT`, never a fake 200),
  [#446](https://github.com/jclind/prepify/pull/446) 4e (AC-9, CR-19, CR-22: review and rating deletes clear one
  field and delete the doc only if it is empty and not taken down at write time; a taken-down doc survives so a
  repost stays hidden; blank review text is a 400; Codex round 1 caught that restoring an emptied takedown showed
  a blank review, fixed by deleting it on restore), [#447](https://github.com/jclind/prepify/pull/447) 4k (AC-14,
  one bug-report alert email per 15 minutes across processes through an `alertThrottle` doc,
  `BUG_REPORT_ALERT_THROTTLE_MS`, fail closed; Codex caught that 0 didn't fully turn it off),
  [#448](https://github.com/jclind/prepify/pull/448) 4l (AC-17, invisible format characters stripped before the
  blocklist, and handles and display names rejoin split fragments against exact stems; Codex caught that
  stripping could join two words and lose a prose match, so text is now scanned both ways), and
  [#449](https://github.com/jclind/prepify/pull/449) 4o (CR-16, CR-32: bulk selections clear on page change; the
  report queue pages past 50; the queue sort ends in `_id` and both queue indexes now do too). #444 4h (CR-10,
  rating aggregate revision check) is open: Codex found a lost write when the newer recompute dies, and the retry
  fix is past the review size budget, so it waits on Jesse. Noticed, not fixed: the adult-content canary's
  `adultAlertThrottleMs()` reads `MODERATION_ALERT_THROTTLE_MS=` (empty, as `.env.example` leaves it) as 0, which
  turns that throttle off; some real surnames are refused by the identity substring match (parked for Jesse).
- **2026-12-14** — Phase 4 finished. Merged into `development` since the last entry (tests failing on
  `development` first, green CI, Codex at xhigh): [#444](https://github.com/jclind/prepify/pull/444) 4h (CR-10, a
  rating recompute claims a `ratingRevision` and retries from a fresh read, up to 5 times, when a newer one wins),
  [#450](https://github.com/jclind/prepify/pull/450) 4d (CR-P5, recipe shape validated server-side, unknown nested
  keys dropped, image hosts limited; CR-P5 4q was already fixed by D7),
  [#451](https://github.com/jclind/prepify/pull/451) 4f (recipe and account deletes share `teardownRecipeDocs`),
  [#452](https://github.com/jclind/prepify/pull/452) (the canary throttle reads an empty env value as unset),
  [#453](https://github.com/jclind/prepify/pull/453) (a test fixture fix after #450 and #451 met),
  [#454](https://github.com/jclind/prepify/pull/454) and [#459](https://github.com/jclind/prepify/pull/459)
  (untrack and ignore a `server/node_modules` symlink that #444 committed by mistake),
  [#455](https://github.com/jclind/prepify/pull/455) 4g (account delete takes the user's saves and mades off
  other recipes' counters; `server/scripts/reconcileSaveMadeCounts.js` recomputes them; Codex found a save in
  flight can leave one count high, documented as a quiet-hours run plus a second pass),
  [#456](https://github.com/jclind/prepify/pull/456) 4j (export adds collections and made recipes and drops
  moderator stamps; account delete clears the user's uid and email on bug reports),
  [#457](https://github.com/jclind/prepify/pull/457) and [#458](https://github.com/jclind/prepify/pull/458) 4p
  (account delete needs a sign-in from the last 5 minutes, `401 REAUTH_REQUIRED` otherwise; the client refreshes
  its token after reauth; admin tokens are checked for revocation and a ban revokes refresh tokens). 4p checked
  live on dev: a stale session is refused and keeps the account, a wrong password is refused, a password reauth
  deletes. The Google path is covered by unit tests only. Suites on `development` at 51ddfb19: server 1,286 of
  1,286, frontend 1,058 passed and 2 skipped. Still parked for Jesse: surnames refused by the identity substring
  match.
- **2026-12-15** — 1.2.17 released: Phase 4 (#439 to #459) and [#460](https://github.com/jclind/prepify/pull/460)
  promoted in [#462](https://github.com/jclind/prepify/pull/462), version bump
  [#461](https://github.com/jclind/prepify/pull/461). `/version` shows `52bc18b` on 2026-12-15. Before the
  promotion, a pre-release review covered the four riskiest areas (recipe validator, ratings, account delete,
  boot indexes): Codex (gpt-6.1-sol) and Gemini 4 Neon read the code, and an Opus agent tested live on dev. All
  three found that the form let a section label go past the validator's 1000-character cap, which failed every
  draft save and the publish; #460 caps the add-label box and the inline label edit. The live test showed
  release lost rating writes under 14 parallel raters and development didn't. Checked against the 2026-12-14
  production backup in memory: every recipe and draft passes the validator, the blocklist has no hits on
  existing content, the save and made counters were already right, and the server boots with the new indexes.
  Noticed, not fixed (Jesse, 2026-12-15, rare and admin-only or no worse than release): a transient Firebase
  error during the admin token revocation check gives the admin a 401, or an anonymous view on public routes,
  with no log; `recomputeRecipeRating` returns normally after 5 lost attempts, so the average stays stale only
  if the last claimant also dies; `deleteAccount` reads the user's rated recipes before its transaction, so a
  rating posted in that gap isn't recomputed (also in release).
- **2026-12-16** — 1.2.22, an overnight round of backlog fixes, merged into `development` (each with a test that
  fails on the old code, checked in a browser on dev, green CI, Codex at high):
  [#480](https://github.com/jclind/prepify/pull/480) publishing asks about text left in an add box, [#481](https://github.com/jclind/prepify/pull/481) the Made It button keeps one size
  and its empty row is gone signed out, [#482](https://github.com/jclind/prepify/pull/482) full size icons on the phone Save button,
  [#483](https://github.com/jclind/prepify/pull/483) achievement toasts where they're earned, [#484](https://github.com/jclind/prepify/pull/484) and [#485](https://github.com/jclind/prepify/pull/485) one rule for whether a
  row has a price, [#487](https://github.com/jclind/prepify/pull/487) a year of browser caching for `/assets/*` and a real 404 for a missing one, and
  [#488](https://github.com/jclind/prepify/pull/488) `server/scripts/checkRatingsLive.js`, three dev accounts proving ratings and trending update.
  Jesse's smoke test added [#492](https://github.com/jclind/prepify/pull/492) (no "still loading" flash on each new ingredient, and no iPhone zoom on
  text boxes under 16px) and [#493](https://github.com/jclind/prepify/pull/493) (the dialog for leftover text redesigned, with "Add and publish").
  [#489](https://github.com/jclind/prepify/pull/489) took the `semver` security fix. Released in [#491](https://github.com/jclind/prepify/pull/491); `/version` showed `43d4408`.
  Merged after the release, for the next one: [#486](https://github.com/jclind/prepify/pull/486) deletes a recipe's old photo when it's replaced.
- **2026-12-17** — 1.2.23 on `development`: [#486](https://github.com/jclind/prepify/pull/486) deletes a recipe's old photo when it's replaced,
  [#498](https://github.com/jclind/prepify/pull/498) a published recipe opens without waiting for its draft to be deleted, [#499](https://github.com/jclind/prepify/pull/499) a "Draft saved." toast when
  you leave Create Recipe, and [#500](https://github.com/jclind/prepify/pull/500) new toasts: a colored block on the left, one width, a close X, top right on
  desktop and bottom on phones (Jesse's picks). Also tests and docs: [#494](https://github.com/jclind/prepify/pull/494), [#495](https://github.com/jclind/prepify/pull/495), [#496](https://github.com/jclind/prepify/pull/496), [#497](https://github.com/jclind/prepify/pull/497).
- **2026-12-21**: [#504](https://github.com/jclind/prepify/pull/504) merged into `development` (DV-26, the report half of M7). `POST /reports`
  caps each account at 20 reports in 24 hours (`429 REPORT_DAILY_LIMIT`, counted from the `reports` collection so a
  restart doesn't reset it) and stops at 10 open user reports per target (`409 ALREADY_UNDER_REVIEW`, nothing stored).
  ReportControl gives each its own toast. The new tests failed on `development` first. On dev, `development` took both
  over-limit reports and the branch refused them. Codex at high found nothing. Not released yet. It also filed DV-20's
  nutrition half, DV-27 and DV-P3 in `BACKLOG.md` ("Fix plan leftovers").
- **2026-12-21**: DV-20's nutrition half, as two PRs per CONVENTIONS. [#506](https://github.com/jclind/prepify/pull/506) (server): the
  nutrition proxy answers Edamam's "can't compute" statuses (404, 422, 555) with 200 `null` and any other Edamam error
  with `502 UPSTREAM_FAILED`, reported to Sentry, and the schema accepts `nutritionData.outdated: true`.
  [#505](https://github.com/jclind/prepify/pull/505) (client): a recipe that saves without fresh nutrition facts gets a notice after the usual toast
  (today's lookup limit, or a failed lookup), and an edit looks nutrition up again when the facts are missing or
  outdated. A failed ingredient edit keeps the old facts marked outdated, and an edit that leaves nothing measured
  saves no facts. The client files `UPSTREAM_FAILED` as Sentry `kind: 'upstream'`, outside the outage monitor.
  Reviewed by Codex (2 rounds) and Neon (2 adversarial rounds, 13 findings, 10 fixed). Checked live on dev twice
  with placeholder Edamam keys and a seeded quota. Not released yet. Kept as is (Jesse): an ingredient edit
  Edamam can't compute keeps the old facts, filed in `BACKLOG.md`.
- **2026-12-22**: [#507](https://github.com/jclind/prepify/pull/507) merged into `development` (DV-27). `addRecipe` no longer calls
  `GET /api/getUsername` or sends `authorUsername`, which the server stamps itself, so a publish makes one request
  fewer. An account with no username now sees the server's "You must set a username before publishing a recipe"
  (half of DV-P3). Neon found that this made an offline create hang for up to 10 minutes on Firebase's upload
  retries, so a save now stops at once with an offline message when the browser is offline, and upload retries stop
  after 30 seconds. Codex at high found nothing; Neon's 4 items: 3 fixed, and the resized image copies a rejected
  save leaves in Storage (older than this change) filed in `BACKLOG.md`. Checked live on dev. Not released yet.
- **2026-12-24**: DV-P3, as two PRs per CONVENTIONS. [#508](https://github.com/jclind/prepify/pull/508) (server) tags the
  no-username create `400` with `code: 'USERNAME_REQUIRED'`. [#509](https://github.com/jclind/prepify/pull/509) (client): on that
  code the form saves the draft and sends the user to `/create-username`, then back to the draft (the photo has to be
  added again). If the draft can't be saved, the user stays on the form with an error toast. A failed onboarding
  check no longer stops the username checks for the session; later pages try once each. Codex found a stale draft id
  in the return path, Neon found 5 more (draft lost on a failed save, tripled requests in an outage, history push,
  test gaps, docs), all fixed. The live run on dev caught one more, the URL sync pulling the user back to the form,
  also fixed. Not released yet.
- **2026-12-25**: The resized image copies, as two PRs per CONVENTIONS. [#510](https://github.com/jclind/prepify/pull/510)
  (server): a recipe delete, a replaced photo and an account delete now remove the `_400x400`, `_800x800` and
  `_1600x1600` copies with the original, and an account delete sweeps the user's whole `recipeImages/{uid}/` folder.
  A recipe delete no longer deletes a photo (or a copy of it) that another of the author's recipes still uses, and a
  Storage error can't turn a finished delete into a 500. [#511](https://github.com/jclind/prepify/pull/511) (client): the cleanup
  after a refused save deletes the copies too, and a cleanup throw can't hide the server's error. The image function
  isn't deployed yet, so nothing had leaked; this readies cleanup for the I1 rollout. Codex at high found nothing;
  Neon found 7, 6 fixed (the concurrent-save race left, API-only and own recipes only). Checked live on dev with
  copies written under the function's names: every delete left 0 of 4 files. Filed: the function can write copies
  after the cleanup ran. Not released yet.
- **2026-12-25** — 1.2.24 on `development`: [#504](https://github.com/jclind/prepify/pull/504) caps reports per account and per target,
  [#505](https://github.com/jclind/prepify/pull/505) and [#506](https://github.com/jclind/prepify/pull/506) tell the author when a recipe saves without fresh nutrition facts,
  [#507](https://github.com/jclind/prepify/pull/507) a publish skips the username lookup and stops at once offline, [#508](https://github.com/jclind/prepify/pull/508) and
  [#509](https://github.com/jclind/prepify/pull/509) send an author with no username to pick one and back to the draft, and [#510](https://github.com/jclind/prepify/pull/510) and
  [#511](https://github.com/jclind/prepify/pull/511) delete a photo's resized copies with it.
  Released in [#513](https://github.com/jclind/prepify/pull/513); `/version` showed `942d050`.
- **2026-12-26** — 1.2.25 on `development`: [#514](https://github.com/jclind/prepify/pull/514), from Jesse's 1.2.24 smoke test. A row whose lookup failed or found
  nothing (`1 tablespoon chamomile`) gets the "add price" button beside its retry, and an offline publish shows one alert
  instead of two. Codex found 1 issue and Neon 7, one in common, all fixed. Checked live on dev before and after.
  Released in [#516](https://github.com/jclind/prepify/pull/516); `/version` showed `cd9c5fa`.
- **2026-12-27** — 1.2.26 on `development`: [#517](https://github.com/jclind/prepify/pull/517) (server) and [#518](https://github.com/jclind/prepify/pull/518) (form). An author can change the price of any
  ingredient. The estimate is saved beside the typed price, so clearing the field restores it. The price scales when only
  the amount changes. Codex found 5 issues, 4 fixed and 1 skipped. Checked live on dev.
  Released in [#520](https://github.com/jclind/prepify/pull/520); `/version` showed `130d5eb`.
- **2026-12-27** — 1.2.27 on `development`: [#521](https://github.com/jclind/prepify/pull/521), [#522](https://github.com/jclind/prepify/pull/522) and [#523](https://github.com/jclind/prepify/pull/523). A failed save no longer locks the form for 2 minutes or
  deletes the photo of a recipe that was saved, a failed nutrition or ingredient lookup isn't filed as an API outage, and
  four price field fixes. Neon reviewed 1.2.26 and, twice, 1.2.27; it found the photo bug and the price ones. Codex found
  nothing. Checked live on dev, old code against new.
  Released in [#525](https://github.com/jclind/prepify/pull/525); `/version` showed `cecd600`.
- **2026-12-27** — 1.2.28 on `development`: [#526](https://github.com/jclind/prepify/pull/526) and [#527](https://github.com/jclind/prepify/pull/527), which get the resized photos ready to turn on (the I1
  rollout in `IMAGE_PIPELINE.md`). The image function deletes copies of a photo that was removed while it ran, runs in
  `us-east1` so dev's bucket can use it, and replaces the never-installed extension's config. Recipe cards stop at the
  800 px copy, and the home page uses the copies. On dev, the first screen of the recipe list on an iPhone went from
  920 KB of photos to 298 KB. Codex found nothing on either. Checked live on dev with the function deployed there.
  Released in [#530](https://github.com/jclind/prepify/pull/530); `/version` showed `590debe`. Before the merge, prod got the storage rules, the function and copies of
  139 photos, and `VITE_IMAGE_VARIANTS_ENABLED` was turned on for Netlify production only. Live on an Android-sized screen,
  the first home screen went from 2,846 KB of photos to 523 KB.
- **2026-12-28** — 1.2.29 on `development`: [#531](https://github.com/jclind/prepify/pull/531) (server) and [#532](https://github.com/jclind/prepify/pull/532) (client), the site speed work. Pages no
  longer wait for Firebase, phones get a 23 kB Home photo instead of 304 kB, the HTML asks for the page's recipes itself, and
  recipes open from the card that was clicked. On a slow phone in Lighthouse, Home's main photo went from 10.3 s to 2.3 s,
  the recipe list from 8.6 s to 3.2 s, and a recipe from 7.9 s to 3.7 s. How it works is in `PERFORMANCE.md`. Codex found
  nothing new in round 1. Neon found 7 issues that were fixed, the worst being that every Google popup after the first in a
  tab failed. Codex's round 2 found that a tap on the Google button before its code loads could be blocked, also fixed.
  Checked live on dev, old build against new. [#533](https://github.com/jclind/prepify/pull/533) (small thumbnails on the account, profile, saved and report pages) and
  [#528](https://github.com/jclind/prepify/pull/528) (the Help link for signed-out phone visitors, by xjlldw) went out with it.
  Released in [#534](https://github.com/jclind/prepify/pull/534); `/version` showed `9717c37`. In the same Lighthouse test on the live site, Home's main photo went from
  10.6 s to 2.3 s and the recipe list from 9.9 s to 3.4 s. The production API also moved from US West to US East that day,
  next to its database: search suggestions went from 372 ms to 41 ms.
- **2026-12-31** — 1.2.30 on `development`: [#535](https://github.com/jclind/prepify/pull/535) and [#536](https://github.com/jclind/prepify/pull/536), publishing again after a lost answer updates the saved
  recipe instead of making a second one, plus ten more. [#538](https://github.com/jclind/prepify/pull/538) one message when a save can't reach the server, [#539](https://github.com/jclind/prepify/pull/539) and
  [#540](https://github.com/jclind/prepify/pull/540) clear the npm advisories, [#541](https://github.com/jclind/prepify/pull/541) sends search engines the right calories and dates, [#542](https://github.com/jclind/prepify/pull/542) gives shared links
  the recipe's own title, price and photo and lists every recipe in the sitemap, [#543](https://github.com/jclind/prepify/pull/543) counts visits on the live site only,
  [#544](https://github.com/jclind/prepify/pull/544) five accessibility fixes, [#545](https://github.com/jclind/prepify/pull/545) a Share button on recipe pages, [#547](https://github.com/jclind/prepify/pull/547) and [#546](https://github.com/jclind/prepify/pull/546) ingredient lines read the
  way the author typed them. Codex and Neon reviewed all ten. All of it was tested together as [#563](https://github.com/jclind/prepify/pull/563), a preview that was
  closed unmerged: the whole user journey in Chromium and WebKit at phone and laptop sizes, and the link previews on
  Netlify's own servers. Released in [#565](https://github.com/jclind/prepify/pull/565); `/version`
  showed `463ac99`.
- **2026-12-31** — 1.2.31 on `development`: fifteen changes from a review of every page. Browsing: [#550](https://github.com/jclind/prepify/pull/550) meal links that open
  that meal and a recipe count, [#560](https://github.com/jclind/prepify/pull/560) and [#561](https://github.com/jclind/prepify/pull/561) price and time buttons, [#551](https://github.com/jclind/prepify/pull/551) readable diet labels in search,
  [#555](https://github.com/jclind/prepify/pull/555) one format for time, price and ratings, [#556](https://github.com/jclind/prepify/pull/556) sharper portrait photos. Home: [#554](https://github.com/jclind/prepify/pull/554) a white headline,
  [#562](https://github.com/jclind/prepify/pull/562) a "Browse under $3" button. Recipe page: [#557](https://github.com/jclind/prepify/pull/557) steps in one column and daily values. Create Recipe:
  [#549](https://github.com/jclind/prepify/pull/549) the bottom bar sticks, [#559](https://github.com/jclind/prepify/pull/559) clearer labels. Admin: [#548](https://github.com/jclind/prepify/pull/548) the New recipes chart, [#552](https://github.com/jclind/prepify/pull/552) a menu that
  fits a phone. Also [#553](https://github.com/jclind/prepify/pull/553) small fixes and [#558](https://github.com/jclind/prepify/pull/558) the Privacy page. Codex reviewed all fifteen. They were tested
  together on top of 1.2.30. Released in
  [#567](https://github.com/jclind/prepify/pull/567); `/version` showed `91334ff`.
- **2026-12-31** — 1.2.32 on `development`: [#568](https://github.com/jclind/prepify/pull/568) tapping the Home search on a phone brings it to the top of the
  screen, so the suggestions show above the keyboard, and [#571](https://github.com/jclind/prepify/pull/571) keeps it below the clock on iPhones.
  Released in [#570](https://github.com/jclind/prepify/pull/570); `/version` showed `bafe5b2`.
- **2026-12-31** — 1.2.33 on `development`: [#572](https://github.com/jclind/prepify/pull/572) text typed in Settings is no longer overwritten when the saved
  profile loads, [#573](https://github.com/jclind/prepify/pull/573) removes Google Analytics, and [#574](https://github.com/jclind/prepify/pull/574) adds a nutrition calculator built on USDA's
  food data, which no route uses yet (`NUTRITION.md`). [#577](https://github.com/jclind/prepify/pull/577) fixes what a second review of Settings found.
  Codex reviewed all four. Released in [#576](https://github.com/jclind/prepify/pull/576); `/version` showed `1efaca5`.
- **2027-01-01** — 1.2.34 on `development`: [#578](https://github.com/jclind/prepify/pull/578) nutrition facts come from USDA food data instead of Edamam, and the
  nutrition card says how many ingredients it counted. Saved recipes keep their old numbers until
  `server/scripts/recomputeNutrition.js --apply` runs. [#581](https://github.com/jclind/prepify/pull/581) fixes drained beans, canned lentils, and salt and pepper
  lines, and adds gochujang. [#582](https://github.com/jclind/prepify/pull/582) stops a draft or an ingredient edit from losing work, and [#583](https://github.com/jclind/prepify/pull/583)
  fixes typing and keyboard bugs on the create recipe page. Codex reviewed both nutrition PRs. Released in
  [#580](https://github.com/jclind/prepify/pull/580); `/version` showed `4a94b82`.
- **2027-01-01** — 1.2.35 on `development`: [#584](https://github.com/jclind/prepify/pull/584) moves to ingredient parser 2.5.1, which prices common
  vegetables and gochujang by the cup or spoon. Released in [#585](https://github.com/jclind/prepify/pull/585); `/version` showed `71fd802`.
- **2027-01-01** — 1.2.36 on `development`: [#586](https://github.com/jclind/prepify/pull/586) rebuilds the create recipe page, which also edits recipes. The sections are
  separate cards with the cost, nutrition, photo and Publish beside them, a pasted list becomes one line per row, and photos can
  be moved and zoomed in their 4:3 frame. `react-select` and `@hello-pangea/dnd` are gone. The recipe and draft fields didn't
  change. Codex reviewed it twice. [#588](https://github.com/jclind/prepify/pull/588) redraws every recipe and profile photo before upload, so
  the GPS position a phone adds doesn't go with it. [#589](https://github.com/jclind/prepify/pull/589) keeps the form still when Publish
  is refused. Released 2027-01-02 in [#587](https://github.com/jclind/prepify/pull/587); `/version` showed `618eb43`.
- **2027-01-02** — 1.2.37 on `development`: a drafts button in the create page's heading replaces the "You have 2 saved drafts"
  banner, which pushed the form down when it loaded and back up at the first autosave. It opens any recent draft, and saves
  what's on screen first ([#590](https://github.com/jclind/prepify/pull/590)). A draft is deleted once everything in it is cleared
  ([#592](https://github.com/jclind/prepify/pull/592)). "Create Recipe" in the nav starts a new recipe while a draft is open; before, the
  next recipe typed replaced the draft. Not released yet.
