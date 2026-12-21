# Push notifications, calendars, sharing and the figures

Moved out of CLAUDE.md, which keeps a one-line pointer here. These are the
feature notes for working on this part of Karpul: the rules, where they live
and why. Keep them in step with the code like CLAUDE.md itself.

**Push notifications.** `app/webpush.py` does RFC 8291 encryption and VAPID (RFC 8292) on the
`cryptography` package rather than pywebpush, whose `http-ece` dependency does not build on a
Debian-patched setuptools; `tests/test_push.py` holds it to the RFC test vector. `app/push.py`
keeps one `PushSubscription` per endpoint under the normalised name and the app language (one
language per person: subscribing sets it on every browser of theirs, and the app files the subscription
again whenever its language is switched, so a phone subscribed in English does not keep writing English
to someone who reads Serbian), and
`notify()` collects the targets inside the request and sends from a small thread pool
(`deliver`, `forget` for 404/410 endpoints; tests replace both). The kinds in `URGENT` (a seat taken away, a ride or bus gone, a car blocked) go with `Urgency: high`, the rest `normal`: an Android phone in Doze holds a normal push back until its next maintenance window, and a passenger taken out of the car once heard of it after the trains had gone. `notify` marks the message (`urgent`) and `deliver` takes the mark off before encrypting. It is all off until
`KARPUL_VAPID_PRIVATE_KEY` is set (`python -m app.vapid` prints one), read per request like the
admin password. Pushes are addressed by account (`notify(session, user_ids, ...)`;
a seat with no account is skipped). Who is told: the driver when someone gets in or out on their own, a passenger
when the driver takes them out (the *are you sure?* first asks `GET /api/rides/{id}/bookings/{bid}/reachable` and, when no browser of theirs has notifications on, says that Karpul cannot tell them and the one taking the seat away should), the passengers when the ride moves (date, times or route, not a
note) or is removed, the first in line when a seat frees up, the car when someone writes in its
thread, the passengers when the driver is running late, the driver when a passenger says they are at the pickup point (`passenger_here`), a passenger the driver marked as not having turned up (`no_show`), the drivers who drive that way when someone
asks for a ride, a requester when a driver answers, and everyone in the car before departure (`app/reminders.py`,
a minute-by-minute task started in the lifespan): **each person picks the lead**, 15, 30 or 60
minutes (`User.remind_before`, `LEAD_CHOICES`, in `GET/PUT /api/push/preferences` as
`remind_before`, the segmented control under the reminders row in `NotificationsSheet`), so one
ride's reminders go out at different minutes; `ReminderSent` is who has had theirs and
`Ride.reminder_sent` is set once everyone has or the ride has left. The
browser side is `lib/push.ts` plus `public/push-sw.js`, which Workbox pulls into `sw.js`
through `importScripts`; every sign-in re-files the browser's subscription under the account (`resubscribePush` in `App.tsx`). Each `kind` belongs to one of `CATEGORIES` in `app/push.py`
(seats, changes, reminders, messages, requests, bus, approvals, cars; the bus's kinds, and a colleague's trip by train, are in [buses.md](buses.md)); a person switches categories off per account
(`User.push_muted`, `GET/PUT /api/push/preferences`) and `notify` skips them. `NotificationsSheet` is the
notification centre: the push switch on its own card, a row per category, and *New version notice* for this
device (`useUpdateNotices` / `setUpdateNotices` in `lib/pwa.ts`, `karpul.updateNotices`, off unless turned on): off, the update
toast and its bolt never show and a waiting build is taken only in the first seconds after the app opens
(`takeQuietly`: the page reloads only once the new worker has taken it, never on a timer, at most once per
10 minutes in a tab, because an iOS app woken from a long sleep can keep its worker waiting and a timed
reload found it still waiting and reloaded again every few seconds).

**Finding out why nothing arrives.** On a phone or a computer (a computer too since a colleague who only opens Karpul at their desk found out about a lost seat hours late) whose push is merely off (supported, a server
key, not blocked, no subscription), `PushCard` sits above the board with the switch behind one button; the install
card goes first, the card steps aside while the Notifications sheet is open, and *Not now* keeps it away for 30 days
in that browser (`karpul.pushHint`). Admins get a *Test* section at the foot of `NotificationsSheet`: what this
browser says (permission, service worker, subscribed) and *Send me a test*, `POST /api/push/test`, which sends at
once, in the request, to every browser of the admin's own account (mutes do not apply) and returns each push
service's answer; a 404/410 endpoint is deleted there and then. "Handed over" with nothing on screen means the
phone's own settings are holding it back.

**Calendar, sharing, figures.** `app/calendar.py` writes floating local times (no zone) for one
ride (`/api/rides/{id}/calendar.ics`, signed in; the app fetches it and hands it over as a
download) and for a person's feed (`/api/calendar/{token}.ics`, a week back to a year ahead).
A calendar app cannot sign in, so `User.calendar_token` in the address is the credential;
*Your rides* shows it and `POST /api/auth/me/calendar-token` rotates it.
A shared car approved past the share (`ride_approved`) is a push that cannot be muted, names the car in its body and
opens `/ride/{id}?mail=1`: the mail to the office (docs/features/shared-cars.md, *Which mails went out*).
`/ride/{id}` is the shell with Open Graph tags spliced before `</head>` (`ride_preview_tags` in
`main.py`); the app reads the path on load, opens the ride and `replaceState`s to `/`. A named ride's
preview leads with the name; a private ride's says only that it is one, since the page answers anyone who
holds the link (the app itself then tells a non-guest the ride is gone: for them it is a 404). **A copied link carries the ride's key**, `/ride/{id}?k={share_key}` (`services.share_key`,
`RideRead.share_key`, `lib/share.ts`): SQLite hands a removed ride's id to the next ride added, and a chat app
keeps the preview it once fetched for an address, so an id alone came to show another ride's preview. The
key's first six characters are the ride (id and `created_at`): a link whose key says another ride gets no
preview and the app says the ride is gone (`same_ride`, `sameRide`). The rest follows what the preview says,
so a link copied after an edit is a new address and gets a fresh preview. A bare `/ride/{id}` (a
notification's) still opens and previews. It is not a secret and guards nothing.
`person_stats` and `corporate_usage` in `services.py` are the *Your rides* and admin *Usage*
figures: "km shared" is the one-way distance of every ride the person was in, a floor not a
claim, and a car's use rate is days out over the working days in the window plus the weekend days it went out (so never past 100%). **Off the road**: `services.impact` turns rides into the car km a seat saved (each passenger is one car at home for the one-way distance) and, at `CO2_KG_PER_KM` (0.17) and `FUEL_L_PER_KM` (0.07), the CO₂ and fuel; with a person it is half of each trip (driver and passenger share it) so everyone's adds up to the team's, which `corporate_usage` carries as `team` (every car, own ones too) for *Usage*. On screen (`MyRides`, the `.mr-*` styles): the name wears a title earned from the all-time figures (`rideRank` in `lib/rideRank.ts`: *Still in the garage*, *Professional passenger*, *Solo pilot*, *Team chauffeur*, *Part driver, part passenger*, and *A bus line of one* from `BUS_FROM` people carried) over a strip of road a car drives in on once; this month and all time share one switch and four tiles whose numbers count up (`CountUp`), a figure at nothing going grey and a period with nothing at all saying so in a sentence instead of four zeros (`quiet`); *Off the road* leads with the car km and puts them as drives between the offices (`officeRuns`, 90 km each), or says in one line that nothing is saved yet.
