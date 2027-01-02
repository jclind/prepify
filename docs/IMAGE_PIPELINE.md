# Recipe image pipeline — responsive variants (I1) + uid re-key (I2)

> **[Reconciled 2026-08-27]:** Rollout status has moved since this was written. The I2 rules
> deploy is done on both environments (prod 2026-08-21), so the "do NOT deploy to prod" state
> check in the I2 runbook below no longer describes reality. What remains owner-run is the I1
> rollout (function + backfill + flag, still unchecked in the release runbook) and the optional
> object migration. Checked: commit `b5dabc5`; `git log origin/release -1` = `efff731`.

How Prepify serves right-sized recipe images, and the **owner-run** steps to turn it
on and to roll out the uid-scoped Storage keying. Companion to the code:
`src/util/recipeImageVariants.ts` (URL derivation), `functions/` (the resize
function), the `srcset` wiring in `RecipeCard.tsx` + `SingleRecipe.tsx`,
and — for I2 — `src/api/recipes.ts` (`uploadRecipeImage`) + `storage.rules`.

Two owner-run rollouts live here: **I1** (deploy the resize function + backfill +
flip the `srcset` flag — "Runbook — enabling it") and **I2** (deploy the uid-scoped
rules + migrate existing objects — "Runbook — I2 uid re-key rollout"). They're
independent but touch the same objects, so the I2 migration section notes where they
interlock (re-run the I1 backfill after moving originals).

> **[Live since 2026-12-27]:** The function, the storage rules, the backfill and the flag are on in prod (1.2.28). Dev has the
> function, the rules and the backfill; the flag is off for dev and deploy previews. The I1 runbook below is done, kept for a redo.

## What it does

The browser redraws every photo before uploading it (`src/util/preparePhoto.ts`), at most 2400px on the
long side and under 5 MB. That drops the EXIF data, which can hold the GPS position where a phone took it.
Recipe photos go to Firebase Storage, keyed by owner uid at `recipeImages/{uid}/{uuid}` (BACKLOG I2). The `generateRecipeImageVariants` Cloud
Function in `functions/` generates three WebP width variants next to each original
on upload, in the same `{uid}/` directory, so they inherit the owner prefix:

```
recipeImages/{uid}/{uuid}                 (original, kept)
recipeImages/{uid}/{uuid}_400x400         (variants, generated, content type image/webp)
recipeImages/{uid}/{uuid}_800x800
recipeImages/{uid}/{uuid}_1600x1600
```

The variant names have no `.webp` suffix because the original has no file
extension. That is the Resize Images extension's naming rule (firebase/extensions
issue 476), and the function keeps it. An original with an image extension gets
it swapped: legacy `recipeImages/photo.jpg` yields `recipeImages/photo_400x400.webp`.
`recipeImageVariantUrl()` follows the same rule.

**History.** Until 2026-12 this was the Firebase **Resize Images** extension
(`firebase/storage-resize-images@0.3.5`). Neither dev nor prod has it installed
(`firebase ext:list`, 2026-12-27), and its config left the repo that day.
Firebase shuts Extensions down on 2027-03-31: installed extensions keep running but
can't be updated, reconfigured, or uninstalled after that. Firebase's guidance for an
extension with no released function kit is to fork its source into your own
functions, so `functions/src/resize.ts` is a port of the extension's resize code,
cut down to the options Prepify's config set. Sources:
https://firebase.google.com/docs/extensions/faq-and-troubleshooting and
https://firebase.google.com/docs/extensions/users/migrate-self-created.

The function only resizes objects under `recipeImages/` (any depth). Profile photos
are left alone. Variants carry `resizedImage: true` in their custom metadata, so
their own upload events are skipped and nothing loops.

If the photo is deleted while the function is resizing it, the function deletes the
copies it wrote. It waits 5 seconds after writing them before it checks, because the
app deletes an upload and its copies at the same moment.

The browse-grid card, the home page cards, the single-recipe hero and the small
thumbnails (`src/Components/RecipeImage/RecipeImage.tsx`) render a `srcset` over those
variants, so a phone downloads a ~40 KB WebP instead of the ~190 KB original — the
biggest remaining mobile-LCP lever after code-splitting.

