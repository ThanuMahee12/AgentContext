# CLAUDE.md

Agentix is the **reading half** of a pair. [AgentProbe](https://github.com/ThanuMahee12/AgentProbe)
captures agent sessions and publishes documents; this app displays them. It
authors nothing and stores nothing of its own — every byte it renders comes from
Firestore at runtime.

**Live:** https://agent-probe-8f5dc.web.app

### Three names, and only one of them is the brand

| | | |
|---|---|---|
| **Agentix** | the product | what every visible string says |
| `AgentContext` | the GitHub repo | `github.com/ThanuMahee12/AgentContext` |
| `agent-probe-8f5dc` | the Firebase project | `projectId`, `authDomain`, `storageBucket`, `.firebaserc`, the deploy workflow, the live URL |

Renaming the brand is cheap and done. The Firebase project moved from
`agentcontext-sessions` to `agent-probe-8f5dc` on 2026-12-22; nothing was
migrated, the old project's data was left behind on purpose and the new one
started empty. A project id cannot be renamed, so a name you do not like is a
new project again, not an edit. The repo can be renamed on GitHub whenever you
like; GitHub redirects the old URL, and the one link in `Layout.tsx` would need
updating with it.

**Everything is behind sign-in, by role.** A role is the Firebase custom claim
`app_role`, set only by `agentprobe member add <email> admin|collaborator|guest`
(AgentProbe, service account). `firestore.rules`, the Supabase policies and
`src/lib/auth.ts` all read that one claim. The owner is admin by address as
well, so a lost claim cannot lock them out. Sign-up is off in Authentication;
`member add` is the only way an account comes to exist, and it prints a
password-setup link rather than handling a password.

| | Not signed in | Guest | Collaborator | Admin |
|---|---|---|---|---|
| Home, sections, Catchup totals | login page | yes | yes | yes |
| A document made public, by its own URL | yes, read-only | yes | yes | yes |
| Drafts, reviews | no | yes | yes | yes |
| Sessions, transcripts, `/admin`, `/queue`, linked sessions, Catchup conversations | no | no | yes | yes |
| Make public / members-only, `/content` | no | no | no | yes |

**Public means "anyone with the link", never "listed".** The rules give a
signed-out reader `get` on a document whose `visibility` is `published` and no
`list` on anything, so there is no index to browse. `pages/SharedDoc.tsx`
renders that one page with no nav. An admin flips visibility from the document
page itself (`Visibility` in `components/DocPanels.tsx`) or from `/content`.

The split is enforced by the database rather than by which component the router
mounts: the UI only decides what to offer.

## Stack

React 18 · TypeScript · Vite · React Router · **TanStack Query** (server state) ·
**TanStack Table v9** (the session archive) · Redux Toolkit (UI state only) ·
**Tailwind v4** · three.js (lazy, Catchup only) · react-helmet-async ·
Framer Motion · react-calendar · react-hook-form · react-icons · Firebase.

**Not here, and each for a reason** — `redux-thunk` needs no install: Redux
Toolkit already depends on it and `configureStore` enables it, so a thunk
dispatches today. `axios` has no call site: every byte arrives through the
Firebase SDK or, for the link graph, `@supabase/supabase-js` - neither of which
axios can stand in for.

## Layout

```
src/
├── main.tsx            entry: Redux + QueryClient providers, imports styles
├── App.tsx             routing only
├── firebase.ts         app init, auth, db
├── types.ts            Session, Command, ContextItem, Day, …
├── pages/              one file per route
│   ├── Layout.tsx      public shell: nav, search, outlet
│   ├── AdminShell.tsx  signed-in shell: nav, sign-out, aside + panel slots
│   ├── Home.tsx  Section.tsx  Published.tsx
│   ├── Catchup.tsx     activity calendar; public counts, private detail
│   └── Admin.tsx  ContentAdmin.tsx      signed-in
├── components/         Markdown, CodeBlock, Media, Login, Field, Decorative,
│                       SessionDetail,
│                       SessionTable (TanStack Table v9), CatchupScene (three.js,
│                       lazy), Title, State (Loading/Nothing/Failure/Chip),
│                       Facet, LinkRow, Tree, shared
├── lib/                queryClient (+ query keys), queries (every server read
│                       as a hook), format, sessions, useContent, sections,
│                       source (DataSource), firestore, published,
│                       fixtures.json (git-ignored)
├── store/              uiSlice only — search text, tag filter, nav state
├── lib/ui.ts           shared control styles, as class strings
└── styles/             .scss for what utilities cannot say; index.css imports
                        them in cascade order. tailwind.css and
                        tailwind-plus.css stay .css — their `@import … layer()`
                        directives must not pass through Sass
```

No `web/`, no mkdocs, no `src/data`, and **no bundled content**.

## Data: Firestore at runtime, nothing bundled

The app used to ship a snapshot of every document inside its own JavaScript and
hydrate Firestore over the top. That is gone. It was a second source of truth
that went stale the moment anything was published, and it handed every document
to every visitor — which is how internal hostnames reached the bundle once.

**Server state goes through TanStack Query. Never `useEffect` + `useState`.**

- Keys live in `lib/queryClient.ts`. Use them; do not inline a key string.
- Defaults cache hard — 5 min stale, 30 min gc — because the archive is
  append-only and a session never changes once written.
- **Retry is off.** A denied read is the *expected* outcome for a signed-out
  visitor hitting a private collection, not a transient fault. Retrying a 403
  three times only delays the page they can actually see.
- A private query carries `enabled` so it never fires at all when signed out,
  rather than firing and failing in everyone's console.

Redux holds `uiSlice` and nothing else. If you find yourself putting server data
in a slice, that is what the query client is for.

### Collections

| Collection | Read by | Public? |
|---|---|---|
| `docs` | `lib/useContent.ts` | only where `visibility == "published"` |
| `daily` | `pages/Catchup.tsx` | **yes** — counts and a date, nothing else |
| `sessions` (collection group) + `commands` | `lib/source.ts` | no |
| `context` | `lib/source.ts` | no |
| `public/{slug}` | `lib/published.ts` | yes |
| Supabase `links`, `refs`, `neighbourhood()` | `lib/supabase.ts`, via the lazy `TrailPanel` | no — RLS admits only the owner's Firebase token |

The Supabase client is reached only through `components/TrailPanel.tsx`, which
`Section.tsx` loads lazily for a signed-in reader. Import `lib/supabase.ts` from
anywhere else and the client lands in the public entry chunk.

### Where shared code goes

Four modules exist so the same thing is not computed two ways. Reach for them
before writing a local helper:

| | |
|---|---|
| `lib/queries.ts` | **every** server read, as a hook. Admin and Catchup share `useArchive`, so the second screen costs no request. |
| `lib/format.ts` | dates, times, word counts, truncation. |
| `lib/sessions.ts` | values derived from a session: `failedCount`, `commandState`, `subagentCounts`, `mergeContext`, `countBy`. |
| `components/State.tsx` | `Loading`, `Nothing`, `Failure`, `Chip` — the states every data-backed screen renders. |

Two traps these were extracted from, both of which had already bitten:

- **`toDayKey`, never `toISOString().slice(0,10)`.** The latter converts to UTC
  first, so an evening in New York files under tomorrow and lands in the wrong
  calendar square.
- **`failedCount(session)`, never `failed_count ?? 0`.** Catchup used the latter
  and reported zero failures for any record predating the field, while the table
  and detail panel counted the commands and reported the real number. One
  session, two answers.

`shared.tsx` keeps `Empty`, which is a different thing from `State.tsx`'s
`Nothing`: `Empty` is about a *filter* matching nothing and offers to clear the
search.

## Visibility: `visibility`, never `status`

```
draft      admin panel only. The default when the field is absent.
published  reaches the public page.
```

`status` is a **workflow** state the author picks — `open`, `implementing`,
`done`. It once doubled as the visibility switch, and that was a bug: any value
the author chose that was not the magic word silently hid the page, and every
future workflow rename became a security change.

An agent writes a draft and stops. Promoting is a human decision, made at
`/content`.

**A document needs `visibility: "published"` AND a `section` this app knows.**
Both gates are silent when they fail — the query returns fewer rows, and an
unrecognised section used to be dropped with a bare `return`. If something is
published but not showing:

1. sign in at `/content`, which lists every document with its section and
   visibility — that is the ground truth;
2. check the browser console, which now names any document whose section was
   not recognised.

Three names exist for each section and only one is the storage key:
`brainstorms` / `content/brainstorm/` / `/brainstorm`, `discussions` /
`content/ideas/` / `/ideas`, `notes` / `content/tech-commands/` /
`/tech-commands`, `kt` / `kt` / `/kt`. A publisher naming the section after the
folder gets it right once in four, so `useContent.ts` accepts all three
spellings.

**There is no public list query.** A signed-out reader may `get` one published
document and may not `list` any content collection, so `useContent` runs only
for members and reads every document, drafts included. Code that needs a
document for a visitor goes through `getShared` in `useContent.ts`, one `get`
by id.

## Styling

### The order to reach for things

1. **A Tailwind utility.** This is the default and covers most of it.
2. **A shared string in `lib/ui.ts`** when the same control appears twice —
   `inputSm`, `inputLg`, `linkButton`, `outlineButton`, `primaryButton`,
   `iconButton`, `banner`, `menuPanel`. Six components were each spelling out
   their own input and the three had already drifted by a pixel of padding and
   a step of font size. Utilities do not prevent that; they move the
   copy-paste from a stylesheet into JSX.
   Strings, not components: `react-datepicker` takes a `className` and renders
   its own `<input>`, so a `<TextInput>` could not be used there at all.
3. **SCSS, only for what a utility cannot say.** The hand-written stylesheets
   are `.scss` now. Legitimate reasons to be there:
   - a global selector — `* { animation: none }` under
     `prefers-reduced-motion`, which is the only way a later component cannot
     forget to honour it;
   - markup owned by a library, where there is nothing to put a `className` on
     (`styles/datepicker.scss`);
   - a multi-layer gradient like `.wordmark .glyph`;
   - the token definitions themselves.

   "It was easier" is not one of them. The stylesheets are shrinking, not
   growing: 2003 lines when this started, and `auth.css` and `ui.scss` are
   already gone.

**A migrated subtree must carry `.tw-scope`.** Preflight is not global here, so
outside it `border` draws nothing and an `<input>` renders in the browser's own
font. That is the whole reason the class exists.

**Check a new utility compiled.** A colour that is not mapped in
`tailwind.css` is not a class, and a class that does not exist fails silently —
it simply renders nothing. `bg-ok-soft`, `bg-err-soft`, `bg-navy` and
`bg-accent-soft` all needed mapping before they worked:

```bash
npm run build && grep -o '\.bg-navy{[^}]*}' dist/assets/*.css
```

**Which chunk a stylesheet lands in decides the cascade.** `styles/datepicker.scss`
is imported from `DateRange.tsx` immediately after the library's own sheet so
both land in the lazy `/admin` chunk in that order. It first sat in the eager
bundle while the library's CSS arrived lazily — so the light theme loaded
second and won. Same failure as the scoped preflight: source order means
nothing until you know which chunk each file is in.

- **Tokens are the single source of truth.** `styles/tailwind.css` maps every
  Tailwind colour onto the variable that already defines it, so `bg-surface`
  compiles to `background-color: var(--surface)`. Utilities and stylesheets
  cannot drift apart.
- **Preflight is deliberately not imported.** This project has its own reset and
  ~1500 lines of CSS that depend on it; Tailwind's reset would restyle every
  heading, list and form control already on the page. Utilities are additive.
- **One accent, everywhere.** `--hue` is global. There were six section hues —
  violet, aqua, yellow, blue, magenta, green — mapped by
  `[data-section="…"]`, and they are retired: the app wears the same colour on
  every page, public and signed-in. `data-section` still sits on those
  elements; it just no longer decides a colour. Git holds the retired values
  and their measured ratios.
- `--hue` #6f93d6 clears 4.5:1 on every ground it lands on — 6.23:1 on
  `--ground`, 5.71:1 on `--surface`, 5.23:1 on `--raised`, 5.63:1 on `--navy`.
  Check any replacement against all four, not just the ground.
- `--navy` is a **fill**, never a foreground: true navy is 1.91:1 here.
- Colours a three.js scene needs come from `lib/theme.ts`, never from the
  component. Both scenes used to carry their own fallback table and disagreed
  about the same token — and one of them fell back to the retired magenta.
- `index.css` import order is the original order of the file these were split
  out of. Reordering silently changes the cascade.
- Markdown renders through Tailwind's `prose` plus `prose-doc`, which points the
  prose variables at the tokens.

### Tailwind Plus: `.tw-scope`, never global preflight

Plus components are pasted markup that assumes preflight has run. Preflight is
not imported globally here and must not be — this project's own reset and
~1500 lines of CSS stand on it. `styles/tailwind-plus.css` carries the subset
Plus actually depends on, scoped to `.tw-scope`:

```jsx
<div className="tw-scope">{/* Plus markup, unmodified */}</div>
```

Nothing outside that subtree is touched. Plus is a **paid licence** and this
repository is **public** — do not commit Plus component source here.

## The session table is TanStack Table **v9**

v9 is not v8, and every example in circulation is v8. Features are registered
explicitly through `tableFeatures()`, the row models are slots on that same
object, and `getCoreRowModel()` no longer exists:

```ts
const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { basic: sortFn_basic },       // registered by name, so unused ones tree-shake
})
useTable({ features, columns, data })      // no getCoreRowModel
```

Register a feature and its row model or **sorting silently does nothing** —
`getIsSorted()` still reports a direction while `getRowModel()` hands back the
rows in input order. Column values are precomputed in `toRows()` rather than
derived in an accessor, so a column sorts by what it displays.

Because preflight is absent, `SessionTable` sets `border-collapse` itself; a
`<table>` here still carries the browser default.

## three.js is lazy, and must stay lazy

`CatchupScene` is reached only through `React.lazy`, which gives it its own
~547 kB chunk. A static `import * as THREE` anywhere would fold that into the
entry chunk and make every reader of a text page download a renderer. Check it
after touching Catchup:

```bash
npm run build && grep -c "WebGLRenderer" dist/assets/index-*.js   # must be 0
```

The scene renders **on demand** — no permanent `requestAnimationFrame` loop —
and takes its colours from `lib/theme.ts`, never from the component. It draws
only the public `daily` totals; nothing from the private archive is in scope.

## One shell, two sets of slots

`components/Shell.tsx` is the frame for **both** halves. `Layout.tsx` fills its
slots for the public routes, `AdminShell.tsx` for `/admin` and `/content`:

```tsx
<Shell nav={…} aside={<Facets/>} foot={…} panel={<SessionDetail/>}>
```

They had drifted into different shapes — a sidebar on one, a top bar on the
other — and only the public one had a mobile drawer, so **on a phone the admin
nav was unreachable**. One component means the drawer, the scrim, the Escape
handler and close-on-navigate are written once and both halves get them.

Slots, not variants: what differs is only *what* goes in the sidebar, never how
the sidebar behaves. `aside` belongs to the page rather than the shell, because
search and facets mean nothing on `/content`.

`panel` is a sibling of `<main>`, never a child: `.detail` is
`flex: 0 0 min(52%, 720px)` against the row they share, so nesting it in the
main column collapses it into the scrolling body instead of splitting the row.

A new signed-in screen goes in the `PRIVATE` array in `AdminShell.tsx` and is
reachable immediately. Do not build a second frame.

**`/content` was orphaned once** — nothing linked to it, so the screen that
publishes a draft to the internet was reachable only by typing the URL. That is
what the shared nav prevents.

## Sign-in: three modes, still no self-registration

`components/Login.tsx` is sign in, password reset and request access on one
panel. It is the only screen a stranger can reach, so two things are load-bearing:

- **Wrong email and wrong password give the same message.** Distinguishing them
  tells an attacker which addresses have accounts.
- **"Request access" creates nothing and sends nothing.** Access is an
  allow-list of addresses in `firestore.rules`, and sign-up is switched off in
  the Firebase console — `createUserWithEmailAndPassword` would fail with
  `auth/admin-restricted-operation`, and an account that did get created could
  sign in and read nothing. The panel says so and copies a line to the
  clipboard instead.

If sign-up is ever switched back on, `firestore.rules` says what must happen
first: put `email_verified` back into `isOwner()`. Read the comment at the top
of that file before touching the console setting.

`components/AgentField.tsx` is the animated backdrop: roots that periodically
emit children on a tether, which is the one relationship the data model is
built around — a session spawning subagents. It is **decoration and must stay
decoration**: lazy-loaded, `aria-hidden`, `pointer-events: none`, wrapped in an
error boundary so a WebGL failure costs a backdrop and never the ability to
sign in, one static frame under `prefers-reduced-motion`, and stopped entirely
while the tab is hidden.

Two dynamic imports now use three.js, so Rollup hoists it into a shared chunk —
`CatchupScene` fell from 547 kB to 24 kB. The entry chunk still carries none of
it, and the check in the three.js section covers both.

The page is entirely utilities — it has no stylesheet. It uses sentence-case
field labels rather than the tracked-out uppercase the public site uses for its
micro-labels.

`react-hook-form` earns its place here and nowhere else yet: validation, error
messages and `isSubmitting` on three forms that share two fields.

`components/Field.tsx` owns the label/input/message triple and wires the
`aria-describedby` association itself, because a call site can forget it — and
one did: the third copy set `aria-invalid` and rendered no message.
`components/Decorative.tsx` is the error boundary the backdrop sits in.
`lib/authErrors.ts` maps Firebase codes to sentences.

**Every action goes through `handleSubmit`, including the ones that are not
form submissions.** "Copy request" read the field directly and copied whatever
was in it, so an empty field produced *"Please add  to the Agentix viewer
list."* — a broken sentence, copied happily. Routing it through `handleSubmit`
is what validates the address and what gives that field its error message at
all.

## Markdown

`components/Markdown.tsx` returns React elements — **no `dangerouslySetInnerHTML`
anywhere**. Document bodies are markdown stored in the `body` field; the app
reads no `.md` files.

## Commands

Nothing is run by hand. `predev` and `prebuild` are npm lifecycle hooks.

```bash
npm run dev           # fixtures if present
npm run build         # typecheck + bundle
npm run verify        # assert no local session data reached dist/
npm run typecheck
npm run format        # prettier, incl. Tailwind class sorting
npm run format:check
./scripts/export-fixtures.sh [path-to-AgentProbe]
```

`prettier-plugin-tailwindcss` sorts the utilities in `className` — so a class
list has one canonical order and two components cannot write the same set of
utilities in two orders. It sorts **attributes**, not bare string constants, so
the strings in `lib/ui.ts` are left alone; `tailwindFunctions` in
`.prettierrc.json` is where to add a helper if one is ever introduced.

The house style is in `.prettierrc.json`: no semicolons, single quotes, 100
columns, trailing commas — which is what the code already was.

`scripts/verify-bundle.mjs` is a security control, not a lint step: Hosting is
public, and it fails the build if strings from `lib/fixtures.json` — real
commands and paths — reach the artifact. Do not remove it.

Deploy by hand: `firebase deploy --only hosting` (also `firestore:rules`,
`firestore:indexes` when those change — no workflow touches those).

## CI/CD: releases drive deploys

Three workflows, one chain. A push to `main` releases and deploys itself.

```
pull_request ──► ci.yml            install · typecheck · build · verify
push to main ──► release.yml
                   ├─ ci.yml       the gate: a broken build never gets tagged
                   ├─ bump patch   npm version → commit "Release vX.Y.Z" → tag → GitHub Release
                   └─ deploy-dashboard.yml (ref = the new tag)
nightly 18:30 UTC ► deploy-dashboard.yml   backstop only
```

**Versions come from `package.json`, not from commit messages.** This repo
writes prose commit subjects, so a Conventional-Commits parser would read every
one as "no release". Patch is automatic; a minor or major bump is deliberate —
run **Release** from the Actions tab and choose one.

- `deploy-dashboard.yml` no longer triggers on push. `release.yml` calls it, so
  every deploy corresponds to a tag. Two workflows watching `push: main` would
  have raced for one Hosting site; they now share the `firebase-hosting`
  concurrency group instead.
- The bump commit is pushed with `GITHUB_TOKEN`, which GitHub refuses to let
  trigger further workflows. `release.yml` *also* skips any head commit starting
  `Release v`, because that platform guarantee disappears the day someone
  switches to a PAT.
- `paths-ignore` keeps markdown, `content/` and `pages/` from minting versions —
  none of it reaches the bundle.
- **Requires** repo secret `FIREBASE_SERVICE_ACCOUNT`, Actions permitted to
  write contents, and `main` not protected against the bot's push.

## Things that have actually gone wrong here

**Verify against the deployed bundle, not the local build.** Fetch the JS from
the live URL and grep it. A clean `dist/` has twice been claimed as proof while
the site served something else.

**Clearing content takes three steps.** Delete → publish (reconciles Firestore)
→ **rebuild** → deploy. Skipping the rebuild leaves the old content rendering
while the database is empty, and steps 1 and 3 both report success.

**`publish-docs` reconciles.** It deletes documents whose markdown is missing
from the directory you point it at. More than one source publishes into `docs`,
so pointing it at a partial tree destroys the rest.

**Documents are published under a UTC-dated path** — `content/ideas/2026/09/18/slug.md`
— so they arrive carrying `segments: ["2026","09","18","slug"]` and the section
page listed `2026` as a folder holding `09` holding `18` holding one document.
The date belongs in frontmatter, where it already is. `undate()` in
`useContent.ts` drops a **leading** run of all-numeric segments on read, so a
document sits at the section root; a genuine folder like `agentprobe/parallelism`
still nests, and a document whose own filename is numeric is never stripped.
Fixed in the reading half deliberately — the publisher is shared, and how a
document is filed is not how it has to be shown.

**A page must not decide a document is missing before the read settles.**
`useContent()` returns `EMPTY` until Firestore answers, so `Section` treated
every reloaded document URL as unknown and redirected to the section root. Check
`ready` first. Relatedly, two queries on one collection with different shapes
need different keys - `publicDocs` and `allDocs` once shared `['docs']`.

**Legacy class names collide with Tailwind's.** A dead `.group { margin-bottom:
30px }` in `content.scss` matched every `group`/`group-hover` link. Before adding
a bare class to a stylesheet, check it is not a utility name.

**This repository is public.** Anything committed is published, including
commit messages. Two internal documents reached its history this way. Check
before adding anything that names hosts, datasets, tickets or people.
