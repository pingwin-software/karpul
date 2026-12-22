"""The seats and the pickup points: getting in, moving, getting out, and a new
place on the route. A seat freed goes to the queue (`promote_waitlist`); a
seat taken ends the passenger's wait elsewhere that day."""

from datetime import date, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session, col, select

from .. import audit, geo, notices, ratelimit
from ..access import get_ride_or_404, invited, is_driver, may_enter, may_manage_seats, may_run, may_take_out, on_behalf
from ..auth import CredsDep, require_user
from ..database import get_session, get_write_session
from ..events import request_saved, ride_saved
from ..models import Booking, PushSubscription, Ride, RideRequest, User, utcnow
from ..push import notify, vapid
from ..ride_edits import proposal_of, settle, tell_applied
from ..ride_removal import remove_rides
from ..schemas import (
    BookingCreate,
    BookingRead,
    BookingUpdate,
    ClientContact,
    ClientSeatCreate,
    NewStop,
    NoShowIn,
    Point,
    RideRead,
    StopCreate,
)
from ..services import (
    account_for_name,
    add_stop,
    is_passenger,
    leave_waitlists_that_day,
    norm_name,
    pickup_or_422,
    promote_waitlist,
    seat_elsewhere,
    to_ride_read_dict,
)

router = APIRouter(prefix="/api/rides", tags=["rides"])

SessionDep = Annotated[Session, Depends(get_session)]
# Every mutation is check-then-write (free seats, car availability, ownership),
# so it runs under the write lock from the first statement (database.begin_write).
WriteSessionDep = Annotated[Session, Depends(get_write_session)]


def answer_requests(session: Session, user_id: int | None, ride: Ride) -> list[RideRequest]:
    """A seat answers the passenger's open requests for that day."""
    if user_id is None:
        return []
    open_requests = session.exec(
        select(RideRequest).where(
            RideRequest.user_id == user_id,
            RideRequest.request_date == ride.ride_date,
            col(RideRequest.ride_id).is_(None),
        )
    ).all()
    for request in open_requests:
        request.ride_id = ride.id
        session.add(request)
    return list(open_requests)


def seated(session: Session, ride: Ride, user_id: int | None) -> list[Ride]:
    """After someone gets a seat in `ride`: they stop waiting for the other
    cars that day. Returns the rides whose queue changed."""
    if user_id is None:
        return []
    return [r for r in leave_waitlists_that_day(session, user_id, ride.ride_date) if r.id != ride.id]


