# Installable app and the update screen

Moved out of CLAUDE.md, which keeps a one-line pointer here. These are the
feature notes for working on this part of Karpul: the rules, where they live
and why. Keep them in step with the code like CLAUDE.md itself.

**Installable (PWA).** `vite-plugin-pwa` in `vite.config.ts` writes the web app manifest
(`manifest.webmanifest`, standalone display, the icons above, off-white theme colour to match the
top bar) and generates a Workbox service worker, `sw.js`, that precaches the built shell: `index.html`,
the hashed bundles, the fonts and the icons, so an installed app opens offline and starts instantly.
**The install offer** (`lib/install.ts`, `components/InstallCard.tsx`): Chrome and Edge fire
`beforeinstallprompt` once the app qualifies, and `listenForInstall` (called in `main.tsx` before
React, because the event can fire before the first render) keeps it and suppresses the browser's
own mini-infobar; Safari on an iPhone or iPad has no such event, so there the offer is the two taps
through the Share menu (`ios()` also catches an iPad that calls itself a Mac). Signed in and not
running standalone, the board opens with an *Install Karpul* card (above the board on a phone,
floating in the bottom corner on a wide screen): *Install* runs the browser's dialog, *Not now* /
*Got it* puts it away for good in this browser (`karpul.installHint`), and *Install the app* in the
menu's *Settings* group stays while the browser can still install, bringing the card back on iOS.
Nothing under `/api` is ever cached, and navigations to `/api`, `/docs`, `/redoc` and `/openapi.json`
are left to FastAPI (`navigateFallbackDenylist`). `lib/pwa.ts` registers the worker from `main.tsx`
(`registerType: 'prompt'`): a new build waits instead of reloading under the user's fingers, `App.tsx`
shows it as a tappable "A new version is ready" toast (`useUpdateReady`, in the toast slot whenever no
other toast shows). The other toasts are a line of ink that comes and goes; this one waits to be
pressed, so it is built like the cards instead: the app's own mark on a green tile (a charge sweeps
across it every few seconds), the line with its hint under it and the verb as a green chip, on a card
with a green line and a green glow that it keeps in both themes.
The tap opens `UpdateScreen`, which takes the **whole screen** and turns the lights out: an ink
ground in either theme, with the app's own thunderbolt glowing across it for you to **trace** to take
the build. It is its own screen rather than a sheet because the bolt is the screen, a stroke that
crosses a phone edge to edge, and a pad inside a panel gave the finger a lane the width of a thumb;
it still rises from the bottom edge and carries a sheet's manners (escape, the phone's back button, a
locked body), because it comes out of the toast down there. The words and the way out float over the
bolt with `pointer-events: none`, so only the two buttons take a tap of their own, and the screen
hands the bolt its colours as `--bolt` / `--bolt-dark` (the light board's green is too dark to glow).
`BoltTrace` walks the bolt path once with `getPointAtLength` and matches the finger against a window
of points ahead of where it has got to, so a corner may be cut and a wander is forgiven: past `STRAY_R`
the trail holds where it is and can be picked back up, and only past `LOST_R`, or a lift short of the
tail, does it start over with a shrug. The bolt falls the way a bolt falls: two steep strokes with a jog
back across between them, because the screen's height is what there is most of and a stroke pulled down
it is the gesture a thumb makes without thinking. The two long strokes are parallel and 53 units apart,
which is what lets `STRAY_R` be generous (a finger on one is never nearer a point on the other) and what
sets how thick the lane can be drawn: `LANE` in `BoltTrace.tsx` and the `stroke-width` in `index.css`
are the same number, because `LANE` also cuts the mask below. The lit part of the bolt is four layers on
one path, all keyed to how far the finger has got (`pathLength=100`, so every dash is a percentage): a
blurred `.bolt-glow` for the light it throws, the `.bolt-trail` itself, and `.bolt-current` pulses
falling down the inside, clipped to the drawn part by a mask cut from the same dash. A blurred filter
*inside* that mask leaks its own rectangular filter region in Chrome, so the current's softness is a
second wider pass at low opacity instead. The head the finger steers is a white core in a blurred
`.bolt-halo`, and before anyone touches it a `.bolt-hint` spark falls down the empty lane to say which
way it goes. When it closes, the pad pops, the lane goes white-hot and cools back to green, the current
speeds up, a white spark runs the length of it, a ring is thrown off the tail and a green flare washes
the screen, which is also what hides the reload's blank frame. The flare opens from the
tail of the bolt rather than the middle of the screen, so it carries on from where the finger stopped:
`BoltTrace` hands its last point to `onComplete` as a percentage of the viewport (through the same
matrix that puts the finger in the bolt's coordinates, measured before the charge pops the pad) and
`UpdateScreen` sets it as `--flare-x` / `--flare-y`, which `.update-flare` uses for both the gradient's
centre and its `transform-origin`. The plain button at the foot of the screen
is the same update for anyone who would rather not draw, the button equivalent every drag here has.
Both run `applyUpdate`, which is a hard refresh: it listens for `controllerchange` itself, empties the
Cache Storage (the precache an ordinary reload would be served from, kept when the browser says it is
offline) and reloads, with a 3 s timer so it still refreshes when no worker claims the page. That listener is deliberate: workbox-window only calls a controller change an update when a
worker already controlled the page at registration, false on a first visit, and `clientsClaim: true`
in the worker is what makes the new worker take that page over at all. An installed app can stay open
for days, so the hook also asks the browser for a new worker every hour and when the app comes back to
the foreground. On the server, everything outside `/assets` keeps its name across builds (the shell,
`sw.js`, the manifest, the icons) and `mount_frontend` in `main.py` serves all of it `no-cache`, so a
phone always learns about a new build; `tests/test_frontend.py` pins the headers. In `npm run dev` the
virtual register module is a stub and no worker runs; index.html carries the Apple meta tags the
manifest cannot express (`apple-touch-icon`, standalone mode, the app title).

**Forcing old pages onto a new build** (`lib/forceUpdate.ts`, `src/sw/force-update-sw.js`). A build waits for
its quiet moment, which an old page may never give it: one from before the quiet take only shows a toast, and an
installed app on a phone is never really closed, so the waiting worker never gets its turn. So every build carries
`FORCE_UPDATE_EPOCH`. vite.config.ts emits the worker script with the epoch put in front (`self.KARPUL_FORCE_EPOCH`)
and imports it into `sw.js` as `force-update-sw.js?epoch=<n>`, so raising it always changes the worker. While
installing, the new worker posts `karpul:epoch?` to every window and waits up to 4 s; `startServiceWorker` answers
with the page's epoch (`answerEpoch`, listening before it registers, with `startMessages`). A window that answers
lower, or not at all (every page from before this existed, and a page frozen in the background), makes the update
forced: the worker skips waiting, keeps that decision in a cache of its own (it can be stopped between install and
activate), and once active claims the windows and `navigate`s each to its own address, which reloads it onto the
new build with what was on screen kept (`lib/keep.ts`). When every window answers the current epoch, nothing
changes and the build waits as before. The first worker of a browser is never forced. **Raise the epoch by one**
in a release that must reach every open copy at once, such as a server change an older page cannot work with;
leave it alone otherwise, because a forced update reloads under the user's fingers. Tests: `src/sw/forceUpdateSw.test.ts`
runs the script in a fake worker scope.

**Your coming rides with no signal** (`lib/offline.ts`, `components/OfflineCard.tsx`). The worker opens the shell
offline, but the board is the API's and the API is never cached, so the board used to open empty in a garage. Now each
successful load writes the rides you drive or sit in to localStorage (`karpul.offline.<account id>`), cut down to what
is needed at a pickup point (`OfflineRide`: when, from where to where, the car, who drives and their number, where you
get in, who else is in the car). It is merged by range (`mergeSnapshot`): a load of some days replaces what was known of
those days and leaves the rest, days gone by are dropped, and `App` also fetches the next `OFFLINE_DAYS` (14) once on
start, so Monday's ride is there on a Sunday. Only a list the server just gave is remembered (`Board.fresh`), never one
left on screen by a load that failed. When a load gets no answer at all (`Board.offline`, an `isNetworkError`, after
`loadOnce`'s retries) and there is a copy, `OfflineCard` sits on top of the board: *No connection*, how old the copy is,
the next three rides, *Call* the driver and *Try again*; the load error's toast is left out then, since the card says
it. The first load that answers takes the card away. It is read-only on purpose: nothing is queued to send later. The
copy carries colleagues' names and numbers, so it belongs to one account and `clearSession` (signing out, a dead token)
removes every account's. On a phone an open ride is a screen over the board and covers the card; the ride on it is
what was last loaded. Tests: `offline.test.ts`, `e2e/onday.spec.ts` (the network switched off under a loaded board).
