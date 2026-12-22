# Rides: consent to changes, seats and queues, threads and requests, stops, the form

Moved out of CLAUDE.md, which keeps a one-line pointer here. These are the
feature notes for working on this part of Karpul: the rules, where they live
and why. Keep them in step with the code like CLAUDE.md itself.

**Changes wait for the passengers.** When the *driver* moves the day, a time, the start or the
destination (`CONSENT_FIELDS` in `app/ride_edits.py`) of a ride with passengers who have accounts, `update_ride`
checks the whole edit (`plan`, writes nothing), makes the rest at once (`apply_edit`) and holds those fields (with
the pins) in `Ride.proposal` (an `ADDED_COLUMNS` JSON column, `ProposalRead` in `RideRead`: `by`, `by_id`,
`fields`, `agreed`); the passengers are pushed `change_asked`. Each answers `POST .../proposal/agree` or
`/decline`; the last agree makes it through `settle` (held to the rules as they stand then, so a shared car
taken since is the usual 409), a decline drops it (`change_declined` to the driver), the last one waited on
leaving the car makes it too, and `DELETE .../proposal` withdraws it. An admin changing someone's ride makes it
at once and overtakes any ask. **A passenger may suggest another time**: `POST .../proposal/suggest`
(`TimeSuggestion`, departure and/or return) stores a proposal with `suggested: true` and the suggester already
agreed, pushed `time_suggested` to the driver; the driver (or an admin) accepting it through the same `agree`
turns it into the driver's ask to the others (`suggested_by` keeps who it came from) or makes it when nobody
else is left, declining tells the suggester. One ask at a time (409), and a suggestion goes with its suggester.
On screen: `ChangeAsk` in `CarDetail.tsx` (each field struck through and then as it would be, the answers for
whoever answers now, *Withdraw* for whoever asked), *Suggest another time* under the driver head for a passenger
(`SuggestTime`, a stacked `Sheet` with two `TimePicker`s), a *Change asked* tag on the Upcoming row, the form's
`consentHint` under the times, and the toast says the passengers were asked (`newlyAsked` in `App.tsx`). An
invalid merged edit is a 422 now, not a crash. Tests: `tests/test_consent.py`.

**One car a day.** Nobody sits in two cars on one day, or sits in one on a day they drive another (`services.ensure_free_seat_day`, `ensure_free_to_drive`; `seat_elsewhere` / `driving_elsewhere`): `join_ride` refuses the seat with a 409, whoever asks for it (yourself, the driver adding a colleague, a ride offered to your request), which is why *Switch to this car* leaves the other car first; `create_ride` refuses a ride on a day its driver has a seat in another car; and a ride does not move onto a day its driver or a passenger is taken on (`ride_edits.plan`). One driver driving two rides of their own the same day (there and back) is not this rule's business. Tests: `tests/test_one_seat_a_day.py`.