@router.post("/{ride_id}/bookings", response_model=RideRead, status_code=status.HTTP_201_CREATED)
def join_ride(ride_id: int, payload: BookingCreate, session: WriteSessionDep, creds: CredsDep):
    """Put `passenger_name` in the car.

    Getting in yourself is the plain case. Someone else can be added, but
    only by the driver or, when the driver allows it (`passengers_manage`),
    by a passenger already in the car, and only someone with an account
    (`passenger_id`, picked from `GET /api/people`; a name is matched to its
    account, and a name with no account is refused). `pickup` is where they get in: the origin by default, or one of
    the stops. Nobody sits in two cars on one day (409). A seat also ends the passenger's wait for the other cars that
    day and answers their request for it. A private ride (`is_private`) takes
    only the driver's guests, and whoever the driver puts in (`may_enter`).
    """
    user = require_user(session, creds)
    ride = get_ride_or_404(session, ride_id, user)
    if ride.unconfirmed and not may_run(user, ride):
        raise HTTPException(status.HTTP_409_CONFLICT, "The driver has not confirmed this ride yet")
    name = payload.passenger_name
    if payload.passenger_id == user.id or (payload.passenger_id is None and norm_name(name) == user.name_key):
        passenger = user
        if not may_enter(session, ride, user):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "This ride is private: only people on the driver's guest list can get in")
    else:
        if not may_manage_seats(ride, user):
            if ride.passengers_manage:
                detail = "Only the driver or a passenger in this car can add someone"
            else:
                detail = "Only the driver can add other passengers to this car"
            raise HTTPException(status.HTTP_403_FORBIDDEN, detail)
        # Someone else is always an account, picked from the list: a typed
        # name with nobody behind it would be a seat nobody can see as theirs.
        found = (
            session.get(User, payload.passenger_id)
            if payload.passenger_id is not None
            else account_for_name(session, name)
        )
        if found is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Only colleagues with an account can be added")
        passenger = found
        # A passenger with the list in their hands still adds only the driver's guests.
        if ride.is_private and not may_run(user, ride) and not invited(session, ride, passenger):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "This ride is private: only the driver can add someone who is not on their guest list")
    name = passenger.display_name
    if is_driver(passenger, ride) or norm_name(name) == norm_name(ride.driver_name):
        raise HTTPException(status.HTTP_409_CONFLICT, f"{name} is the driver of this ride")
    if any(
        is_passenger(passenger, b)
        or (not b.client and norm_name(b.passenger_name) == norm_name(name))
        for b in ride.bookings
    ):
        raise HTTPException(status.HTTP_409_CONFLICT, f"{name} already joined this ride")
    # One seat a day: whoever sits in another car that day leaves it first.
    if seat_elsewhere(session, passenger.id, ride.ride_date, ride.id):  # type: ignore[arg-type]
        raise HTTPException(status.HTTP_409_CONFLICT, f"{name} already has a seat in another car that day")
    if len(ride.bookings) >= ride.seats:
        raise HTTPException(status.HTTP_409_CONFLICT, "No free seats left")
    added = _new_stop(session, ride, user, payload.pickup, payload.new_stop)
    pickup = added if added is not None else pickup_or_422(ride, payload.pickup)
    passenger_id = passenger.id
    added_by = user.id if passenger is not user else None
    ride.bookings.append(
        Booking(ride_id=ride.id, passenger_id=passenger_id, passenger_name=name, pickup=pickup, added_by_id=added_by)  # type: ignore[arg-type]
    )
    queues = seated(session, ride, passenger_id)
    answered = answer_requests(session, passenger_id, ride)
    if passenger is not user and on_behalf(user, ride):
        audit.record(session, user, "seat_added", ride.driver_name, ride=ride, changes=[("passenger", None, name)])
    session.commit()
    session.refresh(ride)
    ride_saved(ride, created=False)
    for other in queues:
        session.refresh(other)
        ride_saved(other, created=False)
    for request in answered:
        session.refresh(request)
        request_saved(request)
    if not is_driver(user, ride):
        notify(session, [ride.driver_id], "got_in", ride, name=name)
        if added:
            notify(session, [ride.driver_id], "stop_added", ride, name=name, place=added)
    return to_ride_read_dict(ride)


@router.post("/{ride_id}/clients", response_model=RideRead, status_code=status.HTTP_201_CREATED)
def add_client(ride_id: int, payload: ClientSeatCreate, session: WriteSessionDep, creds: CredsDep):
    """The driver (or an admin) gives a seat to a client: someone from outside
    the firm, with no account. The seat counts like any other, the name is
    only a label, and nobody is told anything: the client is not in Karpul."""
    user = require_user(session, creds)
    ride = get_ride_or_404(session, ride_id, user)
    if not may_run(user, ride):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the driver or an admin can give a seat to a client")
    if ride.ride_date < date.today():
        raise HTTPException(status.HTTP_409_CONFLICT, "That day is already over")
    if len(ride.bookings) >= ride.seats:
        raise HTTPException(status.HTTP_409_CONFLICT, "No free seats left")
    pickup = pickup_or_422(ride, payload.pickup)
    ride.bookings.append(
        Booking(  # type: ignore[arg-type]
            ride_id=ride.id,
            passenger_name=payload.name,
            pickup=pickup,
            added_by_id=user.id,
            client=True,
            client_company=payload.company,
            client_phone=payload.phone or "",
        )
    )
    if on_behalf(user, ride):
        audit.record(session, user, "seat_added", ride.driver_name, ride=ride, changes=[("passenger", None, payload.name)])
    session.commit()
    session.refresh(ride)
    ride_saved(ride, created=False)
    return to_ride_read_dict(ride)


@router.get("/{ride_id}/clients", response_model=list[ClientContact])
def client_contacts(ride_id: int, session: SessionDep, creds: CredsDep):
    """The clients' phone numbers, for whoever runs the ride: the board
    carries the names to everyone, the numbers to nobody."""
    user = require_user(session, creds)
    ride = get_ride_or_404(session, ride_id, user)
    if not may_run(user, ride):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the driver or an admin can see a client's phone number")
    return [{"booking_id": b.id, "phone": b.client_phone} for b in ride.bookings if b.client and b.client_phone]


@router.get("/{ride_id}/bookings", response_model=list[BookingRead])
def list_bookings(ride_id: int, session: SessionDep, creds: CredsDep):
    user = require_user(session, creds)
    return get_ride_or_404(session, ride_id, user).bookings


