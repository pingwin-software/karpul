# The screen: design system, motion, theme, layout

Moved out of CLAUDE.md, which keeps a one-line pointer here. These are the
feature notes for working on this part of Karpul: the rules, where they live
and why. Keep them in step with the code like CLAUDE.md itself.

**The idea.** One question per screen. A row says four things (when, the way, who drives, how it
stands for you) and everything else about a ride is one tap in. The look follows Apple's
conventions (large titles, inset grouped lists, capsule controls, sheets, one floating tab bar) in
Karpul's own green; Karpul keeps its name, mark and colour. The owner asked for exactly this: a
system that reads as Apple's, far less on screen at once, and icons from a proper set.

**Styling.** The frontend is Tailwind v4 (via `@tailwindcss/vite`) plus a hand-written design
system in `src/index.css` (one stylesheet in parts: it `@import`s `src/styles/*.css`: tokens,
controls, layout, grouped, board, plan, admin-log, ride, people, sheets, feedback, fleet, extras,
themes, Tailwind inlining them at build; the media blocks, phones, wide screens, dark and hover,
are in the last two and must stay last). The tokens (`styles/tokens.css`, the dark ones in
`themes.css`):

- **Colour.** iOS's grouped greys: the ground `--bg` (#f2f2f7, black in the dark), a cell
  `--surface` (white, #1c1c1e), the labels `--text` and `--muted`, hairlines `--border`. One tint,
  Karpul's green (`--green`), for "selected / go"; red (`--red`, Apple's accessible one, so it
  carries small text) only for removal. `--fill` / `--fill-strong` are the grey wash that fills a
  control (a field, a switch's track, a quiet button) on a cell and on the ground alike.
  **A sheet is the grouped ground too**: `.panel` (`styles/sheets.css`) re-points `--bg`,
  `--surface` and `--surface-2` at `--sheet`, `--sheet-cell` and `--sheet-inset` (the grey ground,
  a white cell, the well inside a cell; one step lighter each in the dark), so a card, a group or
  a table in any sheet, the admins' included, is a borderless white cell with nothing restyled per
  sheet. A field's ground is `--field`: white on a sheet's ground, back to `--fill` inside a cell
  (`.card`, `.group`, `.switch-group`, `.route`). A box inside a sheet takes its edge from its
  ground, never from a stroke; an *add* row (`.add-row`) is a tinted row, not a dashed outline.
- **No elevation at rest.** A cell is a white shape on the grey ground: no stroke and no shadow
  (`--shadow` and `--shadow-card` are `none`). Only what floats over the page casts
  (`--shadow-pop`: a popover, a sheet, the tab bar), and a card under a mouse (`--shadow-hover`).
- **Shapes.** Cells 22px (`--radius`), controls 12px (`--radius-sm`), sheets and dialogs 30px
  (`--radius-lg`); buttons, chips, tags, the segmented control and the stepper are capsules
  (`--radius-pill`).
- **Type.** The system font where it is San Francisco (`-apple-system`: Apple's devices; Apple
  does not license it for shipping anywhere else), the bundled Inter (`@fontsource/inter`, in
  `main.tsx`, because the app ships as one self-hosted container) on every other system. The root
  is 16px with a slight negative tracking; a title is 700 and tighter.
- **Controls** (`styles/controls.css`). A field is filled (`--fill`), with no stroke until it has
  the focus (a tint edge and a soft ring); the custom pickers and the route box follow it. The
  search box is one component everywhere (`components/SearchField.tsx`, `.sfield`): a capsule with
  the glass at its head, which turns into a spinning ring in the same spot while the server is
  asked, and a round clear button at its end that keeps the focus; Escape empties it before it
  closes anything. A search over people (`PassengerPicker`, the admin's `DriverPicker`) loads
  nobody until two letters are typed (`lib/usePeopleSearch.ts`, `GET /api/people?q=`): it waits
  for the typing to rest, drops the answer to an older query, keeps the last names dimmed while
  the next come, shows what was typed in bold in each name, and in `PassengerPicker` one highlight
  glides between the names with the arrows. A place field (`PlaceInput`) borrows the same parts:
  the ring at its end while the server is asked, the clear button while it has the focus, bold
  matches, Escape for the list first; as the map picker's own search (`search`) it is the
  capsule itself, lifted off the map. The
  switch is iOS's: a capsule track that turns green (`--switch-on`) under a white knob. The
  segmented control (`SegThumb`, `components/Segmented.tsx`) is a grey capsule with the picked
  choice on a white thumb, one element that slides; with more choices than fit side by side in a
  sheet (the four tabs of an admin's *Shared cars*) it is `.seg-stack`, the icon over its label
  (`.seg-label`) in equal columns, so the last one never runs out of the capsule. Buttons come in three levels and a screen has
  one filled one: `.btn-primary` (the tint, white ink), `.btn` (a grey capsule in the tint's ink),
  `.link` (plain tint text); `.soft-action` is a tinted capsule for the few things a card invites
  you to do. A press darkens and gives a little (`scale(0.98)`).
- **Grouped lists** (`styles/grouped.css`). `.group` is iOS's inset grouped list: a white cell
  with `.group-row`s in it and a hairline between them that starts where the row's text does
  (`--group-inset`). A row is a button with a leading mark or time, its text (`.group-text`: a
  title over a quiet line) and what trails (a state, a count, `.group-chevron`). `.tile` is a
  row's mark on a coloured tile, as iOS's settings draw them. The rides ahead, the *You* tab, the
  *New ride* sheet and a ride's people all sit in these.

The semantic class names (`.card`, `.group`, `.pax-row`, `.panel`, `.btn`, …) are the contract the
components render against. On a phone the layout is one 600px column. From 1024px
(`lib/useWide.ts`, the *Wide screens* block in `themes.css`) it is a desktop app that fills the
window: the page never scrolls; the menu is docked down the left edge (`Dock` in `Sidebar.tsx`),
and each view is two full-height panes (`.split`) that scroll on their own (`data-scroll-pane`).
Two media blocks carry the phone layout: `max-width: 600px` (sheets become true bottom sheets) and
`pointer: coarse` (44px targets, hover choreography switched off). `lib/useCoarsePointer.ts`
exposes the same query to components that need to change their wording.

**Icons.** Glyphs from Ionicons (MIT), the open set drawn to sit beside iOS; Apple's own SF
Symbols may not be used outside Apple's platforms. The app does not load the package at run time:
`scripts/gen-icons.mjs` (from `frontend/`, needs the `ionicons` dev dependency) writes
`src/components/ionicons.gen.ts` with the inner SVG of only the glyphs named in it, and
`components/icons.tsx` maps the names the components use (`PlusIcon`, `PhoneIcon`, …, the
contract) to glyphs through `icon('name')` and draws them in `currentColor` (`Glyph`). To use
another glyph: add its name to the script, run it, map it. An outline glyph's line is a class
(`.ion-line`) driven by `--ion-line`, so a small icon gets a heavier line and `weight="bold"`
still means something. `components/NavIcon.tsx` pairs each navigation mark's outline glyph with
its filled twin (`regular` for the dock, `filled` for the tab bar and the tiles). **Icons
navigate, words act**: icons are for the tab bar, the corners of a screen and the rows of a list;
a button says what it does in words.

**The mark.** The app's own mark (the dock's head, the sign-in card, the favicon and the
installed-app icons) is a car, side-on, whose back half turns into a thunderbolt: one thick white
line on a tile that runs from mint to forest green. `public/favicon.svg` is the source, split by
`<!-- tile -->` / `<!-- mark -->` comments that `scripts/render-icons.mjs` uses to derive the PNGs
(`pwa-192`/`pwa-512` with rounded transparent corners, `pwa-maskable-512` full-bleed with the mark
scaled into the platform's safe zone, `apple-touch-icon` full-bleed and opaque), and
`components/Logo.tsx` repeats the same drawing inline (its gradient ids per instance, through
`useId`). Change the mark in all three places.

**Cars.** A car the board knows gets a picture instead of the generic icon: a flat side view,
facing left, all models to one scale. `lib/carShapes.ts` holds each model as numbers (length,
height, wheelbase, a dozen points of its roofline, in millimetres) and `carShape()` turns them
into paths; `components/CarArt.tsx` draws them (`CarArt`, and `CarGlyph`, which falls back to the
make's logo and then to `CarIcon`): one paint, a darker band along the sill, slate glass, plain
wheels, no gradients, so a car sits in a row the way an icon does, in light and dark alike. The
drawings are generated, not traced, so they carry no licence; the dimensions are approximate.
`lib/carModels.ts` decides which model a car name is (`carModel`: "Mazda 6e (BG-123-XY)", "grey
Octavia"; seventeen models, the longer number first so 3008 is not read as 308) and what colour it
speaks of (`carPaint`: colour words in English and Serbian, any ending, from one small palette;
with none, the model's own paint). **A new car** is an entry in `SPECS` and a pattern in `MODELS`;
`carShapes.test.ts` checks every drawing stays inside its box. **On a ride's own screen the car moves**
(`CarArt`'s `motion`, the `.car-*` keyframes in `styles/extras.css`): a ride still ahead has it idling
(`idle`: the body trembles on its wheels and the exhaust puffs, `.car-art-fuel`; an electric car only hums,
`model.electric`), a ride already gone has it drive in once, brake with the nose dipping and settle
(`arrive`, keyed so it plays when a ride turns past). Only a moving car's wheels get spokes. The base styles
are the car at rest, which reduced motion shows. `carPowertrain()` in the same file
says whether a name is *electric*, a *hybrid*, *diesel* or *petrol* (explicit words and engine
badges first, hybrid before electric before diesel before petrol so "plug-in hybrid electric" is a
hybrid; then models sold only one way) and `PowertrainMark` draws it as a 12px glyph *after the
car's name* (`.pt-mark`), deliberately not on the picture. The driver card spells it out as
"Electric" / "Hybrid" / "Diesel" / "Petrol" beside *Shared car* / *Own car* under the car's name.
Below that, `carBrand()` recognises a *make* from the name (make words and the models people write
instead of one; words that are also plain English, like "Seat" or "Focus", must be capitalised to
count) and `BrandLogo` / `CarGlyph` show its mark from the `simple-icons` package in
`currentColor`. Only the brands listed in `LOGOS` are bundled (named imports tree-shake);
Mercedes, Land Rover, Jaguar, Alfa Romeo and Lexus are not in that package, so they keep the
generic icon. Avatars (`components/Avatar.tsx`) derive a stable pastel from the name.

**Motion.** Things go back the way they came: a view slides in 40px from its side after the one it
replaces has slid out the other way (`components/SlideSwitch.tsx`: the keyed content's wrapper
hands its DOM to the host as it unmounts, and a `cloneNode` snapshot laid over the host plays
`.swap-leave-*` while the real content is long gone, so nothing in it runs or fetches again; the
entering `.swap-*` is marked `data-after` and holds, invisible, for the snapshot's `--swap-out`
(100ms) before its own step, so the two are never on screen together), a flyout comes 10px out of
its anchor, a dialog grows a little out of the middle as it fades in, a toast rises 16px, on
curves that decelerate in and accelerate out (`--ease-out`, `--ease-in`; the one overshoot is
`--ease-bounce`, on the update screen's bolt only: the tab bar's pill glides on `--ease-glide` and
stops, with no stretch and no pop). What crosses the whole screen (a phone's sheet rising, a ride's
page, the drawer) runs longer on `--ease-sheet`, iOS's sheet curve, because `--ease-out` spends its
way in the first frames and reads as a jump over that distance. Otherwise short durations
(`--dur-fast` 150ms, `--dur-normal` 200ms, `--dur-gentle` 250ms, hover 100ms). The keyframes are
in the *Motion* and *Sheets & dialogs* sections of the stylesheets, the two hooks in
`lib/motion.ts`. `useSlideDir(value, rank)` says which side freshly keyed content enters from (a
higher rank enters from the right, a lower one from the left, NaN means no slide) and `App.tsx`
wraps the view (Rides sits left of Cars, Cars left of You) in `SlideSwitch`.
`useClosing(onClose)` lets `Sheet`, `RidePage` and `ConfirmDialog` play their exit before the
parent unmounts them: every close from inside the overlay goes through `requestClose`, which adds
`backdrop-closing`, and `onClose` runs on the panel's `animationend` (with a fallback timeout); a
parent that unmounts the overlay itself, after a save, still closes on the spot. Sheets rise from
the bottom edge on a phone and pop up on a desktop, confirmations grow out of the middle and
popovers come out of their anchor (`Popover` sets `transform-origin` and measures itself with
`offsetWidth`, which a transform does not change), the toast and *New ride* spring in (*New ride*
also contracts while pressed and springs back on release; the pressed state comes from pointer and
key events, not `:active`, which phones apply late and Chrome holds on after the finger lifts), a
ride opened on a phone comes in from the right as a screen of its own and goes back the same way
(`.ride-page`, below), a passenger who just got in grows into the car's list as a grid row from
`0fr` (`.pax-slot-new`, `useArrivals` in `lib/motion.ts`: not on first render, not your own row),
and the tab bar's grey pill and the segmented control's thumb move one marker element instead of
recolouring buttons. Reduced motion collapses every duration, so the exits still fire
`animationend`.

**Under a mouse** (`lib/hover.ts`, the *Hover* blocks in `styles/themes.css` and
`styles/plan.css`, all behind `(hover: hover) and (pointer: fine)`; a finger sees none of it, and
the handlers ignore every pointer but a mouse). A ride answers the pointer, and everything that
moves does so by transform and opacity on one curve with a soft start and no overshoot
(`--ease-glide`), so no row is laid out again and no line of text wraps or bounces:
- **The list's highlight glides.** Each day's list has one marker (`.session-glide`, a grey capsule
  in `--row-hover`) that `glide()` moves to the row under the pointer (`data-hot`, `--glide-y`,
  `--glide-h`); it fades in where it is needed, glides between rows and fades where it stands. The
  open row keeps its green. Nothing runs off `:hover`, so the marker and its row cannot disagree.
- **The way plays out.** The destination moves over, a dashed road is drawn from the arrow's place
  and the shared Mazda's outline (a CSS mask) drives it; the arrow never leaves its slot
  (`.session-way`).
- **Who is in the car.** The word that trails gives way to the passengers' faces and the free
  seats as rings (`.session-crew`, `crewDiscs`: at most four discs, people who do not fit as `+n`,
  free seats that do not fit as one ring with their count). Only rendered for a fine pointer.
- **Only as far as the row has room.** `fitRow` measures a row just before it turns hot and
  `rowRoom` decides: the faces show when no text runs under them (`data-peek`), and the route
  stretches by what is left, 16 to 34px (`data-way`, `--way`), or not at all, in which case the
  arrow nudges as it used to. A wrapped route and a named ride do not stretch. On a 1280px window
  a long place name leaves no room, and that row only gets the highlight and the faces.
- **Your next ride leans** (`tilt()` on `.next-ride`): up to 3 and 4 degrees toward the pointer,
  a soft light under it and the time a few pixels above the rest. The card is moved a part of the
  way to the pointer every frame (`--tx`, `--ty`, `--gx`, `--gy`, `--lit`), so it never snaps, and
  at rest it carries no transform. Reduced motion gets no tilt.

**Holiday decorations** (`lib/holiday.ts`, `components/holiday/`, `styles/holiday.css`): from 24 December
through 14 January by the device's clock, a Santa hat on `Logo` (not when it is `plain`: the bus
provider's page, the update toast), lights along the top of the app, snow behind the sign-in card and one
flurry per page load. No snow under reduced motion. The switch (`karpul.holiday`) is under *Settings* in
season only: `HolidaySwitch` in the dock, `HolidayRow` on the *You* tab.

**Theme.** Light, dark or the system's choice: `lib/theme.ts` is an external store like the
locale, remembered as `karpul.theme`, and puts the choice on the root as `data-theme` and what is
on screen as `data-resolved` (and the browser chrome's colour, `LIGHT_BAR` / `DARK_BAR`, the
ground's own). The dark tokens live under both `:root[data-theme='dark']` and the
`prefers-color-scheme` media query (so a dark phone never paints light before the script runs);
the rules that were never tokens (the pastel avatars, the toast, the error text, the dark ink on
the bright dark-theme green) key off `data-resolved`. The switch (`ThemeSwitch`) sits above the
language switch in the dock's *Settings* card; on the *You* tab both are rows of the *Settings*
list that say how they stand and open their answers as a menu (`ChoiceRow` in `Sidebar.tsx`).

**Screen structure: two places.** The views are `View` in `lib/selection.ts`, remembered in
`localStorage` (`karpul.view`):

- **Rides** (`upcoming`, the default). `Upcoming` (`components/Upcoming.tsx`): every ride from
  today for the next `UPCOMING_DAYS` (90; the API caps a range at 92). On top, **your next ride**
  as a card in the tint (`components/NextRide.tsx`, picked by `nextRide()` in `lib/nextRide.ts`:
  the first ride you drive or sit in that is not over; today's counts until it is back): when,
  the way, one line on who drives and where you get in, and on the day, from half an hour before
  it leaves, a passenger's one button, *I'm at the pickup point*. Under it a search field and one
  filter button (a menu: *All*, *Free seats*, *My rides*, *I'm in*; state local to `Upcoming`),
  then a sticky heading per day and a `.group` under it, one row per ride: the time, the way over
  who drives, and one trailing word (*Driving*, *You're in*, *Full*, or the free seats). What
  needs someone (a driver, an approval, an answer) is a single amber line under the driver. The
  return time, the car and the stops are on the ride's own screen. A row's `aria-label` still
  reads the driver and the car, which is what the end-to-end tests match.
- **You** (`you`, a phone's second tab). `YouPage` in `components/Sidebar.tsx`: your account on
  top, then grouped lists of everything that is not about one ride: *Your rides* (`MyRides`),
  *Car status* (`SharedCars`: how they stand; an admin has it as *Shared cars* under *Manage*, the pool on the same
  cards and the *Usage* tab), every row's mark on a coloured tile (`Item.tile`), the *Shared car guide* (`CarGuide`), *Manage* for admins (approvals, the
  garage list, people, places, every ride, the log), *Settings* (*Notifications*, whose row says *On* or, in amber, *Off* for this browser (`Item.value`, the `usePush` state; every `usePush` looks again when one of them switches, `karpul:push-changed`), and an amber dot on the folded *Settings* card of the `Dock` while they are off, *Install the
  app* while the browser can, the theme and the language) and *Help* (*How to use Karpul*,
  *What's new*, *Take the tour*, *Contact support*, *Report a bug or send feedback*). It used to
  be a drawer behind a ☰, where half of it went unfound. On a wide screen the same menu is the
  `Dock`, with the list beside it; `View` `you` then shows
  the list (`page` in `App.tsx`). Something waiting for an admin is a dot on the *You* tab and a
  count on its item.

The phone's tab bar (`.tabbar` in `App.tsx`, a radio group named *View*) is a capsule floating
over the board on a blurred material, the one translucent surface in the app; the picked tab is in
the tint on a grey pill (`.tab-glider`) that glides to it. **New ride** (`NewRideFab`, a green
circle with a plus, its name only its label) floats beside it in `.bottom-bar`; a wide screen has `NewRideButton`
at the head of the list. Either opens `NewRideSheet` (`components/AddRideButton.tsx`), which asks
the one question that matters first, who drives: *Shared car*, *My car* or *I need a seat*. People
who meant to book a shared car used to ask for a seat instead; three plainly worded rows end that.
The answer opens `RideForm` on that kind (`kind`), or the request form. It is deliberately the
only add control. The title at the top of a phone is a large title that scrolls away with the page
(`.topbar-title`); the live lamp sits beside it, shown only while the socket is connecting or down.

There was a third place, *Cars*, the shared cars' day as a timetable, a clock or a map. The owner
found it redundant beside the list, so it went (2026-12); when a car is free is said where it is
picked, in the ride form's list of cars ([shared-cars.md](shared-cars.md)). A ride outside the
list's days (a past one, from a shared link, the admin log or the garage list) opens all the same: `Board.away` in
`lib/useBoard.ts` keeps that one ride beside the loaded range, as live as the rest. *See that day* on a
seat notice scrolls the list to the day (`seekDay` in `Upcoming`).

**A ride.** On a phone a picked ride is a screen of its own in every view: `RidePage`
(`components/RidePage.tsx`), a fixed full-screen layer over the board (z-index 9: above the tab
bar, under every sheet's backdrop, so the card's own sheets and App's forms stack over it) with a
back chevron, the day and the time, and at its end the ride's own tools (*Edit* for whoever runs it
and the ⋯ menu, plain in the tint as a phone's navigation bar has them: `CarDetail` portals them
there through `RideBarSlot` in `lib/rideBar.ts`, so the head under the bar starts at the time), and
`CarDetail` in a body that scrolls on its own. It is open while `carSel` names a
loaded ride (`pageRide` in `App.tsx`, so a reload, a shared `/ride/{id}` link and a just-added
ride open it too), closes through `useClosing` and `useBackClose` (the phone's back), and the list
stays mounted underneath, so it comes back where it was scrolled. It is a sibling of App's forms,
so the overlays there are keyed by what they are (`page-<id>`, `edit-<id>`, `trip-<id>`): the
ride's screen and its edit form under the bare id were one key twice, and React left another
screen of the ride behind on every save (the walk in `e2e/smoke.spec.ts`). A wide screen keeps the pane
beside the list, with the day and the tools in the head itself. `CarDetail` reads top to bottom as
the decision does: the head (`.ride-head`: the time large beside the car's picture, the way, when it
returns, and one row of capsules of one height, your place in it in the tint (`.ride-chip`) and what
else is true of it grey (*Private*, *Awaiting approval*); *Edit* for whoever runs it and the ⋯ menu,
which also holds *Suggest another time*, *Share ride*, *Add to calendar*), then what the ride waits
on (`.ride-asks`: a change, an approval, a driver, the mail to the office, *Running late?*), then
**the people** (one `.group`: the driver with a call button, the passengers, and a dashed ring for
the free seats). Every row is an avatar, a name over where they get in, and one thing at the end:
the driver's cross on a passenger, and on your own row *Leave* as plain tint text on your name's
line (`.pax-leave`), so the place under it keeps the row's whole width, with a pencil after the
place to change it (`.pax-edit`, a 44px target round a 16px mark). Then the route's card
(`.driver-card`): the places (`TripRoute`), then what the route lets you do as rows that end the
card, a hairline, a mark, the words and a chevron (`.trip-row`: *Show on map*, *Edit the route* for
whoever runs it, a shared car's guide), a shared car's strip between them (`DriverCar`: an own car
is already drawn and named in the head, so it has none), the facts, then the odometer and the
thread. **The one thing your place in
the ride lets you do now is pinned to the foot** (`.ride-bar`, sticky in the scrolling pane):
*Get in this car* / *Switch to this car*, else *Wait for a seat*, else on the day *I'm at the
pickup point*. It asks where you get in after the tap (`PickupSheet`). *Leave* stays on your own
row.

**The shared car guide** (`components/CarGuide.tsx`) is two tabs. *Charging* is a card per step: the
picture across the top on the tint's pale ground, a numbered disc, a title and a few lines. *Mazda 6e* is a
`.group` whose titles are the short answers and unfold for the long ones (the how-to's grid row,
`.howto-body`). The pictures (`components/GuideArt.tsx`) are flat like the cars, one of which the first
picture borrows (`CarArt`): solid shapes in a palette of their own (`--ga-*` on `.guide-art`: paper, two
greys, the dark of a screen, lines), with the tint for the one thing the step is about. The how-to's
topics sit in one white cell the same way.

Every dialog is a `Sheet` (bottom sheet on a phone,
centred panel on a desktop), the one exception being `UpdateScreen`, which takes the whole screen
because the bolt you trace on it is the screen; destructive actions go through `ConfirmDialog` instead of
`window.confirm`. Every overlay (`Sheet`, `RidePage`, `ConfirmDialog`, `Popover`) calls
`useBackClose` (`lib/useBackClose.ts`), so a phone's back button closes the topmost one instead
of leaving the page: the first overlay to open pushes one history entry, the ones stacked on top
join an in-memory stack, back pops the top and re-pushes while any remain, and a close by any
other route pops the entry when it was the last, so back never lands on a dead entry. **The ride's day
is the most prominent field on the ride form** (`DayHero` in `DatePicker.tsx`, `styles/dayhero.css`, used for
the day and the day back): a tear-off calendar page in a card with *Today* / *Tomorrow* / *In N days*.
A tap unfolds the month under the card, in the form itself (`.dh-fold`, as iOS lays a date picker into
its list), not in a popover: on a phone a popover that tall flipped above the card and covered the form
up to its title. The sheet scrolls along with the month's lower edge as it unfolds, the month slides
whole the way you went (one layer, not a cascade of days), Escape or a second tap folds it away, and a
shared car's taken days are red in it. Picking a day folds the month, rolls the new date up into the page
and passes a thin band of light over the card. The owner asked for
it sleek and modern: one green, a long ease-out with no overshoot, nothing bouncing or confetti-like;
it all stops under reduced motion. **No native pickers or dropdowns**: `Select`, `DatePicker` and `TimePicker` are
custom controls (and `Menu` is the ⋯ menu) built on `Popover`, which portals to `<body>` and
positions itself against its anchor with `position: fixed`, so it is never clipped by a sheet's
scrolling body and flips above the anchor when what is on screen runs out (the visual viewport: a
phone's keyboard takes its share). The arithmetic is `placePopover` / `viewOf` in `lib/popover.ts`,
and it counts from a fixed mark of the popover's own (`.popover-origin`, at 0,0) rather than
assuming that `getBoundingClientRect()` and fixed boxes share a corner: with the keyboard up
WebKit (every browser on an iPhone) measures rects from what is on screen while a fixed box stays
with the layout viewport, which once left the list of places above its field by however far the
screen had jumped. Tests: `popover.test.ts`, `Popover.test.tsx`. `TimePicker` shows hour (00–23)
and minute columns and emits `HH:MM`. `App.tsx` resolves which row is open (`upcomingSelection`): only an explicit tap opens one on a
phone; a wide pane is never empty, so with nothing picked it shows your next ride, else the first.
**Wording:** the thing you add, edit, duplicate or remove is a *ride*; *car* is reserved for the
vehicle (the pool, "Shared car" / "Own car", "get in this car", "in this car"). The pool cars are
*shared cars* on screen (Serbian *zajednički auto*); the code and the API keep saying *corporate*
(`CarType.corporate`, `/api/cars/corporate`), and the charging card stays the *company card*.