### How the frontend builds variant URLs

`recipeImageVariantUrl()` takes the **stored original URL** and rewrites it to the
variant path, **deriving the bucket from the URL itself** (the catalog spans more
than one Storage bucket, so nothing is hardcoded). The variant URL is
**token-less** — it relies on the bucket's public-read rule
(`allow read: if true`), so it needs no per-object download token (each resized
object has its own token we couldn't derive anyway). Verified: token-less
`?alt=media` reads return `200` under the current rules.

### Two safety nets (why this is safe to ship before install)

1. **Feature flag `VITE_IMAGE_VARIANTS_ENABLED`** (default off). Until it's on, the
   components render **only the original** — no `srcset`, no variant requests, zero
   behaviour change. This is why the frontend merged ahead of the install.
2. **Per-image error fallback.** Even with the flag on, the original stays the
   `<img src>`; if a variant 404s (a legacy/un-backfilled image, or the brief
   window after an upload before the function runs) the component drops `srcset`
   and shows the original. No broken images, ever.

So the merged code is inert until you (a) deploy the resize function, (b) backfill, and
(c) flip the flag.

---

## Runbook — enabling it (owner)

> Requires the **Blaze** (pay-as-you-go) plan, since it runs a Cloud Function. Real
> cost at Prepify's catalog size is a few cents a month. Keep a budget alert on.

Do this once per Firebase project, dev (`prepify-dev-58579`) first, then prod
(`prepify-9b974`).

### 0. Check where things stand

```bash
gcloud storage buckets describe gs://<default bucket> --format='value(location)'
```

The function runs in `us-east1`. A 2nd gen Storage trigger has to run in its bucket's
region, or inside it for a multi-region bucket. Dev's `prepify-dev-58579.firebasestorage.app`
is in `US-EAST1` and prod's `prepify-9b974.appspot.com` is in `US` (both read 2026-12-27),
so `us-east1` fits both.

Always pass `--project`. `.firebaserc` makes prod the default, so a bare
`firebase deploy` goes to prod.

### 1. Deploy the storage rules, then the function

```bash
firebase deploy --only storage --project prepify-dev-58579
```

`storage.rules` now accepts a new recipe image only under a bare uuid name. Without
that, a signed-in user could upload `{uuid}_400x400` first and have it served as the
variant of a moderated image, or have the function overwrite an approved upload.
Deploy the rules before the function, and never flip `VITE_IMAGE_VARIANTS_ENABLED`
in a project whose rules predate this.


```bash
firebase deploy --only functions:generateRecipeImageVariants --project prepify-dev-58579
```

The first 2nd gen deploy in a project may ask to enable APIs (Eventarc, Cloud Run,
Cloud Build) and grant the Storage service agent the Pub/Sub Publisher role. Say yes.

### 2. Check a real upload

Create a recipe with a photo on that environment, then:

```bash
gcloud storage ls 'gs://<bucket>/recipeImages/<your uid>/**'
firebase functions:log --only generateRecipeImageVariants --project prepify-dev-58579
```

You should see `{uuid}_400x400`, `{uuid}_800x800`, `{uuid}_1600x1600` and a
`Resized recipeImages/...` log line. `gcloud storage objects describe` on one of them
should show `contentType: image/webp` and `cacheControl: public, max-age=604800, immutable`.

### 3. Backfill existing images

The script skips any image that already has all three variants. It takes a bit over
5 seconds an image:

```bash
cd functions && npm ci && npm run build
gcloud auth application-default login
GCLOUD_PROJECT=prepify-dev-58579 STORAGE_BUCKET=<bucket> node scripts/backfill.mjs          # dry run
GCLOUD_PROJECT=prepify-dev-58579 STORAGE_BUCKET=<bucket> node scripts/backfill.mjs --write
```

Mixed-bucket caveat: each run covers one bucket. Images whose stored URL points at a
different bucket get variants only when you run it against that bucket too. The
error fallback (safety net #2) covers them meanwhile.

### 4. Flip the flag on

Set the frontend build env and redeploy the client (Netlify):

```
VITE_IMAGE_VARIANTS_ENABLED=true
```

Then check devtools **Network**: card and hero requests should be `*_800x800` (or the
DPR-appropriate width), not the original object.

### Rollback

Set `VITE_IMAGE_VARIANTS_ENABLED=false` and redeploy the client. The function and the
variants can stay in place. To stop generating variants, `firebase functions:delete
generateRecipeImageVariants --project <id>`.

### Testing locally

No real project is involved. Needs Java and the Firebase CLI.

```bash
cd functions && npm ci
npm test                         # naming, filters, metadata, resize unit tests
npm run test:emulator            # Storage + Functions emulators: upload, check 3 variants
npm run test:emulator:backfill   # Storage emulator: seed originals, run the backfill
```

---

## Runbook — I2 uid re-key rollout (owner)

> **⚠ STATE CHECK (2026-07-08) — do NOT deploy these rules to prod standalone.**
> Prod serves the **`release`** branch, which as of this note is at **PR #102
> (2026-06-03), ~633 commits behind `development`** — i.e. the **pre-I2, flat-path**
> frontend (`ref(storage, `recipeImages/${imageFile.name}`)`). Deploying the I2
> `storage.rules` to prod now would **deny every prod image upload** (403 — the new
> rules `allow write: if false` on the flat path the live frontend still writes to).
> Prod today is old-rules + old-frontend, which **works** — leave it alone.
> **The whole I1/I2/I3 prod rollout is gated on the prod release cutover** (advancing
> `release` to the I2 frontend); deploy the rules + object migration + variant flag as
> part of *that*, not piecemeal. **Dev is aligned** — dev's local frontend writes the
> uid path and the rules are deployed there (last redeployed **2026-07-09** to add the
> X3 owner-delete grant below). So the only outstanding I2/I1/X3 rules work is the prod
> deploy, and it waits for the cutover.
>
> **X3 (2026-07-09) added an owner-delete grant to these same rules** — see
> [Owner-delete grant (X3)](#owner-delete-grant-x3) below. It ships in this one
> `storage.rules` file, so the prod `firebase deploy --only storage` at cutover carries
> it automatically; no separate deploy.

> **[Reconciled 2026-08-27]:** Stale: this entire state check. Truth: prod no longer serves PR
> #102. The 1.0 cutover deployed the uid-writing frontend to `release` on 2026-07-12 while
> skipping this rules deploy, so every prod image upload 403'd for five weeks (frontend ahead of
> rules, the mirror of the case this note warns about); the I2+X3 rules were then deployed to
> prod `prepify-9b974` on 2026-08-21 and a real create-with-image passed there. `origin/release`
> now sits at `efff731`, two commits behind `development`. The ordering matrix below is still
> sound analysis; the "old rules" row no longer matches either environment. Checked: commit
> `b5dabc5` (records both the 403 window and the 2026-08-21 deploy);
> `git rev-list --count origin/release..development` = 2.

I2 changed two coupled things that must go live **together**: the frontend now
uploads to `recipeImages/{uid}/{uuid}` (was `recipeImages/{filename}`), and
`storage.rules` now (a) allows owner-scoped writes to that uid path and (b) **denies**
writes to the old flat path. The merged code is inert on the current deployment until
the rules are deployed — verified live: a new-frontend upload to the uid path returns
**403 `storage/unauthorized`** under the still-deployed flat rules.

### ⚠ Ordering — rules and frontend ship together

Each half breaks the *other* half's uploads if it lands alone:

| live rules ↓ / live frontend → | old frontend (flat write) | new frontend (uid write) |
|---|---|---|
| **old rules** (deployed today) | ✅ works | ❌ 403 — uid path unmatched |
| **new rules** (this PR) | ❌ 403 — flat write denied | ✅ works |

So deploy `storage.rules` **and** the client in the same window. At beta traffic a
brief (seconds–minutes) window where image *uploads* fail is acceptable — reads are
unaffected and only the create/edit-recipe image step is touched. For
**zero-downtime**, first deploy a transitional rules file that allows writes to
*both* paths (keep the old flat `allow write: if request.auth != null && …` block
beside the new uid-scoped one), cut the frontend over, then deploy this PR's final
rules (flat writes denied) once no old clients remain.

### Owner-delete grant (X3)

X3 (orphaned-image cleanup, `src/api/recipes.ts` `deleteRecipeImage`) has the client
delete its own just-uploaded object when a create/edit fails **after** the upload — so a
server rejection (moderation, validation, network) doesn't leak the image. That delete
needs a rule grant the I2 rules didn't provide: `allow write` nominally covers delete,
but on a delete `request.resource` is **null**, so the size/contentType guards on the
write rule evaluate false and the delete 403s. So the `recipeImages/{uid}/{imageId}`
match now carries a separate, resource-free grant:

```
allow delete: if request.auth != null && request.auth.uid == uid;
```

Verified end-to-end on dev (2026-07-09): a forced 500 on `POST /api/addRecipe` after a
real upload → the client `DELETE` on `recipeImages/{uid}/{uuid}` returned **403** under
the old rules, **204** after this grant was deployed. **Nothing extra to deploy** — it's
in the same `storage.rules` as I2, so step 1 below applies it. Until prod gets that
deploy, X3's cleanup is inert on prod (it logs the 403 and swallows it — no user-facing
regression, the orphan just isn't removed).

> **[Reconciled 2026-08-27]:** Stale: "until prod gets that deploy, X3's cleanup is inert on
> prod." Truth: prod got it. The rules, including this delete grant (`storage.rules:42`), were
> deployed to `prepify-9b974` on 2026-08-21, so X3's orphan cleanup is live on prod. Checked:
> commit `b5dabc5`; `storage.rules:35-43`.

**Variant cleanup (2026-12-25).** Both `deleteRecipeImage`s (the client's, after a refused
save, and the server's, on a recipe delete or a replaced photo) delete the `{uuid}_{w}x{w}`
variants with the original, and an account delete sweeps the whole `recipeImages/{uid}/`
folder. Keep their size lists in step with `imageSizes` in `functions/src/resize.ts`. The
function itself deletes a variant that it wrote after the cleanup ran.

### 1. Deploy the rules

```bash
firebase use prepify-dev-58579        # dev first
firebase deploy --only storage         # applies storage.rules
# smoke-test an upload on dev (step 3), then repeat for prod:
firebase use <prod-project>
firebase deploy --only storage
```

### 2. Migrate existing objects (flat → uid path)

Existing images live at `recipeImages/{filename}`; their download URLs are stored in
`recipes.recipeImage`. Until migrated, the **legacy read-only rule keeps them
rendering** (`match /recipeImages/{imageId} { allow read: if true }`), so this can run
lazily *after* the deploy. The migration ships as a read-first ops script,
**`server/scripts/migrateRecipeImagesToUid.js`** (dry-run by default, `--apply` to
write — same posture as `reconcileRatingAggregates.js`):

```bash
node server/scripts/migrateRecipeImagesToUid.js                 # DRY RUN — report only
node server/scripts/migrateRecipeImagesToUid.js --apply         # copy + repoint
node server/scripts/migrateRecipeImagesToUid.js --apply --delete-old   # + purge the old flat object
node server/scripts/migrateRecipeImagesToUid.js --id=<recipeId> # target one recipe (cautious first run)
node server/scripts/migrateRecipeImagesToUid.js --limit=25      # cap the batch
```

It reads `MONGO_URI` + `FIREBASE_SERVICE_ACCOUNT` from `server/.env` (`DB_NAME`
defaults to `"prepify"`). Per recipe whose `recipeImage` still decodes to a flat
`recipeImages/{filename}` path, it:

1. Parses the bucket + object path from the stored URL (`util/firebaseStorage.js`
   `parseStorageUrl`) — the catalog is **mixed-bucket** (some URLs point at
   `prepify-9b974`, others at the dev/prod buckets), so it **copies within the
   object's own bucket**. A recipe in a bucket the running service account can't
   write (e.g. dev SA vs the legacy prod bucket) is reported as a per-object failure
   and skipped — the run continues and exits non-zero so leftover work is visible.
2. Resolves the owner **uid** from `recipes.userId` (the field `addRecipe` stamps),
   falling back to `authorUsername` → `usernames` (keyed by `_id: uid`) for any
   legacy doc missing it. No resolvable uid → skipped (can't owner-scope it).
3. Copies to `recipeImages/{uid}/{uuid}` (fresh extensionless uuid) via the Admin
   SDK (bypasses rules), ensures the new object carries a Firebase download token,
   and builds the tokened download URL.
4. Repoints the recipe's `recipeImage` at the new URL. **Idempotent:** recipes
   whose `recipeImage` already decodes to `recipeImages/{uid}/…` are skipped, so a
   second `--apply` is a no-op.
5. **Non-destructive by default** — the old flat object is left in place (still
   public-read, so anything not yet repointed keeps rendering). Pass `--delete-old`
   to purge it in the same pass, or leave it for a later sweep.

Then re-run the **I1 backfill** (§ "Backfill existing images") so the moved originals
get their `{uid}/`-directory variants (any variants generated at the old flat path
are now orphaned — regenerating at the new path is simplest).

> Verified against **dev** (`prepify-dev-58579.firebasestorage.app`) with a controlled
> inject → `--apply` → assert → cleanup loop: copy + repoint, token-URL public
> readability (`200`), old-object retention, `--delete-old`, idempotent re-run, and
> dry-run-writes-nothing all pass. The script's unit tests were removed in #495
> (2026-12-16), so do a dry run before any new `--apply`. Note dev's own
> catalog points at the legacy `prepify-9b974` bucket, so a real dev `--apply` over it
> will report per-object failures (foreign bucket) — expected; the actual object moves
> happen when run wherever the service account owns the target bucket.

### 3. Verify + finish

- Create a recipe with a photo through the deployed app; confirm the upload `200`s to
  `recipeImages/{uid}/{uuid}` (devtools **Network**, or
  `gsutil ls 'gs://<bucket>/recipeImages/**'`).
- Spot-check that a **pre-migration** recipe still renders (legacy read rule) and a
  **post-migration** one serves from the uid path.
- **Optional final tighten:** once every object is migrated *and* I1 variants are
  backfilled, drop the legacy `match /recipeImages/{imageId}` block so `recipeImages/*`
  is uid-scoped end to end.

---

## Notes & follow-ups

- **Hero `srcset` (C3 carry-over).** The SingleRecipe hero `srcset` that C3 deferred
  to I1 ships here — this is that item.
- **`sizes` accuracy.** Card `(max-width: 700px) 90vw, 300px`; hero
  `(max-width: 820px) 100vw, 400px` (the hero is a fixed 400px grid column ≥820px).
  These only steer variant *selection*, so approximate is fine; tune against real
  devices if desired.
- **Cards stop at the 800 copy** (`CARD_IMAGE_MAX_WIDTH`). On a 3x phone the browser
  otherwise picks the 1600 one for a card about 350 px wide. Measured on dev,
  2026-12-27: the first screen of the recipe list on an iPhone was 920 KB of photos
  with originals, 744 KB with the 1600 copies, and 298 KB with the 800 ones. The hero
  still offers all three.
- **Other image surfaces.** The recipe cards, the hero, and the home page use the
  copies, through `useRecipeImageSrcSet`. The autocomplete thumb, the account and
  public profile lists, and the admin report preview still load the original.
- **Pairs with I2 (landed).** I2 re-keyed uploads to `recipeImages/{uid}/{uuid}` and
  tightened `storage.rules` to owner-scoped writes (`request.auth.uid == uid`). The
  resize config was kept compatible: `RESIZED_IMAGES_PATH` stays empty so variants
  land in the same `{uid}/` directory as their original (the derivation helper splits
  on the last `/`, so the deeper path just works; the two-segment read rule covers the
  variants). `INCLUDE_PATH_LIST=/recipeImages` is a leading-segment match, so it still
  catches the nested originals with no change. **Rolling it out** (deploy rules +
  migrate objects) is the "Runbook — I2 uid re-key rollout" section above.