@router.patch("/{ride_id}/bookings/{booking_id}", response_model=RideRead)
def move_booking(
    ride_id: int, booking_id: int, payload: BookingUpdate, session: WriteSessionDep, creds: CredsDep
):
    """Change where a passenger gets in. The passenger themself, or whoever may
    manage the seats, can do it."""
    user = require_user(session, creds)
    ride = get_ride_or_404(session, ride_id, user)
    booking = next((b for b in ride.bookings if b.id == booking_id), None)
    if booking is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    if not is_passenger(user, booking) and not may_manage_seats(ride, user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the passenger or the driver can change this booking")
    added = _new_stop(session, ride, user, payload.pickup, payload.new_stop)
    pickup = added if added is not None else pickup_or_422(ride, payload.pickup)
    if pickup != booking.pickup:
        # "I'm here" was said of the old place.
        booking.here_at = None
    booking.pickup = pickup
    session.add(booking)
    session.add(ride)
    session.commit()
    session.refresh(ride)
    ride_saved(ride, created=False)
    if added and not is_driver(user, ride):
        notify(session, [ride.driver_id], "stop_added", ride, name=booking.passenger_name, place=added)
    return to_ride_read_dict(ride)


def _booking_or_404(ride: Ride, booking_id: int) -> Booking:
    booking = next((b for b in ride.bookings if b.id == booking_id), None)
    if booking is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    return booking


@router.post("/{ride_id}/bookings/{booking_id}/here", response_model=RideRead)
def at_pickup(ride_id: int, booking_id: int, session: WriteSessionDep, creds: CredsDep):
    """The passenger's one tap on the day: "I'm at the pickup point". The
    driver is pushed `passenger_here` and the card shows it to the whole car.
    Only the passenger says it, and only for themself."""
    user = require_user(session, creds)
    ride = get_ride_or_404(session, ride_id, user)
    booking = _booking_or_404(ride, booking_id)
    if not is_passenger(user, booking):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the passenger can say they are at the pickup point")
    if ride.ride_date != date.today():
        raise HTTPException(status.HTTP_409_CONFLICT, "You can only be at the pickup point on the day of the ride")
    if booking.here_at is not None:
        return to_ride_read_dict(ride)
    ratelimit.spend("here", user.id)
    booking.here_at = utcnow()
    session.add(booking)
    session.commit()
    session.refresh(ride)
    ride_saved(ride, created=False)
    if not ride.needs_driver:
        notify(session, [ride.driver_id], "passenger_here", ride, name=booking.passenger_name, place=booking.pickup or ride.origin)
    return to_ride_read_dict(ride)


@router.delete("/{ride_id}/bookings/{booking_id}/here", response_model=RideRead)
def not_at_pickup(ride_id: int, booking_id: int, session: WriteSessionDep, creds: CredsDep):
    """Take "I'm at the pickup point" back (a tap by mistake). Nobody is pushed."""
    user = require_user(session, creds)
    ride = get_ride_or_404(session, ride_id, user)
    booking = _booking_or_404(ride, booking_id)
    if not is_passenger(user, booking):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the passenger can say they are at the pickup point")
    if booking.here_at is not None:
        booking.here_at = None
        session.add(booking)
        session.commit()
        session.refresh(ride)
        ride_saved(ride, created=False)
    return to_ride_read_dict(ride)


@router.put("/{ride_id}/bookings/{booking_id}/no-show", response_model=RideRead)
def mark_no_show(ride_id: int, booking_id: int, payload: NoShowIn, session: WriteSessionDep, creds: CredsDep):
    """Whoever runs the ride says a passenger did not turn up, or takes that
    back. Only once the ride has left: before that the seat is simply theirs.
    The passenger is told, so a mistake does not stand unnoticed, and the
    trip stops counting in the figures (`services.turned_up`)."""
    user = require_user(session, creds)
    ride = get_ride_or_404(session, ride_id, user)
    booking = _booking_or_404(ride, booking_id)
    if not may_run(user, ride):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the driver or an admin can say who did not turn up")
    if datetime.combine(ride.ride_date, ride.departure_time) > datetime.now():
        raise HTTPException(status.HTTP_409_CONFLICT, "This ride has not left yet")
    if booking.no_show == payload.no_show:
        return to_ride_read_dict(ride)
    booking.no_show = payload.no_show
    session.add(booking)
    if on_behalf(user, ride):
        audit.record(
            session, user, "seat_no_show", ride.driver_name, ride=ride,
            changes=[("passenger", *((None, booking.passenger_name) if payload.no_show else (booking.passenger_name, None)))],
        )
    session.commit()
    session.refresh(ride)
    ride_saved(ride, created=False)
    if payload.no_show and booking.passenger_id != user.id:
        notify(session, [booking.passenger_id], "no_show", ride, driver=user.display_name)
    return to_ride_read_dict(ride)


@router.post("/{ride_id}/stops", response_model=RideRead, status_code=status.HTTP_201_CREATED)
def create_stop(ride_id: int, payload: StopCreate, session: WriteSessionDep, creds: CredsDep):
    """The driver (or an admin) puts another pickup point on the route, before
    the origin or after it, without opening the whole edit form."""
    user = require_user(session, creds)
    ride = get_ride_or_404(session, ride_id, user)
    if not may_run(user, ride):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the driver or an admin can edit this ride")
    before = (ride.stops_before, ride.stops)
    add_stop(ride, payload.stop, payload.before, payload.index)
    if (ride.stops_before, ride.stops) == before:
        raise HTTPException(status.HTTP_409_CONFLICT, f"{payload.stop} is already on this ride's route")
    _pin_new_place(session, ride, payload.stop, payload.point)
    if on_behalf(user, ride):
        audit.record(session, user, "ride_edited", ride.driver_name, ride=ride, changes=[("stops", None, payload.stop)])
    session.add(ride)
    session.commit()
    session.refresh(ride)
    ride_saved(ride, created=False)
    if not is_driver(user, ride):
        notify(session, [ride.driver_id], "ride_changed", ride, driver=user.display_name)
    return to_ride_read_dict(ride)


def _new_stop(session: Session, ride: Ride, user: User, pickup: str, where: NewStop | None) -> str | None:
    """A passenger getting in (or moving) at a place that is not on the route
    yet adds it there, unless the driver switched that off; None when they did
    not ask for a new place. The pin they gave goes with it; a place already
    on the route keeps its own (only whoever runs the ride moves a pin)."""
    if where is None:
        return None
    route = (ride.stops_before, ride.stops)
    place = add_stop(ride, pickup, where.before, where.index)
    # A place already on the route is just a pickup, switch or no switch.
    if (ride.stops_before, ride.stops) != route:
        if not ride.passengers_add_stops and not may_run(user, ride):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "The driver does not take new pickup points on this ride")
        _pin_new_place(session, ride, place, where.point)
    return place