**Waiting list, thread, requests.** A full car has a queue (`WaitlistEntry`, `POST/DELETE
/api/rides/{id}/waitlist`): only for yourself, refused while seats are free. When a seat frees
up (someone leaves, the driver adds seats) `promote_waitlist` books the first in line who is
not already in a car that day and pushes `seat_freed`; getting a seat anywhere drops your
other queue places that day (`leave_waitlists_that_day`). Each ride has a thread
(`RideMessage`, `/api/rides/{id}/messages`): anyone signed in may write, the driver and
passengers are pushed, the author or the driver may delete. Messages are not in `RideRead`;
its `message_count` (counted in bulk by `board_extras`) changes and an open `RideThread`
refetches. Ride requests (`RideRequest`, `routers/requests.py`) are "I need a ride on day X
around T from A to B": answered by a driver creating a ride with `request_id` (the requester
gets a seat, `request_answered` push) or by the requester getting into any car that day;
deleting the answering ride reopens it. Live events `request.saved` / `request.deleted`. A new
request is pushed `request_made` to the drivers who drive that way (`drivers_for` in
`routers/requests.py`: a ride of theirs from `DRIVES_THAT_WAY_DAYS` (60) ago on, past or coming,
that ends where the request ends and starts or picks up where it starts; places compared as an
office under any of its names, else folded). **Losing a seat is never silent** (`app/notices.py`, table `SeatNotice`, `routers/notices.py`). A seat taken
out by someone else (`leave_ride`, not your own) writes a thread line (`RideMessage.removed_name`, an `ADDED_COLUMNS`
column; the app renders `thread.removed`, and it cannot be deleted, a 409) and pushes `taken_out` to the passenger,
naming whoever did it, and `guest_taken_out` to whoever had put them in (`Booking.added_by_id`, set when someone books
another person, nulled on account deletion), so an old seat by name with no account (new ones always have one) still has someone told.
`taken_out`, `guest_taken_out` and `ride_removed` are `push.ALWAYS_SENT`: muting *Seats* or *Changes* never silences
them. Because not everyone has push on, the same people get a `SeatNotice` (also for a coming ride removed through
`remove_rides`): `GET /api/notices` (unseen, today on), `POST /api/notices/{id}/seen`, and `notices.changed` over the
socket to that account only. On screen `SeatNotices` (above the board on a phone, floating top right on a wide
screen; `lib/notices.ts` is its external store, loaded with the photos) with *See that day* and *Got it*, and taking
someone else out of a car asks first (`onLeave` in `useRideActions`). Tests: `tests/test_seat_notices.py`.
**Running late**: on the ride's day the driver taps
*Running late?* 5, 10 or 15 min on the card (`.late-row` in `CarDetail`, shown until an hour after
departure); `POST /api/rides/{id}/late` (the driver only, the ride's day only) writes a thread line
with `RideMessage.late_minutes` (an `ADDED_COLUMNS` column; `body` is the English, the app renders
`thread.late` in the reader's language) and pushes `running_late` (category *changes*) to the
passengers. The ride's times do not change.
On screen: requests under each Upcoming day and under the day's cars in Week (`RequestList`,
"Offer a ride" opens `RideForm` with `request`), asked through `RequestForm`.

**More on a ride.** `Ride.stops` is the extra pickup points after the origin and `Ride.stops_before`
the ones before it (collected on the way to the start), each as one-per-line text (the API shows
lists; `stops_from_text` / `stops_to_text`, `all_stops` for both in route order, mirrored by
`allStops` in `lib/stops.ts`; at most `MAX_STOPS` (6) together, the origin and duplicates are
dropped, a place in both lists stays before the origin), and each `Booking.pickup` is `""` for the
origin or one stop verbatim (`pickup_or_422`; an edit that removes a stop moves its passengers back
to the origin with `drop_orphaned_pickups`). **New pickup points after the fact**: a passenger
getting in or moving (`BookingCreate` / `BookingUpdate` with `new_stop: {before, index}`) at a place
not on the route puts it there (`add_stop`; a place already on it is just that place, the
destination is a 422) and the driver is pushed `stop_added`; the driver or an admin adds one with
`POST /api/rides/{id}/stops`. The driver's switch `Ride.passengers_add_stops` (on by default, in
`RideUpdate` like `passengers_manage`; the ⋯ menu and the form's Advanced route) closes the route to
passengers' new places (a 403; picking a place already on it still works, and whoever runs the ride
may still add one for a passenger); off, the pickup sheet drops *Somewhere else…*. The waiting list takes a
new place too (`WaitlistJoin.new_stop`), but keeps it on the entry (`WaitlistEntry.new_stop_before`
/ `new_stop_index`) instead of the route: `promote_waitlist` puts it on the route with the seat
(and the driver is pushed `stop_added`), or seats them at the origin when the switch is off or the
route is full by then. On screen the place is asked after the tap on *Get in this car* or *Wait for a seat*
(`components/PickupSheet.tsx`: a row per place on the route, each taking the seat there, faces of who already
gets in there; a route that is only its start with the switch off asks nothing), and ends in *Somewhere else…*, which opens
`components/AddStop.tsx`: the full-screen `PlaceDialog` of the ride form's places, with `freeText` (a *Use
"<words>"* row, the place with no pin) and a `confirm` step after the pick that names the place and asks which
stretch of the route it is on (`stopSlots` in `lib/stops.ts`) above the submit button,
and the driver card has one link under the route for whoever runs the ride, *Edit the route*, which opens
`components/RouteEditor.tsx`: the whole route full screen, the same panel as `PlaceDialog`,
a row per place with who gets in there, a tap picks it again in `PlaceDialog` (a stop's `confirm` step also
takes where on the way, which is how one moves), × takes a stop off, and *Save route* is one `PATCH` of the
route and its pins (`onSaveRoute` in `App.tsx`; the foot says who `drop_orphaned_pickups` will move to the
start). On the card's route (`TripRoute`) each place where someone gets in carries their faces
(`.trip-who`, avatars close together but with no initials cut, yours ringed green and first, past three a *+N*; a pickup no longer on the
route counts as the start), so who gets in where reads without the passenger list. A ride with a
return draws one more, quieter row at the foot of the card's route, the start again with *Back
<time>* (`.trip-back`, after a dashed rule; no map link, the start has one). `distance_km` and `chip_in` are the driver's own words and only ever
shown or summed. `RideCreate.repeat_until` is not a column: `create_ride` writes one ride per
week (`weekly_dates`, at most `MAX_REPEAT_WEEKS`) under one `series_id`, all or nothing, and a
409 on a later week names the date in parentheses (the Serbian `apiError` regex knows that
suffix). `DELETE ?scope=following` removes the rest of the series.

