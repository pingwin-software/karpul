import type { Dispatch, SetStateAction } from 'react'
import { api } from './api'
import type { Confirm } from './confirm'
import { errMsg } from './errors'
import { firstName, fmtShortDate, fmtTime } from './dates'
import { useT } from './i18n'
import { drives, handsOver, isMyBooking, placeInLine, type Me } from './me'
import type { Person } from './people'
import { rideLink } from './share'
import type { NewStop } from './stops'
import type { ClientSeat, Ride, RideInput } from './types'
import type { Toast } from './useToast'

/** An edit came back as a new ask of the passengers rather than made (backend: rides.update_ride). */
export function newlyAsked(before: Ride, after: Ride): boolean {
  return !!after.proposal && JSON.stringify(after.proposal) !== JSON.stringify(before.proposal)
}

interface Deps {
  me: Me
  /** The rides on the board, for "remove this and following". */
  rides: readonly Ride[]
  /** The board's busy wrapper for one ride: toasts and reloads on failure. */
  withBusy: (id: number, fn: () => Promise<void>) => Promise<void>
  upsertRide: (ride: Ride) => void
  removeRides: (gone: (ride: Ride) => boolean) => void
  setToast: Dispatch<SetStateAction<Toast | null>>
  setConfirm: (confirm: Confirm | null) => void
}

/**
 * Everything a ride card (components/CarDetail.tsx) can do, as calls that
 * patch the board with the ride the server sends back (`upsertRide`) and say
 * so in a toast: getting in, out and across, the queue, the pickup points and
 * the route, the driver's switches, sharing, removal (a shared car with people
 * in it is handed to them, lib/me.ts `handsOver`), the driver's asks and the
 * passengers' answers, taking the wheel, claiming a ride, running late.
 */