def _pin_new_place(session: Session, ride: Ride, place: str, point: Point | None) -> None:
    """A new place on the route: its pin, when one was given, else the pin
    everyone knows it by (an office, the car's home), and remembered."""
    if point is None:
        known = geo.known_point(session, place, ride.corporate_car)
        if known is not None:
            point = Point(**known)
    if point is None:
        return
    geo.pin(ride, place, point)
    if not ride.is_private:
        geo.learn(session, [place], geo.folded({place: point}))


@router.get("/{ride_id}/bookings/{booking_id}/reachable")
def seat_reachable(ride_id: int, booking_id: int, session: SessionDep, creds: CredsDep) -> dict[str, bool]:
    """Asked before taking someone out of the car: can a push reach them at
    all? Not when no browser of theirs has notifications on, and then the
    app says so, for the one taking the seat away to tell them some other way.
    Only for whoever may take the seat away."""
    user = require_user(session, creds)
    ride = get_ride_or_404(session, ride_id, user)
    booking = next((b for b in ride.bookings if b.id == booking_id), None)
    if booking is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    if not may_manage_seats(ride, user):
        detail = (
            "Only the passenger, the driver or another passenger in this car can remove this booking"
            if ride.passengers_manage
            else "Only the passenger or the driver can remove this booking"
        )
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail)
    if not may_take_out(ride, user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "In a shared car only an admin can take someone else out")
    push = vapid() is not None and booking.passenger_id is not None and (
        session.exec(select(PushSubscription.id).where(PushSubscription.user_id == booking.passenger_id)).first() is not None
    )
    return {"push": push}


