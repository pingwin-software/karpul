import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { AccountSheet } from './components/AccountSheet'
import { AddCarCard } from './components/AddCarCard'
import { NewRideButton, NewRideFab, NewRideSheet, type NewRideKind } from './components/AddRideButton'
import { ActivityLog } from './components/ActivityLog'
import { AdminLog } from './components/AdminLog'
import { Approvals } from './components/Approvals'
import { GarageList } from './components/GarageList'
import { GuestList } from './components/GuestList'
import { AuthGate } from './components/AuthGate'
import { BusAdmin } from './components/BusAdmin'
import { BusNews } from './components/BusNews'
import { BusSheet } from './components/BusSheet'
import { TripForm } from './components/TripForm'
import { TripSheet } from './components/TripSheet'
import { ProviderDesk } from './components/ProviderDesk'
import { SharedCars, type SharedCarsTab } from './components/SharedCars'
import { CarGuide } from './components/CarGuide'
import { CarMailSheet } from './components/CarMailSheet'
import { owesOfficeMail, sharedCarRides } from './lib/carMail'
import { HowTo } from './components/HowTo'
import { CarDetail } from './components/CarDetail'
import { ConfirmDialog } from './components/ConfirmDialog'
import { DayPlan, type Slot } from './components/DayPlan'
import { FeedbackSheet } from './components/FeedbackSheet'
import { NavIcon, type NavName } from './components/NavIcon'
import { ArrowRightIcon } from './components/icons'
import { Logo } from './components/Logo'
import { MyRides } from './components/MyRides'
import { NotificationsSheet } from './components/NotificationsSheet'
import { PeopleAdmin } from './components/PeopleAdmin'
import { FinderGate } from './components/Finder'
import { Handover } from './components/Handover'
import { readHandoverCode } from './lib/handover'
import { loadSite, useSite } from './lib/site'
import { PlacesAdmin } from './components/PlacesAdmin'
import { RideLog } from './components/RideLog'
import { RequestForm } from './components/RequestForm'
import { UpdateScreen } from './components/UpdateScreen'
import { RidePage } from './components/RidePage'
import { RideForm } from './components/RideForm'
import { Dock, YouPage } from './components/Sidebar'
import { SlideSwitch } from './components/SlideSwitch'
import { SupportSheet } from './components/SupportSheet'
import { DonateSheet } from './components/DonateSheet'
import { WhatsNew } from './components/WhatsNew'
import { forReader, loadSeen, markSeen, unseen, WHATS_NEW, type WhatsNewEntry } from './lib/whatsNew'
import { Upcoming } from './components/Upcoming'
import { api, isNetworkError } from './lib/api'
import type { Confirm } from './lib/confirm'
import { asksApproval, errMsg } from './lib/errors'
import { useAdminDesk } from './lib/useAdminDesk'
import { useRideRequests } from './lib/useRideRequests'
import { newlyAsked, useRideActions } from './lib/useRideActions'
import { setUser, useSession, type Session } from './lib/auth'
import { messages, useT } from './lib/i18n'
import { addDays, parseISODate, toISODate, todayISO } from './lib/dates'
import { loadSnapshot, OFFLINE_DAYS, rememberRides, useOfflineSnapshot } from './lib/offline'
import { useSlideDir } from './lib/motion'
import { isMyRequest, MeContext, myBooking, runs, type Me } from './lib/me'
import { resubscribePush } from './lib/push'
import { useLocale } from './lib/locale'
import { useUpdateNotices, useUpdateReady } from './lib/pwa'
import type { CarType, DonateConfig, Ride, RideInput, RideRequest, TripInput } from './lib/types'
import { boardRange, upcomingSelection, VIEWS, type View } from './lib/selection'
import { useSecretTaps } from './lib/secretTaps'
import { keepFor, restoreScroll, useKept } from './lib/keep'
import { useBoard } from './lib/useBoard'
import { useOverlays } from './lib/useOverlays'
import { track } from './lib/usage'
import { newAccount, setTourDone, tourDone } from './lib/tour'
import { useToast } from './lib/useToast'
import { useWide } from './lib/useWide'
import { promptInstall, setInstallDismissed, useInstallDismissed, useInstallMode } from './lib/install'
import { InstallCard } from './components/InstallCard'
import { OfflineCard } from './components/OfflineCard'
import { PushCard } from './components/PushCard'
import { SeatNotices } from './components/SeatNotices'
import { Tour } from './components/Tour'
import { clearNotices } from './lib/notices'
import { clearGuests } from './lib/guests'
import { boardBuses, clearBuses, nextBusDay, putTrip, tripsFrom, useBuses, useBusesReady } from './lib/buses'
import { sameRide } from './lib/share'

/** `kind` and `car` are what *New ride* or a car's *Book* already answered: whose car, and which shared one. */
type FormState = { mode: 'create'; template?: Ride; request?: RideRequest; slot?: Slot; kind?: CarType; car?: number } | { mode: 'edit'; ride: Ride } | null

/**
 * The three places: *Rides* (`upcoming`) lists every ride from today on, your
 * next one on top; *Cars* (`day`) is the shared cars and one day as a timeline
 * of who has which car when (components/DayPlan.tsx); *You* (`you`, a phone's
 * third tab; a wide screen has it docked down the left edge) is your account
 * and everything that is not about one ride. The choice is remembered per browser.
 */
const VIEW_KEY = 'karpul.view'

/** The sheets and drawers, by name (lib/useOverlays.ts); each renders at the foot of the board. */
type Overlay =
  | 'newRide'
  | 'account'
  | 'guide'
  | 'howTo'
  | 'myRides'
  | 'guests'
  | 'notif'
  | 'support'
  | 'donate'
  | 'whatsNew'
  | 'feedback'
  | 'update'
  | 'cars'
  | 'people'
  | 'places'
  | 'rideLog'
  | 'adminLog'
  | 'activity'
  | 'approvals'
  | 'garage'
  | 'bus'
  | 'busAdmin'
  | 'trip'
  | 'tripForm'

