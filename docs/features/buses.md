# The bus

Moved out of CLAUDE.md, which keeps a one-line pointer here. These are the
feature notes for working on this part of Karpul: the rules, where they live
and why. Keep them in step with the code like CLAUDE.md itself.

**What it is.** Not every day has a car going, so the office also pays for a bus, run by an
outside company. Karpul keeps its timetable and its seats beside the cars (`app/buses.py`,
`routers/buses.py`, tables in `models.py`): a **provider** (`BusProvider`) is the company; a
**line** (`BusLine`) is one scheduled departure (a way, a time, the ISO weekdays it runs on as
digits in `days`, `"12345"` for Monday to Friday, the bus's `seats`, optional stops, arrival time,
name and note), and the way back is a line of its own; a **seat** (`BusSeat`, unique per line, day
and account) is one person on one line on one day; an **announcement** (`BusAnnouncement`) is the
provider's word. Admins keep providers and lines; a seat is always your own (nobody is put on a
bus by someone else, unlike a car); announcements come from the provider.

**The provider has no account.** An admin makes it a link, `/bus#<key>` (`POST
/api/buses/providers/{id}/link`). The key sits after the `#`, so it reaches no server log and no
proxy; only its SHA-256 is stored (`BusProvider.key_hash`, `issue_key`, the same `hash_token` a
session uses) and the link is shown once, when it is made, like a password reset link. A new link
stops the old one, and `DELETE .../link` turns it off. `App()` renders `ProviderDesk` for that
path before it looks for a session (`readProviderKey`), so the page works signed out and never
loads the board. It sends the key in `X-Provider-Key` on three routes, all open without a bearer
token: `GET /api/buses/provider` (its own lines, a head count per line and day for the next
`DESK_DAYS` 14 days, and its announcements; a count and never a name, `counts_read`), `POST
/api/buses/provider/announcements`, and `DELETE /api/buses/provider/announcements/{id}` for one of
its own. A wrong key is a 401 with its own wording and is counted per address
(`ratelimit.provider_key_attempts`, 20 in 15 minutes, then 429); announcements are throttled per
provider (`ratelimit.spend("bus_news", "provider:<id>")`, 20 an hour, the same budget an admin has
when passing one on).

**Announcements.** `kind` is `info`, `delay` or `cancelled`; `line_id` null means every line of
the provider; `day` null means no day in particular. The schema (`BusAnnouncementIn`) holds the
shape: a delay and a cancellation need a day, a delay needs `delay_minutes` (5 to 240), plain news
needs a text. `until` is the last day it is shown: its own day, or `NEWS_DAYS` (7) from when it
was posted. A `cancelled` one closes that day's seats (`is_cancelled`: taking one is a 409) but
takes nobody off the bus, so the list of who was coming survives a cancellation taken back.
`announce` pushes it: with a day, to whoever has a seat on that line (or any of the provider's
lines) that day; without one, to whoever had or has a seat there from `REGULAR_DAYS` (30) ago on
(`riders_to_tell`). An admin can post in a provider's name (`POST /api/buses/announcements` with
`provider_id`, *Announce* in `BusAdmin`): `by_provider` is false and `author` the admin, which the
card shows as "passed on by". Either side takes one back (`DELETE`).

**Seats.** `POST /api/buses/{line_id}/seats` with `{date}` takes yours, `DELETE
/api/buses/{line_id}/seats?date=` gives it up; both answer that line and day's riders
(`BusDayRead`). Refused: a day the line does not run (422), further ahead than `MAX_AHEAD_DAYS`
(92, 422), a departure that has left, a cancelled one, a second seat for the same person, a full
bus (409 each). Both are write routes (`WriteSessionDep`), so the count against `seats` is
serialised like a car's last seat. Deleting an account takes its seats (`forget_rider`, from
`routers/admin.delete_user`).

**The timetable.** Admin routes, each a line in the admin log (`bus_provider_added`, `..._edited`,
`..._removed`, `bus_link_issued`, `bus_link_revoked`, `bus_line_added`, `..._edited`, `..._removed`,
`bus_announced`, `bus_announcement_removed`): `GET /api/buses/admin` (every provider and every
line, retired ones too), providers `POST` / `PATCH` / `DELETE` (409 while it still has lines), lines
`POST` / `PATCH` / `DELETE`. A line's PATCH merges onto the stored line and validates through
`BusLineIn`, like a ride's. A bus cannot shrink under the people already on it (409 naming the
fullest day). Whoever holds a seat on a day the line stops running on (a weekday dropped,
`active` false, or the line removed) loses it and is pushed `bus_off`.

**Reading it.** `GET /api/buses?from&to` (any signed-in account, today to 92 days by default)
answers `BusBoardRead`: the active lines in timetable order with their provider's name and phone,
every (line, day) somebody has a seat on with who, and the announcements that still hold. Every
change publishes `buses.changed` to everyone (`events.buses_changed`), with no payload: the open
tabs fetch the buses again. On the frontend that is `lib/buses.ts`, an external store like the
seat notices (`loadBuses` on every connect, on the app coming back to the foreground and on the
event; `putBusDay` puts a seat's answer in place at once), plus the pure rules mirrored from the
backend (`runsOn`, `hasLeft`, `tripOf`, `tripsOn`, `mySeats`, `newsForMe`, `daysLabel`; tested in
`buses.test.ts`).

**On screen.** *New ride* has a fourth answer, *The bus*, while there is a line (and *Bus* sits
under *You* / in the dock): `BusSheet`, one day at a time (the next day a bus runs), the
provider's word about that day on top (`BusNote`), a card per departure with *Take a seat* or
*Give up seat*, who is on it as faces, and the dispatcher's number at the foot. A seat you hold is
a row among that day's rides in *Rides* (`Upcoming`'s `bus` prop, sorted in by time; it shows
*Cancelled* or the minutes late, and opens the bus on that day). `BusNews` puts the provider's
word about a bus you have a seat on above the board, one card at a time (a bus that is off first,
then one running late, then plain news), until *Got it*, per browser (`karpul.busNewsSeen.<id>`).
Admins get *Buses* under *Manage* (`BusAdmin`): providers, lines, the link, *Announce*, and what
is announced. `/buses?day=YYYY-MM-DD` (what a bus notification opens) shows the bus on that day
and tidies the URL, like `/ride/{id}`.

**Push.** Category `bus` (`app/push.py`): `bus_news`, `bus_delayed`, `bus_cancelled`, `bus_off`.
The last two are in `ALWAYS_SENT`: a bus that is not coming reaches you whatever is muted. The
title is in `push.TEXTS`; the second line (which bus, which day) is built in `buses.message` from
`buses.WORDS`, because every key of `push.TEXTS` has to be a kind (`tests/test_push.py`).
`push.notify_with` takes a function of the locale, so one announcement is worded once per
language.

**Tests.** `backend/tests/test_buses.py` (the board, seats and their refusals, the admin routes
and guards, the provider's key and its rotation, who is pushed what, the throttle, the socket
event), `frontend/src/lib/buses.test.ts`, and `frontend/e2e/bus.spec.ts` (an admin sets up a
provider and a line and makes the link; a colleague takes a seat from *New ride*; the provider's
page shows the head count and posts a notice the colleague sees live; a cancellation shows on the
colleague's row; a made-up key gets the dead-link line).
