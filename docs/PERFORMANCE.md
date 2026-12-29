# How the site loads fast

What happens between a visitor's tap and a page they can use, and what keeps it quick. Read it
before changing `index.html`, `AuthContext`, or anything every page imports.

## The first page

1. `index.html` arrives with the loading shell (`#shell`) drawn in plain CSS. On Home the shell
   paints the hero photo itself, in the same files `HomeHero.tsx` picks: a 23 kB square on phones, 84 kB on
   most desktops, and the full 304 kB one only for 2x or wider screens.
2. `src/early.ts` is inlined in that HTML (`vite/earlyScript.ts`). It asks the API for what the page is
   about to need, and preloads the photos on screen as soon as it knows them. The paths come from
   `src/api/recipeReads.ts`, which the app uses too, so the two can't drift. The app takes each answer
   once, through `takeEarly`. A refetch goes to the network.
3. React renders as soon as its code is in. It doesn't wait for Firebase.
4. After the page has loaded, `whenIdle` brings in the rest: analytics, Sentry, the recipe list (from
   Home), and the pages this visitor is likely to open next.

## Nothing waits for Firebase

Firebase takes a moment to restore a session. Pages render before it answers:

- `authLoading` is true until the answer is in. Anything that redirects or needs a real answer checks it
  (`PrivateRoute`, `AdminRoute`).
- `authPending` is the same, but only in a browser that was signed in last time
  (`src/util/signedInHint.ts`). Use it for what to show meanwhile. A visitor sees "Log in" at once, and a
  returning user sees a placeholder.
- Use `useUid()` while rendering, not `AuthAPI.getUID()`, which won't re-render when the answer arrives.
- Requests wait for the session only in a browser that was signed in. A read that's the same for everyone
  passes `{ publicRead: true }` and never waits.

Never call `getAuth()` before `src/client/db.ts` has run. By default it loads Google's sign-in iframe
on every page on phones and Safari, 135 kB, and holds the session back until it's done. The pages with a
Google button load it with `useGooglePopup()`.

## Moving around

- Resting on a recipe link for 65 ms fetches the recipe with `prefetch=1`, which counts no view.
  Opening it still sends the normal request, which does.
- The recipe page fills in its top from the card that was clicked (`src/util/recipePrefetch.ts`). A new
  list of recipe links should use `useRecipeLink`.
- A new sort or filter on `/recipes` keeps the old results on screen, dimmed, until its own arrive.

## Keep out of the first load

`src/api/recipes.ts` and `AuthContext` are on every page. Code only a save needs (Firebase Storage, the
ingredient parser) loads through `src/util/saveCode.ts`, and a form that saves calls `usePreloadSaveCode()`,
so a tab left open across a deploy can still save. Check what a dependency costs with
`ANALYZE=1 npm run build`, which writes `reports/stats.html`.

The logo has a 4 kB font of its own with only its letters (`$logo-font-family`). The full italic is 40 kB
and loads only where other italic text shows, so watch for bare `<i>` and `<em>` in `index.html`.

## Measuring

Lighthouse, phone preset, throttling set to "DevTools", on a production build or a deploy preview. The
dev server isn't comparable. Local, 2026-12-28, medians of 3, before and after this work:

| Page | Score | Biggest content shown (LCP) | Speed index |
|---|---|---|---|
| Home | 75 to 98 | 10.3 s to 2.3 s | 1.9 s to 1.4 s |
| Recipe list | 75 to 93 | 8.6 s to 3.2 s | 2.9 s to 2.0 s |
| A recipe | 74 to 89 | 7.9 s to 3.7 s | 3.7 s to 2.0 s |

A database query costs the API one round trip to MongoDB. With the API in `us-west2` and the database on
the East Coast that was 72 ms each, and a search makes four.