**A new ride starts from your last one.** `User.prefill_rides` (an `ADDED_COLUMNS` column, on by default, in
`UserRead` and `PATCH /api/auth/me`) says whether `RideForm` starts a new ride (not an edit or a duplicate) as a
copy of `GET /api/rides/last` (the newest ride by id that the account drives, not one handed over with
`needs_driver`): car, seats, times, route, stops, pins and the Advanced settings, on the day picked, never the
date or a repeat; a request or a picked slot still wins for what they set, and a shared car since retired falls
back to the first in the pool. `App.tsx` fetches it on start and keeps it to the ride just created (not its way
back). The form's *Start from my last ride* switch fills the form in or empties it on the spot and saves the
choice to the account; off, the browser's remembered route (`karpul.lastRoute`) is not used either. Tests:
`tests/test_prefill.py`.

**A name, and private rides** (`Ride.name`, `Ride.is_private`, both `ADDED_COLUMNS`; `routers/guests.py`,
`components/GuestList.tsx`, `lib/guests.ts`). A ride may carry a **name** (one line, `MAX_RIDE_NAME` 60, in
`RideBase` and `RideUpdate`, no consent field): it is the ride's title in the list (`Upcoming`, the way moves
down beside the driver), on the next-ride card, on the ride's screen (`.ride-head-name`), in the share text,
the calendar's `SUMMARY` and the link's preview; a duplicate keeps it, a new ride started from your last one
does not. A **private ride** is for the people its driver let in, and **only they see it**. Own cars only: a
shared car is everyone's, so `RideBase` refuses `is_private` with a corporate car (422, on a PATCH that moves a
private ride into one too) and the form shows the switch for an own car alone.

*Who sees it* (`access.may_see`, `visible_to` for a list, `audience` for the socket): the driver, the driver's
**guest list** (`Guest`, `services.guest_ids` / `host_ids`), whoever is in the car or in its queue, and the
admins, who run every ride. To anyone else the ride does not exist: `GET /api/rides` leaves it out,
`get_ride_or_404(session, id, user)` answers 404 in the words of a ride that never was (so every route under
`/api/rides/{id}` does: the ride, its seats, queue, thread, calendar file), and the live socket sends its
`ride.created` / `ride.updated` / `ride.deleted` only to its audience. `events.ride_saved` remembers who was
last sent each private ride (`_shown`, in memory like the hub), so whoever stops seeing one (off the list, out
of the car, or the ride just went private) gets a `ride.deleted` for it and nobody else hears anything; a
removed ride's audience is asked before it is deleted (`ride_removal`, the admin's `Fallout`). **A new route
that takes a ride id passes `user` to `get_ride_or_404`**, or it leaks private rides. A private ride's pinned
places are not learned as suggestions (`geo.learn` is skipped), and its link's preview says only that it is a
private ride.