@router.delete("/{ride_id}/bookings/{booking_id}", response_model=RideRead)
def leave_ride(ride_id: int, booking_id: int, session: WriteSessionDep, creds: CredsDep):
    """Take a seat out of the car. The seat goes to the first in the queue,
    if anyone is waiting."""
    user = require_user(session, creds)
    ride = get_ride_or_404(session, ride_id, user)
    booking = next((b for b in ride.bookings if b.id == booking_id), None)
    if booking is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    if booking.client:
        return _drop_client(session, ride, booking, user)
    themself = is_passenger(user, booking)
    if not themself and not may_manage_seats(ride, user):
        detail = (
            "Only the passenger, the driver or another passenger in this car can remove this booking"
            if ride.passengers_manage
            else "Only the passenger or the driver can remove this booking"
        )
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail)
    if not themself and not may_take_out(ride, user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "In a shared car only an admin can take someone else out")
    passenger, passenger_id = booking.passenger_name, booking.passenger_id
    told: tuple[int | None, int | None] = (None, None)
    if not themself:
        # Someone else's seat: a line in the thread for the whole car, and a
        # notice that waits in the app for the passenger and whoever put them in.
        told = notices.seat_taken(session, ride, booking, user)
        if on_behalf(user, ride):
            audit.record(session, user, "seat_removed", ride.driver_name, ride=ride, changes=[("passenger", passenger, None)])
    ride.bookings.remove(booking)
    session.delete(booking)
    # The driver's ask may have waited only on this passenger. Should it no
    # longer fit (the shared car taken since), it stays asked: leaving the car
    # never fails on it.
    # A suggestion goes with the passenger who made it.
    suggestion = proposal_of(ride)
    if suggestion is not None and suggestion.get("suggested") and suggestion.get("by_id") == passenger_id:
        ride.proposal = ""
    asked = ride.proposal
    try:
        settled = settle(session, ride)
    except HTTPException:
        ride.proposal, settled = asked, None
    if ride.needs_driver and not any(b.passenger_id is not None for b in ride.bookings):
        # The driver cancelled and nobody is left to ask: the car is free.
        # The answer still describes the ride, so the frontend can drop it.
        answer = to_ride_read_dict(ride)
        remove_rides(session, None, [ride], tell_driver=False)
        if not themself:
            _tell_taken_out(session, ride, user, passenger, told)
        return answer
    new_stops: list[Booking] = []
    promoted = promote_waitlist(session, ride, new_stops)
    session.commit()
    session.refresh(ride)
    ride_saved(ride, created=False)
    if settled is not None:
        notify(session, [ride.driver_id], "change_agreed", ride)
        tell_applied(session, ride, settled)
    if themself:
        notify(session, [ride.driver_id], "got_out", ride, name=passenger)
    else:
        _tell_taken_out(session, ride, user, passenger, told)
    if promoted:
        notify(session, [b.passenger_id for b in promoted], "seat_freed", ride, driver=ride.driver_name)
    # The queue's new places reach the route without the driver doing anything.
    for b in new_stops:
        notify(session, [ride.driver_id], "stop_added", ride, name=b.passenger_name, place=b.pickup)
    return to_ride_read_dict(ride)


def _drop_client(session: Session, ride: Ride, booking: Booking, user: User) -> dict:
    """A client's seat given back: by whoever runs the ride, nobody to tell
    but the queue."""
    if not may_run(user, ride):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the driver or an admin can take back a client's seat")
    if on_behalf(user, ride):
        audit.record(session, user, "seat_removed", ride.driver_name, ride=ride, changes=[("passenger", booking.passenger_name, None)])
    ride.bookings.remove(booking)
    session.delete(booking)
    new_stops: list[Booking] = []
    promoted = promote_waitlist(session, ride, new_stops)
    session.commit()
    session.refresh(ride)
    ride_saved(ride, created=False)
    if promoted:
        notify(session, [b.passenger_id for b in promoted], "seat_freed", ride, driver=ride.driver_name)
    for b in new_stops:
        notify(session, [ride.driver_id], "stop_added", ride, name=b.passenger_name, place=b.pickup)
    return to_ride_read_dict(ride)


def _tell_taken_out(session: Session, ride: Ride, by: User, passenger: str, told: tuple[int | None, int | None]) -> None:
    """After the commit: the passenger and whoever put them in hear who took
    the seat away, by push (never muted) and in the app."""
    told_passenger, adder = told
    if told_passenger is not None:
        notify(session, [told_passenger], "taken_out", ride, by=by.display_name)
    if adder is not None:
        notify(session, [adder], "guest_taken_out", ride, by=by.display_name, name=passenger)
    notices.published([told_passenger, adder])