export function useRideActions({ me, rides, withBusy, upsertRide, removeRides, setToast, setConfirm }: Deps) {
  const t = useT()

  const onJoin = (ride: Ride, pickup = '', newStop: NewStop | null = null) =>
    withBusy(ride.id, async () => {
      upsertRide(await api.join(ride.id, me.name, pickup, newStop))
      setToast({ kind: 'ok', text: t.toasts.youreIn(ride.driver_name) })
    })

  /** A ride waiting for a driver goes once nobody with an account is left to ask. */
  const afterLeave = (r: Ride) => {
    if (r.needs_driver && !r.bookings.some((b) => b.passenger_id !== null)) removeRides((x) => x.id === r.id)
    else upsertRide(r)
  }

  const leave = (ride: Ride, bookingId: number, done?: () => void) =>
    withBusy(ride.id, async () => {
      afterLeave(await api.leave(ride.id, bookingId))
      done?.()
    })

  /** Your own seat goes at once; someone else's only after "are you sure?",
   *  because they lose it (and are told who took it away). When no browser of
   *  theirs takes notifications, the question says so: whoever takes the seat
   *  away has to tell them, or they find out at the pickup point. */
  const onLeave = async (ride: Ride, bookingId: number) => {
    const booking = ride.bookings.find((b) => b.id === bookingId)
    if (!booking || isMyBooking(booking, me)) return leave(ride, bookingId)
    // A client is not in Karpul: nobody to tell, so nothing to warn about.
    if (booking.client)
      return setConfirm({
        title: t.confirm.clientOutTitle,
        body: t.confirm.clientOutBody(booking.passenger_name),
        label: t.common.remove,
        onConfirm: () => {
          setConfirm(null)
          void leave(ride, bookingId, () => setToast({ kind: 'ok', text: t.toasts.clientOut }))
        },
      })
    const reached = await api.reachable(ride.id, bookingId).then(
      (r) => r.push,
      () => true,
    )
    setConfirm({
      title: t.confirm.takeOutTitle,
      body: reached ? t.confirm.takeOutBody(booking.passenger_name) : t.confirm.takeOutUnreachable(booking.passenger_name),
      label: t.common.remove,
      onConfirm: () => {
        setConfirm(null)
        void leave(ride, bookingId, () => setToast({ kind: 'ok', text: t.toasts.takenOut(booking.passenger_name) }))
      },
    })
  }

  /** The keyboard's way of dragging the chip to another car: leave one, join the other. */
  const onSwitch = (target: Ride, from: { ride: Ride; bookingId: number }, pickup = '', newStop: NewStop | null = null) =>
    withBusy(target.id, async () => {
      afterLeave(await api.leave(from.ride.id, from.bookingId))
      upsertRide(await api.join(target.id, me.name, pickup, newStop))
      setToast({ kind: 'ok', text: t.toasts.youreIn(target.driver_name) })
    })

  const onMovePickup = (ride: Ride, bookingId: number, pickup: string, newStop: NewStop | null = null) =>
    withBusy(ride.id, async () => {
      upsertRide(await api.movePickup(ride.id, bookingId, pickup, newStop))
      setToast({ kind: 'ok', text: t.toasts.pickupChanged(pickup || ride.origin) })
    })

  /** The driver (or an admin) saves the route edited in `RouteEditor`; true when it went through. */
  const onSaveRoute = async (ride: Ride, patch: Partial<RideInput>) => {
    let saved = false
    await withBusy(ride.id, async () => {
      const updated = await api.updateRide(ride.id, patch)
      upsertRide(updated)
      setToast({ kind: 'ok', text: newlyAsked(ride, updated) ? t.toasts.changeAsked : t.toasts.routeSaved })
      saved = true
    })
    return saved
  }

  /** A shared car's odometer (components/Odometer.tsx): the call returns the ride. */
  const onOdometer = (ride: Ride, call: () => Promise<Ride>) =>
    withBusy(ride.id, async () => {
      upsertRide(await call())
    })

  /** Queue for a seat in a full car. */
  const onWait = (ride: Ride, pickup: string, newStop: NewStop | null = null) =>
    withBusy(ride.id, async () => {
      const updated = await api.joinWaitlist(ride.id, pickup, newStop)
      upsertRide(updated)
      setToast({ kind: 'ok', text: t.toasts.waiting(placeInLine(updated, me)) })
    })

  /** Leave the queue yourself, or (the driver) take someone off it. */
  const onLeaveLine = (ride: Ride, entryId: number) =>
    withBusy(ride.id, async () => {
      const mine = ride.waitlist.find((w) => w.id === entryId)?.user_id === me.id
      upsertRide(await api.leaveWaitlist(ride.id, entryId))
      if (mine) setToast({ kind: 'ok', text: t.toasts.stoppedWaiting })
    })

  /** The system share sheet where there is one, else the link goes to the clipboard. */
  const onShare = async (ride: Ride) => {
    const url = rideLink(ride)
    const way = t.detail.shareText(ride.driver_name, ride.origin, ride.destination, `${fmtShortDate(ride.ride_date)} ${fmtTime(ride.departure_time)}`)
    // A named ride goes by its name, as in the link's own preview (backend: ride_preview_tags).
    const title = ride.name || t.share.title(ride.driver_name, ride.origin, ride.destination)
    const text = ride.name ? t.share.named(ride.name, way) : way
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text, url })
        return
      } catch {
        /* dismissed, or not allowed here: fall back to copying */
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      setToast({ kind: 'ok', text: t.toasts.linkCopied })
    } catch {
      setToast({ kind: 'error', text: url })
    }
  }

  const onDownloadCalendar = (ride: Ride) => {
    api.downloadRideCalendar(ride.id).catch((e) => setToast({ kind: 'error', text: errMsg(e) }))
  }

  /** The driver, or a passenger when the driver allows it, puts a colleague in. */
  const onAddPassenger = (ride: Ride, person: Person) =>
    withBusy(ride.id, async () => {
      upsertRide(await api.join(ride.id, person.display_name, '', null, person.id))
      setToast({ kind: 'ok', text: t.toasts.nameIn(person.display_name, ride.driver_name) })
    })

  /** Give a seat to a client: someone from outside the firm, by name. */
  const onAddClient = (ride: Ride, client: ClientSeat) =>
    withBusy(ride.id, async () => {
      upsertRide(await api.addClient(ride.id, client))
      setToast({ kind: 'ok', text: t.toasts.clientIn(client.name) })
    })

  /** Remove a ride, after "are you sure?". A shared car with people in it
   *  gets here only once its driver said none of them can drive (the ride's
   *  screen asks first, `HandOverAsk`). */
  const onCancel = (ride: Ride) => {
    const n = ride.bookings.length
    setConfirm({
      title: t.confirm.removeRideTitle,
      body: n > 0 ? t.confirm.removeRidePax(n) : t.confirm.removeRideBody(ride.driver_name, ride.car_name, fmtShortDate(ride.ride_date)),
      label: t.common.remove,
      onConfirm: () => {
        setConfirm(null)
        void withBusy(ride.id, async () => {
          await api.deleteRide(ride.id)
          removeRides((r) => r.id === ride.id)
          setToast({ kind: 'ok', text: t.toasts.rideRemoved })
        })
      },
    })
  }

  /** "Remove this and following": the rest of a weekly series goes with this ride. */
  const onCancelFollowing = (ride: Ride) =>
    setConfirm({
      title: t.confirm.removeFollowingTitle,
      body: t.confirm.removeFollowingBody,
      label: t.common.remove,
      onConfirm: () => {
        setConfirm(null)
        void withBusy(ride.id, async () => {
          // A shared car with people in it stays, to be handed over or removed
          // on its own (backend: delete_ride). Decided before the call.
          const kept = new Set(rides.filter((r) => r.series_id === ride.series_id && handsOver(r, me)).map((r) => r.id))
          await api.deleteRide(ride.id, 'following')
          removeRides((r) => r.series_id === ride.series_id && r.ride_date >= ride.ride_date && !kept.has(r.id))
          setToast({ kind: 'ok', text: kept.size > 0 ? t.toasts.ridesRemovedKept : t.toasts.ridesRemoved })
        })
      },
    })

  // --- a ride under a name with no account: "this is me" ---

  // --- a shared car whose driver cancelled: a passenger takes the wheel ---

  // --- a change to the ride that waits on people (`Ride.proposal`) ---

  const onAnswerChange = (ride: Ride, agree: boolean) =>
    withBusy(ride.id, async () => {
      const updated = await api.answerChange(ride.id, agree)
      upsertRide(updated)
      const made = !updated.proposal && agree
      // Taking a passenger's suggestion asks the others, unless nobody is left to ask.
      const took = agree && !!ride.proposal?.suggested
      const text = made ? t.toasts.changeMade : took ? t.toasts.changeAsked : agree ? t.toasts.changeAgreed : t.toasts.changeDropped
      setToast({ kind: 'ok', text })
    })

  const onWithdrawChange = (ride: Ride) =>
    withBusy(ride.id, async () => {
      upsertRide(await api.withdrawChange(ride.id))
      setToast({ kind: 'ok', text: t.toasts.changeWithdrawn })
    })

  const onSuggestTime = async (ride: Ride, times: { departure_time?: string; return_time?: string }) => {
    let sent = false
    await withBusy(ride.id, async () => {
      upsertRide(await api.suggestTime(ride.id, times))
      setToast({ kind: 'ok', text: t.toasts.suggestionSent })
      sent = true
    })
    return sent
  }

  const onTakeOver = (ride: Ride) =>
    withBusy(ride.id, async () => {
      upsertRide(await api.takeOver(ride.id))
      setToast({ kind: 'ok', text: t.toasts.tookOver })
    })

  /** An admin puts someone at the wheel of a shared car whose driver cancelled. */
  const onPickDriver = (ride: Ride, person: Person) =>
    withBusy(ride.id, async () => {
      upsertRide(await api.pickDriver(ride.id, person.id))
      setToast({ kind: 'ok', text: t.toasts.driverPicked(person.display_name) })
    })

  /** The driver (or an admin) hands the wheel to a passenger, after "are you sure?".
   *  `leave`: the driver is not going and gets out instead of taking the seat. */
  const onGiveCar = (ride: Ride, bookingId: number, leave = false) => {
    const booking = ride.bookings.find((b) => b.id === bookingId)
    if (!booking) return
    const name = booking.passenger_name
    setConfirm({
      title: t.confirm.giveCarTitle(name),
      body: leave ? t.confirm.giveCarLeave(name) : drives(ride, me) ? t.confirm.giveCarBody(name) : t.confirm.giveCarBodyFor(name, ride.driver_name),
      label: leave ? t.confirm.giveCarLeaveLabel : t.confirm.giveCarLabel,
      calm: true,
      onConfirm: () => {
        setConfirm(null)
        void withBusy(ride.id, async () => {
          upsertRide(await api.giveCar(ride.id, bookingId, leave))
          setToast({ kind: 'ok', text: t.toasts.driverPicked(name) })
        })
      },
    })
  }

  /** The driver (or an admin) confirms a ride from the shared car's paper log. */
  const onConfirmRide = (ride: Ride) =>
    withBusy(ride.id, async () => {
      upsertRide(await api.confirmRide(ride.id))
      setToast({ kind: 'ok', text: t.toasts.rideConfirmed })
    })

  const onClaim = (ride: Ride) =>
    withBusy(ride.id, async () => {
      const claimed = await api.claimRide(ride.id)
      for (const r of claimed) upsertRide(r)
      setToast({ kind: 'ok', text: t.toasts.claimed(claimed.length) })
    })

  // The driver's "running late": a line in the thread and a push to the car;
  // the ride comes back over the socket with its new message count.
  const onLate = (ride: Ride, minutes: number) =>
    withBusy(ride.id, async () => {
      await api.runningLate(ride.id, minutes)
      setToast({ kind: 'ok', text: t.toasts.lateSaid(minutes) })
    })

  /** A passenger's one tap on the day; the driver is pushed. */
  const onHere = (ride: Ride, bookingId: number, here: boolean) =>
    withBusy(ride.id, async () => {
      upsertRide(await api.atPickup(ride.id, bookingId, here))
      if (here) setToast({ kind: 'ok', text: t.toasts.hereSaid(firstName(ride.driver_name)) })
    })

  /** Whoever runs the ride, once it has left: who did not turn up. */
  const onNoShow = (ride: Ride, bookingId: number, noShow: boolean) =>
    withBusy(ride.id, async () => {
      const name = firstName(ride.bookings.find((b) => b.id === bookingId)?.passenger_name ?? '')
      upsertRide(await api.setNoShow(ride.id, bookingId, noShow))
      setToast({ kind: 'ok', text: noShow ? t.toasts.noShowSaid(name) : t.toasts.noShowUndone(name) })
    })

  return { onHere, onNoShow, onJoin, afterLeave, onLeave, onSwitch, onMovePickup, onSaveRoute, onOdometer, onWait, onLeaveLine, onShare, onDownloadCalendar, onAddPassenger, onAddClient, onCancel, onCancelFollowing, onAnswerChange, onWithdrawChange, onSuggestTime, onTakeOver, onPickDriver, onGiveCar, onConfirmRide, onClaim, onLate }
}