*Who gets in* (`access.may_enter`): the guests, and whoever runs the ride, so the driver (or an admin) still
puts anyone in by hand, which is the driver letting them in (that passenger then sees the ride while they have
the seat). A passenger holding the list (`passengers_manage`) adds only guests (the card hides *Add a
colleague* from them, `canAddOther`); the queue is guests only, and `drop_unlisted_waiters` clears it of the
others when a ride goes private or someone comes off the list (`promote_waitlist` calls it first). Seats
already taken stay: taking one away is the passenger list's job.

The list is one per driver, for every private ride they drive, so it is filled in once: `GET /api/guests` is
`{guests}`, `PUT` / `DELETE /api/guests/{id}` change it (an account, never yourself, `MAX_GUESTS` 50). Nobody
reads someone else's list, and a guest is not told whose lists they are on: what they get is the rides.
`guests.changed` goes only to the owner and that guest, whose board is fetched again (`useBoard`), which is
how a private ride turns up on it or goes. So the frontend has no rule of its own for a private ride: the board
only ever holds the ones meant for you, and they wear a lock (`LockIcon`, the *Private* tag). A deleted account
is off every list and its own goes with it (`guests.forget`; ids are handed on). Tests:
`tests/test_private_rides.py`, `CarDetail.test.tsx`, `e2e/private.spec.ts`.

**Guest groups** (`GuestGroup`, `GroupMember`, `Ride.guest_groups`, an `ADDED_COLUMNS` column). Beside the list
a driver keeps up to `MAX_GUEST_GROUPS` (10) named groups (the football lot, the neighbours), and says for each
private ride which of them it is for; someone may be in several, and need not be on the guest list.
`Ride.guest_groups` is the ids, comma-separated, `0` standing for the guest list itself: empty is the guest
list alone (every private ride from before groups, and what a ride gets when the form says nothing), `"-"` is
nobody. On the wire it is a list (`RideCreate` / `RideUpdate` / `RideRead.guest_groups`; `[]` on a ride that is
not private, and wiped when one stops being private). `services.ride_guest_ids(session, ride)` is who a ride is
for and replaces the bare guest list in `access.invited`, `audience` and `drop_unlisted_waiters`;
`services.invites(session, user_id)` is what one account is let into, asked once for the board
(`Invites.covers(ride)`, in `visible_to`). A group only counts while it is the driver's own (`check_groups` is a
422 on create and edit, and both lookups pair a group with its owner, because SQLite hands ids on), so an admin
editing someone's ride never sends the field and the ride keeps its own. `GET /api/guests` carries
`groups: [{id, name, members}]`; `POST /api/guests/groups`, `PATCH` / `DELETE /api/guests/groups/{id}` and
`PUT` / `DELETE /api/guests/groups/{id}/members/{user_id}` change them, each answering the whole list. Out of a
group is out of its rides' queues like off the list (`_settle`), a seat already taken stays; a deleted group
is struck from the driver's rides, and one that was for it alone is then for nobody, never for the guest list
by accident. On screen: the *Guest list* sheet has its lists as chips (*All guests*, the groups, *New group*),
one open at a time, and the ride form shows *Who it is for* under *Private ride* once the driver has a group
(`audienceSize` in `lib/guests.ts` counts the people picked, each once). Tests: `tests/test_guest_groups.py`.

