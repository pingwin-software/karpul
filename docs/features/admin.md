# Admins: running every ride, rides in someone's name, the admin's log

Moved out of CLAUDE.md, which keeps a one-line pointer here. These are the
feature notes for working on this part of Karpul: the rules, where they live
and why. Keep them in step with the code like CLAUDE.md itself.

**Admins run every ride.** `may_run` in `app/access.py` lets the driver *or an admin* edit and
remove a ride (and its following weeks) and manage its seats; the frontend twin is `runs()` in
`lib/me.ts` (`Me.admin`), which `CarDetail` uses for the ⋯ menu, the card's own *Edit* button
(`.driver-edit`) and the seat controls. An admin can
also add a ride in someone else's name: `RideCreate.driver_id` (create only; anyone else naming
another account is a 403, an unknown one a 404), chosen in `RideForm` through `DriverPicker`
(the form's driver line made pressable, listing `/api/admin/users`); that account then drives and
owns the ride and is pushed `ride_assigned`. The ride keeps its own trail of that: `Ride.added_by_id` / `added_by_name` (`ADDED_COLUMNS`, set on every week of a series, a snapshot that follows a rename through `rename_person` and outlives the account, whose deletion nulls the id), shown as an *Added by* fact on the driver card, under the driver in *All rides* and as the spreadsheet's last column. An admin's edit or removal of someone's ride is pushed to
its driver too, and the passengers' `ride_changed` / `ride_removed` name whoever did it.
**The admin's log** (`app/audit.py`, table `AdminAction`, `GET /api/admin/log?before&limit`, admins
only): `audit.record` is called before the commit of every admin action, so the line and the change
land together: a ride added in someone's name, someone's ride edited (`audit.diff`, each field before
and after in words) or removed, a seat added or taken out in someone's car (`_on_behalf`: an admin
acting on a ride they do not drive; their own rides are never logged), and every pool-car and account
change in `routers/cars.py` / `routers/admin.py`. Lines are snapshots in words, no foreign keys, so they
outlive the ride, car or person. On screen: *Admin log* in the menu (the *You* tab, or the dock; `AdminLog`), a heading per day,
the changes as chips with the old value struck through; a line about a ride that still exists opens it
on the day plan. A new action needs its sentence in `adminLog.line` (both languages) and a new field
its label in `adminLog.fields`. Tests: `tests/test_admin_rides.py`.


**The office manager's side.** *All rides* has a **Month** tab (`MonthSummary.tsx`, `GET /api/admin/summary?month`,
`fleet.month_summary`): per person, grouped by `User.department` (set under *People*), the shared-car rides and km (the
odometer's stretches at the wheel where there are any, else the ride's length), own-car rides and km, rides along, and the
own-car allowance: 30 % of a litre of the `allowance_fuel` (BMB 95 unless changed) at each day's official price for every
km, flagged past `allowance_cap` (10,121 dinars a month, the tax-free amount from 1 Feb 2026). Pending rides and ones
nobody drove are left out; its spreadsheet is built in the browser (`lib/fleet.ts summaryCsv`). **Switching an account off**
(`User.disabled`, `PATCH /api/admin/users/{id} {disabled}`) is for someone who left: their coming plans go as on deletion
(`_clear_coming`, shared with `delete_user`), sessions, push subscriptions and reset links are dropped and sockets closed,
sign-in and reset answer *This account is switched off*, `/api/people` and `admin_ids` leave them out, and the history keeps
the id. Not yourself, not a configured admin, not the last admin. Every change is in the admin's log.

## Who can join, and adding a person

Each firm's admins decide who may register (`app/signup.py`, the top of
**People**, `components/JoinSettings.tsx`): **anyone with the address** (open,
how Karpul always worked and how the first firm stays), **anyone with the join
link** (`/join/<code>`, shown there with *Copy link*; *New link* kills the old
one at once), or **only people an admin adds** (closed, where every new firm
starts). The sign-in screen shows *Register* only when the mode lets this
visitor in, and otherwise says whom to ask. **Add a person** makes an account
with no password anyone knows (`POST /api/admin/users`) and shows the one-time
link that sets it, exactly like a reset link. The mode, a new link and an
added person are lines in the admin's log (`signup_mode`, `join_link`,
`add_person`).


## Activity: the last week, five taps away

What happened in the app over the last 7 days, for admins (`app/activity.py`, `ActivityEvent`,
`GET /api/admin/activity?kind=request|push|error&person=<id>&before=<id>`, `components/ActivityLog.tsx`).
It is opened the way Iris opens its Backoffice: five taps on the **Karpul** wordmark within three seconds
(the dock's on a wide screen, the page's title on a phone; `lib/secretTaps.ts`). That is a convenience,
not a lock: the taps do nothing for a non-admin and the server answers them 403.

Two kinds of line:

- **A change** through the API: `ActivityMiddleware` in `main.py` (inside the firm's middleware) writes one
  for every POST/PUT/PATCH/DELETE under `/api` and every 5xx, with the account (`activity.acting`, called by
  `require_user` and on sign-in; for a request refused before its route asked, the bearer token is looked up
  afterwards), the route's template, the status and the time. Never the body. The automatic writes
  (`activity.QUIET`: the usage counts, the subscription renewed on every start, the reset poll) are left out.
- **A notification**: `push.report`, from `notify` / `notify_with`, one line per person it was meant for,
  with the outcome: `sent:<browsers>`, `muted`, `no_browser` (notifications off in every browser) or `off`
  (no VAPID key on the server). This is how an admin answers "why didn't she hear about it?".

The lines are gathered in memory for the request (or the reminder tick, `activity.collect`) and written
once it is over, in a transaction of their own: never inside the request's, which may hold the write lock,
and a line from outside a gathering is dropped. The hourly housekeeping deletes everything older than
`ACTIVITY_DAYS` (7, `activity.purge`). The screen's words for each route and notification kind are
`t.activity.routes` / `t.activity.pushes`; a new write route should get one in both languages (an unknown
one shows its raw route). Tests: `tests/test_activity.py`, `lib/secretTaps.test.ts`.