function loadView(): View {
  try {
    const v = localStorage.getItem(VIEW_KEY)
    return v === 'day' || v === 'you' ? v : 'upcoming'
  } catch {
    return 'upcoming'
  }
}

/**
 * The board, for a signed-in person. Who they are travels down as `MeContext`
 * (lib/me.ts): the account's id is what rides and seats point at, its display
 * name is what the board shows.
 */
function Board({ session }: { session: Session }) {
  const t = useT()
  const user = session.user
  const userName = user.display_name
  const me = useMemo<Me>(
    () => ({ id: user.id, name: user.display_name, admin: user.is_admin }),
    [user.id, user.display_name, user.is_admin],
  )
  const [view, setViewState] = useState<View>(loadView)
  const [touring, setTouring] = useState(() => newAccount(user.created_at) && !tourDone(user.id))
  // Where you are comes back after a reload (lib/keep.ts): the day, the open
  // ride, the sheets that were up and the forms in them.
  const [selected, setSelectedDate] = useKept('board.date', todayISO)
  const [busyId, setBusyId] = useState<number | null>(null)
  const { toast, setToast, notice, failure } = useToast()
  const [form, setForm] = useKept<FormState>('board.form', null)
  const [formError, setFormError] = useState<string | null>(null)
  // The error is the shared-car share: the form offers to ask an admin instead.
  const [formAsk, setFormAsk] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [confirmState, setConfirm] = useState<Confirm | null>(null)
  // Taking a shared car has one more step: the mail to the office (CarMailSheet).
  // Right after taking it the sheet cannot be skipped (`locked`), so a reload
  // brings it back (lib/keep.ts); the ride card and the approval's notification
  // open it again for a ride whose mail nobody has said went out.
  const [carMailFor, setCarMailFor] = useKept<{ rides: Ride[]; repeatUntil?: string | null; locked?: boolean } | null>('board.carMail', null)
  // Which car tile is open. null = "whatever makes sense for this day" (see `selection`).
  const [carSel, setCarSel] = useKept<number | null>('board.ride', null)
  // The Shared cars sheet's tab: a ride card opens it on the cars, the drawer where it was.
  const [carsTab, setCarsTab] = useKept<SharedCarsTab>('sharedCars.tab', 'cars')
  // The sheets and drawers: your account (AccountSheet), the app menu
  // (Sidebar, under the ☰), the company-car help (CarGuide, from the drawer
  // or a ride's driver card), the shared cars (SharedCars: how they stand,
  // and for admins the pool and its usage), your
  // figures (MyRides), the push switch (NotificationsSheet), who to ask
  // (SupportSheet) and the bug form (FeedbackSheet), the update screen, and
  // the admin's sheets (PeopleAdmin, RideLog, AdminLog, Approvals).
  const { is, show, hide, closer } = useOverlays<Overlay>('board.sheets', ['update'])

  // What's new (lib/whatsNew.ts): what landed since this account last looked
  // in this browser opens by itself once; the drawer shows all of it again.
  // An entry about the admins' own screens is shown to admins only.
  // Where a donation goes (backend app/donate.py): asked once; with no
  // account on the server there is no way to donate on screen, and no news of one.
  const [donate, setDonate] = useState<(DonateConfig & { account: string; name: string }) | null>(null)
  useEffect(() => {
    let live = true
    api
      .donate()
      .then((c) => live && c.enabled && c.account && c.name && setDonate({ ...c, account: c.account, name: c.name }))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  const news = useMemo(() => forReader(WHATS_NEW, user.is_admin).filter((e) => e.id !== 'donate' || donate), [user.is_admin, donate])
  const [newsShown, setNewsShown] = useState<readonly WhatsNewEntry[]>(() => unseen(news, loadSeen(user.id), user.created_at))
  useEffect(() => {
    const fresh = unseen(news, loadSeen(user.id), user.created_at)
    if (fresh.length) show('whatsNew')
  }, [user.id, user.created_at, news, show])
  const closeNews = useCallback(() => {
    markSeen(user.id, news.map((e) => e.id))
    hide('whatsNew')
  }, [user.id, news, hide])

  // Admin (backend: app/admin.py): the company-car pool and the people. The
  // drawer offers them to admins only; the server checks every call anyway.
  const isAdmin = user.is_admin

  useEffect(() => {
    document.title = t.documentTitle
  }, [t])

  // The account as the server sees it now: an admin may have been made one,
  // or a session saved by an older build lacks the newer fields.
  useEffect(() => {
    api
      .me()
      .then(setUser)
      .catch(() => undefined)
  }, [])

  // This browser may still be subscribed to pushes under whoever used it last
  // (backend: app/push.py files a subscription under an account), so every
  // sign-in files it again; and a push is written in the app's language, so
  // switching it files the subscription again too, with the new one. A no-op
  // when nothing is subscribed.
  const locale = useLocale()
  useEffect(() => {
    void resubscribePush()
  }, [user.id, locale])

  // The ride you drove that was added last: a new ride's form starts as a copy
  // of it while the account says so (`prefill_rides`, the switch in the form).
  const prefill = user.prefill_rides !== false
  const [lastRide, setLastRide] = useState<Ride | null>(null)
  useEffect(() => {
    let live = true
    api
      .lastRide()
      .then((ride) => {
        if (live) setLastRide(ride)
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [user.id])
  function onPrefillChange(on: boolean) {
    setUser({ ...user, prefill_rides: on })
    api
      .updateMe({ prefill_rides: on })
      .then(setUser)
      .catch((e) => setToast({ kind: 'error', text: errMsg(e) }))
  }

  // A shared link, /ride/{id}: open that ride on its day, then tidy the URL so
  // a reload does not replay it. The server sent the shell with a preview.
  // `?k=` says which ride the link was copied from (lib/share.ts).
  // `?mail=1` is the approval's notification: the mail to the office as well,
  // unless somebody already said it went out.
  useEffect(() => {
    const m = window.location.pathname.match(/^\/ride\/(\d+)\/?$/)
    if (!m) return
    const query = new URLSearchParams(window.location.search)
    const wantsMail = query.has('mail')
    const key = query.get('k')
    window.history.replaceState(null, '', '/')
    api
      .ride(Number(m[1]))
      .then((ride) => {
        // The link was to a ride that had this id before (lib/share.ts): that one is gone.
        if (!sameRide(ride, key)) throw new Error('another ride')
        // A ride still ahead opens in the list; one already gone, on its day's plan.
        setViewState(ride.ride_date >= todayISO() ? 'upcoming' : 'day')
        setSelectedDate(ride.ride_date)
        setCarSel(ride.id)
        if (wantsMail && owesOfficeMail(ride) && runs(ride, me)) setCarMailFor({ rides: [ride] })
      })
      .catch(() => setToast({ kind: 'error', text: messages().toasts.rideNotFound }))
  }, [setToast, setSelectedDate, setCarSel, setCarMailFor, me])

  /** A line of the admin's log opens its ride on the day plan, where it sits among that day's cars. */
  const openLoggedRide = (rideId: number) => {
    hide('adminLog')
    hide('approvals')
    hide('garage')
    api
      .ride(rideId)
      .then((ride) => {
        setViewState('day')
        setSelectedDate(ride.ride_date)
        setCarSel(ride.id)
      })
      .catch(() => setToast({ kind: 'error', text: messages().toasts.rideNotFound }))
  }

  const setSelected = useCallback((iso: string) => {
    setSelectedDate(iso)
    setCarSel(null)
  }, [setSelectedDate, setCarSel])

  const setView = useCallback((v: View) => {
    track(`view.${v}`)
    setViewState(v)
    setCarSel(null)
    // The day plan is about today first; its arrows and calendar go elsewhere.
    if (v === 'day') setSelectedDate(todayISO())
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      /* private mode etc. */
    }
  }, [setCarSel, setSelectedDate])

  // What is loaded: the days ahead, the selected day for the day plan, or
  // the Mon-Sun week around the selected day (lib/selection.ts).
  const range = useMemo(() => boardRange(view, selected), [view, selected])

  // With no signal and a copy of your rides to show (OfflineCard), the card says it; otherwise the toast does.
  const onLoadError = useCallback(
    (e: unknown) => {
      if (isNetworkError(e) && loadSnapshot(user.id)) return
      setToast({ kind: 'error', text: messages().toasts.couldNotLoad(errMsg(e)) })
    },
    [setToast, user.id],
  )
  const board = useBoard(range, { isAdmin, onLoadError })
  // Your coming rides, kept for when there is no signal (lib/offline.ts):
  // whatever the board shows, and once on start the next two weeks.
  const offlineSnapshot = useOfflineSnapshot(user.id)
  useEffect(() => {
    if (board.fresh) rememberRides(board.rides, range, me)
  }, [board.rides, board.fresh, range, me])
  useEffect(() => {
    const ahead = { from: todayISO(), to: toISODate(addDays(new Date(), OFFLINE_DAYS)) }
    api
      .rides(ahead.from, ahead.to)
      .then((found) => rememberRides(found, ahead, me))
      .catch(() => undefined)
  }, [me])
  // Another account signing in here starts with no seat notices of this one's.
  useEffect(() => clearNotices, [])
  useEffect(() => clearGuests, [])
  useEffect(() => clearBuses, [])
  // The bus (lib/buses.ts): its screen opens on the day asked for, or the next day one runs.
  const buses = useBuses()
  const [busDate, setBusDate] = useKept('bus.date', todayISO)
  const hasBus = buses.lines.some((l) => l.active)
  // On the board: your seats, and every bus that runs once.
  const busSeats = useMemo(() => boardBuses(buses, user.id, todayISO()), [buses, user.id])
  // A colleague's trip by train or bus (components/TripSheet.tsx, TripForm.tsx).
  const busesReady = useBusesReady()
  const trips = useMemo(() => tripsFrom(buses, todayISO()), [buses])
  const [tripId, setTripId] = useKept<number | null>('trip.id', null)
  const [tripEdit, setTripEdit] = useKept<number | null>('trip.edit', null)
  const [tripDate, setTripDate] = useKept('trip.date', todayISO)
  const [tripBusy, setTripBusy] = useState(false)
  const [tripError, setTripError] = useState<string | null>(null)
  const openTrip = (id: number) => {
    setTripId(id)
    show('trip')
  }
  const openTripForm = (editId: number | null, iso?: string) => {
    setTripEdit(editId)
    setTripDate(iso ?? todayISO())
    setTripError(null)
    hide('trip')
    show('tripForm')
  }
  async function saveTrip(input: TripInput) {
    setTripBusy(true)
    setTripError(null)
    try {
      putTrip(await (tripEdit === null ? api.addTrip(input) : api.updateTrip(tripEdit, input)))
      hide('tripForm')
      notice(tripEdit === null ? messages().trip.posted : messages().trip.saved)
    } catch (e) {
      setTripError(errMsg(e))
    } finally {
      setTripBusy(false)
    }
  }
  // A trip's notification, /trips/<id>: that trip, then a tidy URL.
  useEffect(() => {
    const m = /^\/trips\/(\d+)\/?$/.exec(window.location.pathname)
    if (!m) return
    window.history.replaceState(null, '', '/')
    setTripId(Number(m[1]))
    show('trip')
  }, [setTripId, show])
  const openBus = (iso?: string | null) => {
    const today = todayISO()
    setBusDate(iso && iso >= today ? iso : nextBusDay(buses, today))
    show('bus')
  }
  // A bus notification, /buses?day=YYYY-MM-DD: the bus on that day, then a tidy URL.
  useEffect(() => {
    if (!/^\/buses\/?$/.test(window.location.pathname)) return
    const day = new URLSearchParams(window.location.search).get('day')
    window.history.replaceState(null, '', '/')
    const today = todayISO()
    setBusDate(day && /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= today ? day : today)
    show('bus')
  }, [setBusDate, show])
  const { rides, requests, cars, adminCars, carStates, reloadCarStates, loading, liveStatus, load, upsertRide, removeRides, upsertRequest, removeRequest, reloadCars, resetsTick } = board
  // Back where the page was scrolled, once there is a board to scroll.
  useEffect(() => {
    if (!loading) restoreScroll()
  }, [loading])
  const openRequests = useMemo(() => requests.filter((r) => r.ride_id === null), [requests])

  // A newer build is installed and waiting (lib/pwa.ts); offered as a toast when no other shows.
  // ... unless this browser switched the notice off (the Notifications sheet).
  const updateNotices = useUpdateNotices()
  const updateReady = useUpdateReady() && updateNotices

  async function withBusy(id: number, fn: () => Promise<void>) {
    setBusyId(id)
    try {
      await fn()
    } catch (e) {
      setToast({ kind: 'error', text: errMsg(e) })
      void load()
    } finally {
      setBusyId(null)
    }
  }

  // The admin's approvals, garage list and car pool (lib/useAdminDesk.ts),
  // and asking for a ride (lib/useRideRequests.ts).
  const desk = useAdminDesk({ isAdmin, rides, resetsTick, withBusy, upsertRide, removeRides, reloadCars, load, notice, setConfirm })
  const { waiting, plates, onApprove, onDecline, onMarkPlate } = desk
  const asks = useRideRequests({ withBusy, upsertRequest, removeRequest, notice })
  const { askDate, openAsk, closeAsk, onWithdraw } = asks

  // What the ride card does (lib/useRideActions.ts): seats, the queue, the
  // route, the driver's switches, removal, asks and answers.
  const actions = useRideActions({ me, rides, withBusy, upsertRide, removeRides, setToast, setConfirm })
  const { onJoin, onLeave, onSwitch, onMovePickup, onSaveRoute, onOdometer, onWait, onLeaveLine, onShare, onDownloadCalendar, onAddPassenger, onAddClient, onCancel, onCancelFollowing, onAnswerChange, onWithdrawChange, onSuggestTime, onTakeOver, onPickDriver, onGiveCar, onConfirmRide, onClaim, onLate, onHere, onNoShow } = actions

  const closeForm = useCallback(() => {
    setForm(null)
    setFormError(null)
    setFormAsk(false)
  }, [setForm])

  async function onSubmitForm(input: RideInput, wayBack?: RideInput) {
    setSubmitting(true)
    setFormError(null)
    setFormAsk(false)
    try {
      if (form?.mode === 'edit') {
        // The driver of a ride never changes, and the API has no field for it.
        const { driver_name: _driver, driver_id: _driverId, request_id: _request, ...patch } = input
        void _driver
        void _driverId
        void _request
        const updated = await api.updateRide(form.ride.id, patch)
        upsertRide(updated)
        setToast({ kind: 'ok', text: newlyAsked(form.ride, updated) ? t.toasts.changeAsked : t.toasts.rideUpdated })
        setCarSel(form.ride.id)
      } else {
        const created = await api.createRide(input)
        upsertRide(created)
        // The next new ride starts from this one (not from its way back, which is the mirror image).
        if (created.driver_id === user.id) setLastRide(created)
        const answered = form?.mode === 'create' ? form.request : undefined
        // The way back is a second ride; the first is in by now, so its
        // failure (the shared car's share, a clash) is a toast, not the form's error.
        let backFailed: string | null = null
        const added = [created]
        if (wayBack) {
          try {
            const back = await api.createRide(wayBack)
            upsertRide(back)
            added.push(back)
          } catch (e) {
            backFailed = errMsg(e)
          }
        }
        const shared = sharedCarRides(added)
        if (shared.length) setCarMailFor({ rides: shared, repeatUntil: input.repeat_until, locked: true })
        if (input.repeat_until) {
          // The other weeks reach this tab over the socket; a reload catches up if it is down.
          void load()
          const weeks = Math.floor((parseISODate(input.repeat_until).getTime() - parseISODate(input.ride_date).getTime()) / (7 * 86_400_000)) + 1
          setToast({ kind: 'ok', text: t.toasts.ridesAdded(weeks) })
        } else if (wayBack) {
          setToast(backFailed ? { kind: 'error', text: t.toasts.wayBackFailed(backFailed) } : { kind: 'ok', text: t.toasts.bothAdded })
        } else {
          setToast({
            kind: 'ok',
            text:
              created.approval === 'pending'
                ? t.toasts.rideAwaiting
                : answered
                  ? t.toasts.requestAnswered(answered.name)
                  : input.driver_id
                    ? t.toasts.rideAddedFor(input.driver_name)
                    : t.toasts.rideAdded,
          })
        }
        // The request is answered now; the socket brings that too, this is just sooner.
        if (answered) upsertRequest({ ...answered, ride_id: created.id })
        setCarSel(created.id)
      }
      closeForm()
      // The response is the ride as saved, so the board needs no reload; a
      // date outside the loaded range changes `range` and loads on its own.
      setSelectedDate(input.ride_date)
      // Added from *You*: land on the list, where the new ride is.
      if (view === 'you') setViewState('upcoming')
    } catch (e) {
      setFormError(errMsg(e))
      setFormAsk(asksApproval(e))
    } finally {
      setSubmitting(false)
    }
  }

  const onOffer = (request: RideRequest) => setForm({ mode: 'create', request })


  function openSharedCars(tab?: SharedCarsTab) {
    if (tab) setCarsTab(tab)
    show('cars')
    desk.pool.refresh()
    // Where each car is now is worked out from the rides and the clock: ask again on every visit.
    reloadCarStates().catch(() => undefined)
  }


  // *You* keeps the list's days loaded under it, so coming back to *Rides* is instant.
  const upcoming = view !== 'day'
  const dayRides = upcoming ? [] : rides.filter((r) => r.ride_date === selected)
  const isPast = !upcoming && selected < todayISO()
  const canAdd = !isPast

  // Which row is open in the list (lib/selection.ts). *You* is a phone's tab:
  // on a wide screen the same menu is docked, so the list shows instead.
  const wide = useWide()
  const page: View = wide && view === 'you' ? 'upcoming' : view
  // The home-screen install offer (lib/install.ts): a card once, the drawer item after.
  const installMode = useInstallMode()
  const installDismissed = useInstallDismissed()
  const installDone = () => notice(messages().install.done)
  const installCard = installMode && !installDismissed && (
    <InstallCard mode={installMode} floating={wide} onInstalled={installDone} />
  )
  // With notifications off, a card to switch them on (PushCard), on a computer
  // too: someone who only ever opens Karpul at their desk otherwise learns of a
  // lost seat the next time they look. The install offer goes first; with the
  // Notifications sheet open the card steps aside and mounts afresh after, so
  // it sees what the sheet switched.
  const pushDone = useCallback(
    (on: boolean) => setToast(on ? { kind: 'ok', text: t.toasts.notifOn } : { kind: 'error', text: t.pushCard.blocked }),
    [setToast, t],
  )
  const pushCard = !installCard && !is('notif') && <PushCard floating={wide} onDone={pushDone} />
  // The first-login tour (lib/tour.ts): once, for a new account, in this browser.
  // An overlay in a portal, so where it is rendered does not matter.
  const finishTour = () => {
    setTourDone(user.id, true)
    setTouring(false)
  }
  const tour = touring && !loading && <Tour wide={wide} onDone={finishTour} />
  // "You lost a seat" (lib/notices.ts): *See that day* opens the day board there.
  const seatNotices = (
    <SeatNotices
      floating={wide}
      onSeeDay={(iso) => {
        setViewState('day')
        setSelected(iso)
      }}
    />
  )
  const openUpcomingId = upcoming ? upcomingSelection(carSel, rides, me, wide) : null
  const openUpcomingRide = openUpcomingId !== null ? (rides.find((r) => r.id === openUpcomingId) ?? null) : null
  // On a phone a picked ride is a screen of its own (RidePage), whichever view
  // it was picked in; a wide screen shows it in the pane beside the list.
  const pageRide = !wide && carSel !== null ? (rides.find((r) => r.id === carSel) ?? null) : null

  // *New ride* asks who drives first (AddRideButton.tsx); a shared car needs a pool.
  const newKinds: NewRideKind[] = [...(cars.length > 0 ? (['corporate'] as const) : []), 'own', 'ask', ...(hasBus ? (['bus'] as const) : []), 'trip']
  const pickNewRide = (kind: NewRideKind) => {
    hide('newRide')
    if (kind === 'bus') openBus(upcoming ? null : selected)
    else if (kind === 'trip') openTripForm(null, upcoming ? todayISO() : selected)
    else if (kind === 'ask') openAsk(upcoming ? todayISO() : selected)
    else setForm({ mode: 'create', kind })
  }

  // Motion (lib/motion.ts): Rides sits left of Cars, Cars left of You, so
  // switching slides the new place in from that side. A keyed wrapper, so the
  // slide plays once, on mount.
  const viewDir = useSlideDir(page, (v) => VIEWS.indexOf(v as View))

  /** Open a row of the list; the day plan follows it, should you switch. */
  const openUpcoming = (rideId: number | null) => {
    setCarSel(rideId)
    const ride = rideId !== null ? rides.find((r) => r.id === rideId) : undefined
    if (ride) setSelectedDate(ride.ride_date)
  }

  /** Your seat in another car on the same day, if any: the card offers a switch. */
  const seatElsewhere = (ride: Ride) => {
    const other = rides.find((r) => r.ride_date === ride.ride_date && r.id !== ride.id && myBooking(r, me) !== undefined)
    const booking = other ? myBooking(other, me) : undefined
    return other && booking ? { ride: other, bookingId: booking.id } : null
  }

  const detailFor = (ride: Ride) => (
    <CarDetail
      key={ride.id}
      ride={ride}
      busy={busyId === ride.id}
      isPast={ride.ride_date < todayISO()}
      onJoin={onJoin}
      onLeave={onLeave}
      switchFrom={seatElsewhere(ride)}
      onSwitch={onSwitch}
      onMovePickup={onMovePickup}
      onSaveRoute={onSaveRoute}
      onShare={(r) => void onShare(r)}
      onDownloadCalendar={onDownloadCalendar}
      onCancelFollowing={onCancelFollowing}
      onAddPassenger={onAddPassenger}
      onAddClient={onAddClient}
      onCancel={onCancel}
      onEdit={(r) => setForm({ mode: 'edit', ride: r })}
      onDuplicate={(r) => setForm({ mode: 'create', template: r })}
      onApprove={onApprove}
      onDecline={onDecline}
      onClaim={(r) => void onClaim(r)}
      onTakeOver={(r) => void onTakeOver(r)}
      onPickDriver={onPickDriver}
      onGiveCar={onGiveCar}
      onConfirmRide={(r) => void onConfirmRide(r)}
      onOfficeMail={(r) => setCarMailFor({ rides: [r] })}
      onAnswerChange={(r, agree) => void onAnswerChange(r, agree)}
      onWithdrawChange={(r) => void onWithdrawChange(r)}
      onSuggestTime={onSuggestTime}
      onLate={(r, minutes) => void onLate(r, minutes)}
      onHere={(r, id, here) => void onHere(r, id, here)}
      onNoShow={(r, id, noShow) => void onNoShow(r, id, noShow)}
      onGuide={() => show('guide')}
      carState={ride.corporate_car_id !== null ? (carStates?.find((s) => s.car.id === ride.corporate_car_id) ?? null) : null}
      onCarState={() => openSharedCars('cars')}
      onWait={onWait}
      onLeaveLine={onLeaveLine}
      onOdometer={onOdometer}
      coming={ride.ride_date > todayISO()}
      myRequest={openRequests.find((r) => r.request_date === ride.ride_date && isMyRequest(r, me))}
      onError={failure}
    />
  )

  // A phone's three places: a capsule floating over the board, the picked tab
  // in the tint with its mark filled, on one grey pill that glides to it
  // (keyed, so the stretch replays). *New ride* floats beside it.
  const tabMarks: Record<View, NavName> = { upcoming: 'calendar', day: 'car', you: 'person' }
  const tabBar = (
    <nav className="tabbar" role="radiogroup" aria-label={t.view.label}>
      <div className="tabbar-track" style={{ '--tab': VIEWS.indexOf(view) } as CSSProperties}>
        <span className="tab-glider" aria-hidden="true">
          <span key={view} className="tab-glider-pill" />
        </span>
        {VIEWS.map((v) => (
          <button key={v} type="button" role="radio" aria-checked={view === v} className={view === v ? 'tab tab-on' : 'tab'} data-tour={`tab-${v}`} onClick={() => setView(v)}>
            <span className="tab-pill" aria-hidden="true">
              <NavIcon key={view === v ? 'on' : 'off'} className="tab-icon" name={tabMarks[v]} variant="filled" size={24} />
              {v === 'you' && isAdmin && waiting + plates > 0 && <span className="tab-dot" />}
            </span>
            <span className="tab-label">{t.view[v]}</span>
            {v === 'you' && isAdmin && waiting + plates > 0 && <span className="sr-only">{t.approvals.count(waiting + plates)}</span>}
          </button>
        ))}
      </div>
    </nav>
  )

  // The day plan: the timeline, and the ride a bar was tapped for beside it on
  // a wide screen (on a screen of its own on a phone).
  const dayPlan = (
    <DayPlan
      date={selected}
      rides={dayRides}
      cars={cars}
      loading={loading}
      isPast={isPast}
      selectedId={carSel !== null && dayRides.some((r) => r.id === carSel) ? carSel : null}
      onSelect={setCarSel}
      onDate={setSelected}
      onBook={(slot) => setForm({ mode: 'create', slot })}
      onBookCar={canAdd ? (car) => setForm({ mode: 'create', kind: 'corporate', car }) : undefined}
      onCar={() => openSharedCars('cars')}
      onEdit={(ride) => setForm({ mode: 'edit', ride })}
    />
  )
  const planPicked = carSel !== null ? (dayRides.find((r) => r.id === carSel) ?? null) : null
  const planDetail = planPicked && <SlideSwitch id={String(planPicked.id)} dir="right">{detailFor(planPicked)}</SlideSwitch>

  // The app menu's items: a drawer under the ☰ on a phone, docked down the
  // left edge on a wide screen.
  // A phone has no wordmark on screen: there the page's title takes the five
  // taps that open the admins' Activity (lib/secretTaps.ts), as the dock's does.
  const titleTaps = useSecretTaps(isAdmin ? () => show('activity') : undefined)

  const menu = {
    view: page,
    onView: setView,
    userName,
    handle: user.username,
    isAdmin,
    onAccount: () => show('account'),
    onPeople: () => show('people'),
    onPlaces: () => show('places'),
    onRideLog: () => show('rideLog'),
    onAdminLog: () => show('adminLog'),
    onActivity: isAdmin ? () => show('activity') : undefined,
    onApprovals: () => show('approvals'),
    approvals: waiting,
    onGarage: () => show('garage'),
    garage: plates,
    onGuide: () => show('guide'),
    onHowTo: () => show('howTo'),
    onSupport: () => show('support'),
    onFeedback: () => show('feedback'),
    onWhatsNew: () => {
      setNewsShown(news)
      show('whatsNew')
    },
    onTour: () => {
      setTourDone(user.id, false)
      setTouring(true)
    },
    onMyRides: () => show('myRides'),
    onGuests: () => show('guests'),
    onBus: hasBus ? () => openBus() : undefined,
    onBusAdmin: () => show('busAdmin'),
    onDonate: donate ? () => show('donate') : undefined,
    onNotifications: () => show('notif'),
    onSharedCars: () => openSharedCars(),
    onInstall: installMode
      ? () => {
          if (installMode === 'prompt') void promptInstall().then((ok) => ok && installDone())
          else setInstallDismissed(false)
        }
      : undefined,
  }
  // On a wide screen each pane scrolls on its own (index.css, "Wide screens").
  const wrapSide = (node: ReactNode) =>
    wide ? (
      <div className="split-side" data-scroll-pane="">
        {node}
      </div>
    ) : (
      node
    )

  return (
    <MeContext.Provider value={me}>
      <div className={wide ? 'app app-wide' : 'app'}>
        {wide && <Dock {...menu} />}
        <div className="workspace">
          <header className="topbar">
            <h1 className={wide ? 'toolbar-title' : 'topbar-title'} onClick={wide ? undefined : titleTaps}>
              {t.view[page]}
            </h1>
            <div className="topbar-right">
              <span className={`live live-${liveStatus}`} role="status" title={t.live.title[liveStatus]}>
                {liveStatus !== 'live' && <span className="live-dot" aria-hidden="true" />}
                <span className="sr-only">{t.live.label[liveStatus]}</span>
              </span>
            </div>
          </header>

          <main>
            {board.offline && offlineSnapshot && <OfflineCard snapshot={offlineSnapshot} busy={loading} onRetry={() => void load()} />}
            {!wide && seatNotices}
            {!wide && <BusNews onSee={openBus} />}
            {!wide && installCard}
            {!wide && pushCard}

            {/* One switch for the three places, so the one leaving slides out as the next comes in. */}
            <SlideSwitch id={page} dir={viewDir}>
              {page === 'upcoming' &&
                (loading ? (
                  <div className="group session-list session-skeleton" aria-busy="true">
                    {[0, 1, 2, 3].map((i) => (
                      <span key={i} className="group-row session skeleton">
                        <span className="skel skel-time" />
                        <span className="group-text">
                          <span className="skel skel-line" />
                          <span className="skel skel-line skel-short" />
                        </span>
                      </span>
                    ))}
                  </div>
                ) : rides.length === 0 && openRequests.length === 0 && busSeats.length === 0 && trips.length === 0 ? (
                  <>
                    {wide && <NewRideButton onClick={() => show('newRide')} />}
                    <AddCarCard isPast={false} emptyTitle={t.empty.noUpcoming} onAdd={!wide && canAdd ? () => show('newRide') : undefined} />
                  </>
                ) : (
                  <div className={wide ? 'split' : undefined}>
                    {wrapSide(
                      <>
                        {wide && <BusNews onSee={openBus} />}
                        {wide && <NewRideButton onClick={() => show('newRide')} />}
                        <Upcoming
                          rides={rides}
                          requests={openRequests}
                          bus={busSeats}
                          onBus={openBus}
                          trips={trips}
                          onTrip={openTrip}
                          busy={busyId !== null}
                          onOffer={onOffer}
                          onWithdraw={(r) => void onWithdraw(r)}
                          onHere={(r, id, here) => void onHere(r, id, here)}
                          openId={openUpcomingId}
                          onOpen={wide ? (id) => id !== null && openUpcoming(id) : openUpcoming}
                          opensPage={!wide}
                        />
                      </>,
                    )}
                    {wide && openUpcomingRide && (
                      <aside className="split-pane" data-scroll-pane="" aria-label={openUpcomingRide.car_name}>
                        <SlideSwitch id={String(openUpcomingRide.id)} dir="right">{detailFor(openUpcomingRide)}</SlideSwitch>
                      </aside>
                    )}
                  </div>
                ))}

              {page === 'day' &&
                (wide ? (
                  <div className="split split-day">
                    <div className="split-side" data-scroll-pane="">
                      {canAdd && <NewRideButton onClick={() => show('newRide')} />}
                      {dayPlan}
                    </div>
                    <aside className="split-pane" data-scroll-pane="" aria-label={planPicked?.car_name ?? t.plan.label}>
                      {planDetail ?? <div className="card empty-card empty-card-short plan-pick">{t.plan.pick}</div>}
                    </aside>
                  </div>
                ) : (
                  dayPlan
                ))}

              {page === 'you' && <YouPage {...menu} />}
            </SlideSwitch>
          </main>
        </div>

        {!wide && (
          <div className="bottom-bar">
            {tabBar}
            {canAdd && <NewRideFab onClick={() => show('newRide')} />}
          </div>
        )}

        {/* The overlays below are siblings, so their keys say what they are: a
            ride's screen and its edit form keyed by the bare id were one key
            twice, and React left a screen behind on every save. */}
        {pageRide && (
          <RidePage key={`page-${pageRide.id}`} ride={pageRide} onClose={() => setCarSel(null)}>
            {detailFor(pageRide)}
          </RidePage>
        )}

        {wide && installCard}
        {wide && pushCard}
        {wide && seatNotices}

        {is('newRide') && <NewRideSheet kinds={newKinds} onPick={pickNewRide} onClose={closer('newRide')} />}

        {is('guide') && <CarGuide onSupport={() => show('support')} onClose={closer('guide')} />}

        {is('howTo') && <HowTo isAdmin={isAdmin} onSupport={() => show('support')} onClose={closer('howTo')} />}


        {tour}
        {is('whatsNew') && <WhatsNew entries={newsShown.length ? newsShown : news} onClose={closeNews} />}
        {is('support') && <SupportSheet onFeedback={() => show('feedback')} onClose={closer('support')} />}
        {is('donate') && donate && <DonateSheet config={donate} onClose={closer('donate')} />}

        {is('feedback') && <FeedbackSheet user={`${userName} (@${user.username})`} view={page} onClose={closer('feedback')} />}

        {is('myRides') && <MyRides user={user} onNotice={notice} onClose={closer('myRides')} />}
        {is('guests') && <GuestList onClose={closer('guests')} />}

        {is('notif') && (
          <NotificationsSheet admin={isAdmin} onChanged={(on) => setToast({ kind: 'ok', text: on ? t.toasts.notifOn : t.toasts.notifOff })} onClose={closer('notif')} />
        )}

        {is('update') && <UpdateScreen onClose={closer('update')} />}

        {is('account') && (
          <AccountSheet
            user={user}
            // A rename rewrites the name on every ride the person is in
            // (backend: services.rename_person) and those come over the socket;
            // the reload is for a socket that is down.
            onRenamed={() => void load()}
            onSaved={() => setToast({ kind: 'ok', text: t.account.saved })}
            onNotice={notice}
            onClose={closer('account')}
          />
        )}

        {form && (
          <RideForm
            key={form.mode === 'edit' ? `edit-${form.ride.id}` : form.request ? `request-${form.request.id}` : 'ride-new'}
            date={form.mode === 'create' && form.slot ? form.slot.date : selected}
            userName={userName}
            cars={cars}
            existing={form.mode === 'edit' ? form.ride : null}
            template={form.mode === 'create' ? form.template : null}
            request={form.mode === 'create' ? form.request : null}
            slot={form.mode === 'create' ? form.slot : null}
            kind={form.mode === 'create' ? form.kind : undefined}
            car={form.mode === 'create' ? form.car : undefined}
            previous={lastRide}
            prefill={prefill}
            onPrefillChange={onPrefillChange}
            submitting={submitting}
            error={formError}
            canAskApproval={formAsk}
            onSubmit={onSubmitForm}
            onClose={closeForm}
          />
        )}

        {askDate !== null && <RequestForm date={askDate} submitting={asks.submitting} error={asks.askError} onSubmit={asks.onSubmitAsk} onClose={closeAsk} />}

        {is('cars') && (
          <SharedCars
            isAdmin={isAdmin}
            states={carStates}
            onNotice={notice}
            onReported={() => reloadCarStates().catch(() => undefined)}
            tab={carsTab}
            onTab={setCarsTab}
            cars={adminCars}
            loading={adminCars.length === 0}
            error={desk.pool.error}
            busyId={desk.pool.busyId}
            onCreate={desk.pool.onCreateCar}
            onUpdate={desk.pool.onUpdateCar}
            onDelete={desk.pool.onDeleteCar}
            onLoadUsage={desk.pool.loadUsage}
            onDownloadUsage={desk.pool.downloadUsage}
            onClose={closer('cars')}
          />
        )}

        {is('people') && isAdmin && <PeopleAdmin onNotice={notice} onClose={closer('people')} />}
        {is('places') && isAdmin && <PlacesAdmin onNotice={notice} onClose={closer('places')} />}

        {is('bus') && (
          <BusSheet
            date={busDate}
            onDate={setBusDate}
            onSetUp={
              isAdmin
                ? () => {
                    hide('bus')
                    show('busAdmin')
                  }
                : undefined
            }
            onClose={closer('bus')}
          />
        )}
        {is('busAdmin') && isAdmin && <BusAdmin onNotice={notice} onClose={closer('busAdmin')} />}
        {is('trip') && tripId !== null && (busesReady || trips.some((x) => x.id === tripId)) && (
          <TripSheet trip={buses.trips.find((x) => x.id === tripId) ?? null} onEdit={(x) => openTripForm(x.id)} onNotice={notice} onClose={closer('trip')} />
        )}
        {is('tripForm') && (
          <TripForm
            key={tripEdit === null ? 'trip-new' : `trip-${tripEdit}`}
            trip={tripEdit === null ? null : (buses.trips.find((x) => x.id === tripEdit) ?? null)}
            date={tripDate}
            submitting={tripBusy}
            error={tripError}
            onSubmit={(input) => void saveTrip(input)}
            onClose={closer('tripForm')}
          />
        )}

        {is('rideLog') && isAdmin && <RideLog onClose={closer('rideLog')} />}

        {is('adminLog') && isAdmin && <AdminLog onOpenRide={openLoggedRide} onClose={closer('adminLog')} />}

        {is('activity') && isAdmin && <ActivityLog onOpenRide={openLoggedRide} onClose={closer('activity')} />}

        {carMailFor && (
          <CarMailSheet
            rides={carMailFor.rides}
            repeatUntil={carMailFor.repeatUntil}
            locked={carMailFor.locked}
            onSent={(saved) => {
              for (const r of saved) upsertRide(r)
              setCarMailFor(null)
              setToast({ kind: 'ok', text: t.toasts.officeMailed })
            }}
            onError={(text) => setToast({ kind: 'error', text })}
            onClose={() => setCarMailFor(null)}
          />
        )}
        {is('approvals') && isAdmin && (
          <Approvals
            version={`${desk.tick}.${waiting}`}
            busyId={busyId}
            onApprove={(r) => void onApprove(r)}
            onDecline={onDecline}
            resetAsks={desk.resetAsks}
            resetBusyId={desk.resetBusyId}
            onDecideReset={desk.onDecideReset}
            onOpen={(r) => openLoggedRide(r.id)}
            onClose={closer('approvals')}
          />
        )}

        {is('garage') && isAdmin && (
          <GarageList
            version={desk.tick}
            busyId={busyId}
            onMark={(r, registered, standing) => void onMarkPlate(r, registered, standing)}
            onOpen={(r) => openLoggedRide(r.id)}
            onClose={closer('garage')}
          />
        )}

        {confirmState && (
          <ConfirmDialog
            title={confirmState.title}
            body={confirmState.body}
            confirmLabel={confirmState.label}
            calm={confirmState.calm}
            onConfirm={confirmState.onConfirm}
            onCancel={() => setConfirm(null)}
          />
        )}

        {/* The live region is always in the tree, so a screen reader hears each toast
            as it lands; the visible toast itself comes and goes. */}
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {toast?.text ?? ''}
        </div>
        {toast ? (
          <div className={`toast toast-${toast.kind}`} aria-hidden="true">
            {toast.text}
          </div>
        ) : (
          updateReady && (
            <button type="button" className="toast toast-update" onClick={() => show('update')}>
              <span className="update-toast-mark" aria-hidden="true">
                <Logo size={38} />
              </span>
              <span className="update-toast-text">
                <strong>{t.toasts.updateReady}</strong>
                <span>{t.toasts.updateHint}</span>
              </span>
              <span className="update-toast-go">
                {t.toasts.updateAction}
                <ArrowRightIcon size={14} />
              </span>
            </button>
          )
        )}
      </div>
    </MeContext.Provider>
  )
}

/** `/bus#<key>`: the app was opened on a bus provider's own link (components/ProviderDesk.tsx). */
function readProviderKey(): string | null {
  if (!/^\/bus\/?$/.test(window.location.pathname)) return null
  const key = window.location.hash.slice(1)
  return /^[A-Za-z0-9_-]{16,}$/.test(key) ? key : null
}

/** `/reset/<token>`: the app was opened on an admin's password reset link. */
function readResetToken(): string | null {
  const m = window.location.pathname.match(/^\/reset\/([A-Za-z0-9_-]+)\/?$/)
  return m ? m[1] : null
}

/** `/join/<code>`: the app was opened on a firm's join link (app/signup.py). */
function readJoinCode(): string | null {
  const m = window.location.pathname.match(/^\/join\/([A-Za-z0-9_-]{8,64})\/?$/)
  return m ? m[1] : null
}

/**
 * The door. First, what this address is (lib/site.ts): the finder on
 * www.karpul.dev (components/Finder.tsx) has no board at all, and a firm's
 * page opened by www's handover signs in with its code first.
 *
 * Without a session there is nothing to show and nothing to load, so
 * the sign-in screen is the whole app; signing in swaps the board in, keyed by
 * account so switching people never leaves the last one's state behind. A
 * password reset link takes the door's place, signed in or not: it is for
 * whoever it was made for. So does a bus provider's link, which has no
 * account behind it at all.
 */
export default function App() {
  const session = useSession()
  const site = useSite()
  useEffect(() => {
    void loadSite()
  }, [])
  const [handoverCode, setHandoverCode] = useState(readHandoverCode)
  const doneHandover = useCallback(() => setHandoverCode(null), [])
  const [resetToken, setResetToken] = useState(readResetToken)
  const doneResetting = useCallback(() => {
    window.history.replaceState(null, '', '/')
    setResetToken(null)
  }, [])
  const [joinCode] = useState(readJoinCode)
  const [providerKey] = useState(readProviderKey)
  if (!site) return null
  if (site.kind === 'finder') return <FinderGate site={site} session={session} />
  if (handoverCode) return <Handover code={handoverCode} onDone={doneHandover} />
  if (providerKey) return <ProviderDesk accessKey={providerKey} />
  if (resetToken) return <AuthGate resetToken={resetToken} onResetDone={doneResetting} />
  if (!session) return <AuthGate joinCode={joinCode} />
  keepFor(session.user.id)
  return <Board key={session.user.id} session={session} />
}