**Adding a ride.** `RideForm` is one form at two depths, switched by the segmented control
stuck to the head of the sheet's body and remembered as `karpul.formMode` (*Simple* is the
default). Simple asks only what a ride cannot be made without: the car, the seats, the day and
its two clocks, and where from and to. Advanced reveals the rest *in place* rather than in a
tail, so nothing you have already filled in moves when you switch: the passenger-list switch
under the seats, the weekly repeat under the day, the pickup points inside the route, then
distance, chip-in and the note. Switching back to Simple hides those fields but keeps their
values and still submits them, so the foot of the simple form names the ones carrying a value
(`.form-extras`) and a tap on it goes to look; editing a ride that already has any of them opens
on Advanced for the same reason. Editing has no depth switch at all: an edit always shows the whole
form, and the sheet has no *Delete* (removing a ride is the card's ⋯, with the passenger switches in
the form only, not repeated in the ⋯). The two passenger switches (*Can add and remove each other*,
*Can add their own pickup points*) sit together under the seats as one `.switch-group`. The driver is a line that states who it is (`.form-driver`),
not a field, because `driver_name` can never change; it shows only when the driver is someone else
(an admin editing a colleague's ride), since your own name says nothing. The day, departure and return sit in one
`.when-grid` row: rides are same-day, so the return has a time and no date of its own, and
turning on *One way* removes the return clock instead of grey-ing it out and, on a new ride,
offers *Add the way back too*: a switch with its own day and departure that makes a second
one-way ride with the route reversed (`onSubmit(input, wayBack)`; `App.tsx` creates it after the
first and toasts its failure, the shared car's share included, rather than failing the form). The start, the stops
and the destination are one `.route` box with one focus ring and one `.route-tag` column, the
way `CarDetail` draws the same journey. Every boolean here is a switch (`.toggle`, and
`.switch-row` for one that is boxed on its own line with its explanation beside it).

**On the day: at the pickup point, and who did not turn up** (`routers/seats.py`, `lib/pickup.ts`). The passenger's
twin of *running late*. `POST /api/rides/{id}/bookings/{booking_id}/here` sets `Booking.here_at`: only the passenger,
for themself, only on the ride's day (409 otherwise); the driver is pushed `passenger_here` with the place (category
seats), `ratelimit.spend("here")` 6 an hour, a second tap is a no-op, and `DELETE` on the same path takes it back
without a push. The card shows *At the pickup point* under that passenger to the whole car while it is the ride's day;
the button itself appears from `HERE_BEFORE_MIN` (30) before departure (`canSayHere`; the card looks at the clock every
half minute on the day, `useClock`). Another pickup point for the seat, or another day or departure for the ride
(`apply_edit`), clears it. `PUT .../bookings/{booking_id}/no-show` `{no_show}` is whoever runs the ride (`may_run`)
saying, once the departure has passed (409 `This ride has not left yet`), that a passenger did not turn up, or taking
that back; the passenger is pushed `no_show` when marked, and an admin doing it on someone's ride is a `seat_no_show`
line in the admin's log. The seat stays in the record; what changes is the figures: `services.turned_up(ride)` is the
passengers who rode, used by `impact`, *people carried* and the history's passenger count, and a ride you did not turn
up for is not among your own rides in `person_stats`. The mark is in every `RideRead` (`BookingRead.no_show`), but the
card shows it only to whoever runs the ride and to that passenger (`CarDetail`): it is between them, not the office's.
Tests: `tests/test_pickup_signals.py`, `pickup.test.ts`, `CarDetail.test.tsx`, `e2e/onday.spec.ts`.

**A seat for a client** (`POST /api/rides/{id}/clients`, `components/ClientSeatForm.tsx`). The driver (or an
admin, `may_run`) gives a seat to someone from outside the firm: a name, and optionally a company, a phone and
where they get in. It is a `Booking` with `client` set (`client_company`, `client_phone`, all three
`ADDED_COLUMNS`), no `passenger_id` and none to come: `is_passenger` in `services.py` (`isMyBooking` in
`lib/me.ts`) never takes a client's seat for the colleague by that name, and `link_people` / `claim_rows` skip
it, so registering under the name claims nothing. The seat counts like any other (free seats, the seats an
edit may not drop below, the queue moving up when it is freed) but nobody is told anything, it is in nobody's
figures (`turned_up`, the month summary) and a client cannot take the wheel or the car. On the card it is a
*Client* tag with the company under the name and initials only (`Avatar initialsOnly`); the phone is never in
`RideRead`, which everyone reads: `GET /api/rides/{id}/clients` hands it to whoever runs the ride for the call
button. Only they give the seat back (`DELETE .../bookings/{id}`, also in a shared car). *All rides* and its
CSV name a client as `Name (Client, Company)` (`passengerLabel` in `lib/rideLog.ts`). Tests:
`tests/test_clients.py`, the client cases in `CarDetail.test.tsx`.
