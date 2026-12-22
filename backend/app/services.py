"""Business rules shared by routers."""

import hashlib
import json
import secrets
import unicodedata
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta

from fastapi import HTTPException, status
from sqlalchemy.orm import object_session, selectinload
from sqlmodel import Session, col, func, or_, select

from .models import (
    Booking,
    CarType,
    CorporateCar,
    GroupMember,
    Guest,
    GuestGroup,
    PushSubscription,
    Ride,
    RideMessage,
    RideRequest,
    User,
    WaitlistEntry,
)
from .schemas import MAX_STOPS, Point


def new_calendar_token() -> str:
    return secrets.token_urlsafe(24)


def norm_name(name: str) -> str:
    """Whitespace-collapsed, casefolded: how two names are compared everywhere
    (the frontend mirrors it as `sameName` in lib/dates.ts)."""
    return " ".join(name.split()).casefold()


def fold_name(name: str) -> str:
    """`norm_name` with the diacritics dropped: "Blažić" and "Blazic" are one
    name here (the frontend mirrors it in `similarName`, lib/dates.ts)."""
    plain = unicodedata.normalize("NFKD", norm_name(name).replace("đ", "dj"))
    return "".join(c for c in plain if not unicodedata.combining(c))


def _edit_distance(a: str, b: str) -> int:
    row = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        prev, row[0] = row[0], i
        for j, cb in enumerate(b, 1):
            prev, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, prev + (ca != cb))
    return row[-1]


# How alike two folded names must be, 1 - edits / longer length, to count as
# one person typed two ways ("Nikola Stevic" and "Nikola Stević", "Pavle
# Cicmil" and "Pavle Čičmil", a dropped letter). Two colleagues who share only
# a first name stay well below it.
SIMILAR_NAME = 0.8


def name_likeness(a: str, b: str) -> float:
    """How alike two names are, 0 to 1: 1 - edits / longer length on the
    folded names, in whichever word order comes out closest."""
    fa, fb = fold_name(a), fold_name(b)
    if not fa or not fb:
        return 0.0
    variants = (fb, " ".join(sorted(fb.split())))
    fa_sorted = " ".join(sorted(fa.split()))
    return max(1 - _edit_distance(x, y) / max(len(x), len(y)) for x in (fa, fa_sorted) for y in variants)


def similar_names(a: str, b: str) -> bool:
    """Could these two names be the same person? Diacritics, case, spacing and
    the order of the words aside, they may differ by about one letter in five
    (`SIMILAR_NAME`). Mirrored by `similarName` in lib/dates.ts; keep both in step."""
    return name_likeness(a, b) >= SIMILAR_NAME


def stops_from_text(text: str) -> list[str]:
    """`Ride.stops` is one pickup point per line; the API shows a list."""
    return [line for line in text.split("\n") if line]


def stops_to_text(stops: list[str]) -> str:
    return "\n".join(stops)


def all_stops(ride: Ride) -> list[str]:
    """Every pickup point besides the origin, in the order the car reaches them."""
    return stops_from_text(ride.stops_before) + stops_from_text(ride.stops)


def load_points(text: str) -> dict[str, dict[str, float]]:
    # app/geo.py imports this module (fold_name), so it is reached late.
    from .geo import load

    return load(text)


def pin_point(ride: Ride, place: str, point: Point) -> None:
    from .geo import pin

    pin(ride, place, point)


def is_person(user: User, person_id: int | None, name: str) -> bool:
    """Is this row (a driver, a passenger) `user`? By account where the row has
    one; a row from before accounts that was never linked has only its name,
    compared the way names always were."""
    if person_id is not None:
        return person_id == user.id
    return norm_name(name) == user.name_key


def is_passenger(user: User, booking: Booking) -> bool:
    """Is this seat `user`'s? A client's seat is nobody's, whatever its name."""
    return not booking.client and is_person(user, booking.passenger_id, booking.passenger_name)


def account_for_name(session: Session, name: str) -> User | None:
    return session.exec(select(User).where(User.name_key == norm_name(name))).first()


@dataclass
class BoardExtras:
    """What a `RideRead` adds to the row, fetched once for a whole list:
    the drivers' mobile numbers and how many messages each ride has."""

    phones: dict[int, str] = field(default_factory=dict)
    message_counts: dict[int, int] = field(default_factory=dict)


def board_extras(session: Session, rides: list[Ride]) -> BoardExtras:
    """Two queries for any number of rides. A driver without an account or
    without a number is absent from `phones`."""
    extras = BoardExtras()
    driver_ids = {r.driver_id for r in rides if r.driver_id is not None}
    if driver_ids:
        rows = session.exec(
            select(User.id, User.phone).where(User.id.in_(driver_ids), User.phone.is_not(None))  # type: ignore[union-attr]
        ).all()
        extras.phones = {uid: phone for uid, phone in rows}
    ride_ids = [r.id for r in rides]
    if ride_ids:
        rows = session.exec(
            select(RideMessage.ride_id, func.count())
            .where(RideMessage.ride_id.in_(ride_ids))  # type: ignore[attr-defined]
            .group_by(RideMessage.ride_id)
        ).all()
        extras.message_counts = {rid: n for rid, n in rows}
    return extras


def to_ride_read_dict(ride: Ride, extras: BoardExtras | None = None) -> dict:
    """`extras` is `board_extras` for a whole list; without it they are looked
    up for this ride alone on the ride's own session."""
    if extras is None:
        session = object_session(ride)
        extras = board_extras(session, [ride]) if session is not None else BoardExtras()  # type: ignore[arg-type]
    data = ride.model_dump()
    data["stops"] = stops_from_text(ride.stops)
    data["stops_before"] = stops_from_text(ride.stops_before)
    data["driver_phone"] = extras.phones.get(ride.driver_id) if ride.driver_id is not None else None
    data["bookings"] = ride.bookings
    data["waitlist"] = ride.waitlist
    data["message_count"] = extras.message_counts.get(ride.id, 0)  # type: ignore[arg-type]
    data["free_seats"] = max(ride.seats - len(ride.bookings), 0)
    data["legs"] = ride.legs
    data["points"] = load_points(ride.points)
    data["proposal"] = json.loads(ride.proposal) if ride.proposal else None
    data["share_key"] = share_key(ride)
    data["guest_groups"] = ride_groups(ride) if ride.is_private else []
    return data


# How much of a share key says which ride it is; the rest says what its preview read.
SHARE_KEY_RIDE = 6


def share_key(ride: Ride) -> str:
    """What a ride's link carries after `?k=` (`/ride/{id}?k=...`).

    SQLite hands the id of a removed ride to the next one added, so an id
    alone can come to mean another ride, and a chat app keeps the preview it
    fetched for an address. The first `SHARE_KEY_RIDE` characters are the
    ride itself (its id and the moment it was added): a link whose key says
    another ride is a link to a ride that is gone (`same_ride`). The rest
    follows what the preview says, so a link copied after the ride changed is
    a new address and gets a new preview. Not a secret: it guards nothing."""
    made = ride.created_at.replace(tzinfo=None).isoformat()
    which = hashlib.sha256(f"{ride.id}|{made}".encode()).hexdigest()[:SHARE_KEY_RIDE]
    said = "|".join(
        [ride.name, ride.origin, ride.destination, str(ride.ride_date), str(ride.departure_time), ride.driver_name, str(ride.is_private)]
    )
    return which + hashlib.sha256(said.encode()).hexdigest()[:4]


def same_ride(ride: Ride, key: str | None) -> bool:
    """Whether a link's key (None: an address without one) still means `ride`."""
    return key is None or key[:SHARE_KEY_RIDE] == share_key(ride)[:SHARE_KEY_RIDE]


def guest_ids(session: Session, owner_id: int | None) -> set[int]:
    """The accounts on `owner_id`'s guest list: who gets into their private rides."""
    if owner_id is None:
        return set()
    return set(session.exec(select(Guest.guest_id).where(Guest.owner_id == owner_id)).all())


def host_ids(session: Session, user_id: int | None) -> set[int]:
    """The accounts whose guest list `user_id` is on: whose private rides they see."""
    if user_id is None:
        return set()
    return set(session.exec(select(Guest.owner_id).where(Guest.guest_id == user_id)).all())


def ride_groups(ride: Ride) -> list[int]:
    """Which of the driver's lists a private ride is for (`Ride.guest_groups`):
    group ids, 0 standing for the guest list itself."""
    text = ride.guest_groups
    if not text:
        return [0]
    return [int(part) for part in text.split(",") if part.isdigit()]


def groups_to_text(groups: list[int] | None) -> str:
    """The column for a chosen set of lists: None is the guest list alone, an
    empty choice is nobody (never, by accident, the guest list)."""
    if groups is None:
        return ""
    return ",".join(str(g) for g in sorted(set(groups))) or "-"


def ride_guest_ids(session: Session, ride: Ride) -> set[int]:
    """The accounts a private ride is for: the driver's guest list and the
    members of the driver's groups, whichever the ride names. A group id only
    counts while it is the driver's own (ids are handed on)."""
    if ride.driver_id is None:
        return set()
    chosen = ride_groups(ride)
    ids = guest_ids(session, ride.driver_id) if 0 in chosen else set()
    named = [g for g in chosen if g]
    if named:
        ids.update(
            session.exec(
                select(GroupMember.user_id)
                .join(GuestGroup, col(GuestGroup.id) == GroupMember.group_id)
                .where(GuestGroup.owner_id == ride.driver_id, col(GroupMember.group_id).in_(named))
            ).all()
        )
    return ids


@dataclass(frozen=True)
class Invites:
    """What one account is let into, asked once for a whole list of rides:
    the drivers whose guest list it is on, and the groups it is in, each with
    its owner."""

    hosts: frozenset[int]
    groups: frozenset[tuple[int, int]]

    def covers(self, ride: Ride) -> bool:
        if ride.driver_id is None:
            return False
        return any(
            (ride.driver_id in self.hosts) if g == 0 else ((ride.driver_id, g) in self.groups) for g in ride_groups(ride)
        )


def invites(session: Session, user_id: int | None) -> Invites:
    if user_id is None:
        return Invites(frozenset(), frozenset())
    groups = session.exec(
        select(GuestGroup.owner_id, GuestGroup.id)
        .join(GroupMember, col(GroupMember.group_id) == GuestGroup.id)
        .where(GroupMember.user_id == user_id)
    ).all()
    return Invites(frozenset(host_ids(session, user_id)), frozenset((o, g) for o, g in groups))  # type: ignore[misc]


def check_groups(session: Session, driver_id: int | None, groups: list[int] | None) -> None:
    """A ride names only its driver's own groups."""
    named = {g for g in groups or [] if g}
    if not named:
        return
    own = set(session.exec(select(GuestGroup.id).where(GuestGroup.owner_id == driver_id)).all())
    if any(g < 0 for g in groups or []) or not named <= own:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "A private ride is for your own guest groups")


def drop_unlisted_waiters(session: Session, ride: Ride) -> bool:
    """A private ride's queue holds only the driver's guests: whoever queued
    before the ride went private, or was taken off the list since, stops
    waiting. Returns whether anyone went."""
    if not ride.is_private or not ride.waitlist:
        return False
    guests = ride_guest_ids(session, ride)
    gone = [e for e in ride.waitlist if e.user_id not in guests]
    for entry in gone:
        ride.waitlist.remove(entry)
        session.delete(entry)
    return bool(gone)


def ride_to_create_dict(ride: Ride) -> dict:
    """The stored ride as a `RideCreate` payload, for PATCH to merge onto."""
    data = ride.model_dump()
    data["stops"] = stops_from_text(ride.stops)
    data["stops_before"] = stops_from_text(ride.stops_before)
    data["points"] = load_points(ride.points)
    data["guest_groups"] = ride_groups(ride) if ride.guest_groups else None
    return data


def weekly_dates(first: date, until: date | None) -> list[date]:
    """`first`, then every seventh day up to and including `until`."""
    if until is None:
        return [first]
    out = []
    d = first
    while d <= until:
        out.append(d)
        d += timedelta(days=7)
    return out


def pickup_or_422(ride: Ride, pickup: str) -> str:
    """"" is the origin; anything else has to be one of the ride's stops."""
    if not pickup or norm_name(pickup) == norm_name(ride.origin):
        return ""
    for stop in all_stops(ride):
        if norm_name(stop) == norm_name(pickup):
            return stop
    raise HTTPException(422, "Pickup must be the ride's origin or one of its stops")


def on_route(ride: Ride, place: str) -> str | None:
    """The pickup `place` is on the ride's route ("" the origin, else the stop
    as written), or None when it is somewhere new. The destination is a 422."""
    if not place or norm_name(place) == norm_name(ride.origin):
        return ""
    for stop in all_stops(ride):
        if norm_name(stop) == norm_name(place):
            return stop
    if norm_name(place) == norm_name(ride.destination):
        raise HTTPException(422, "A pickup point cannot be the destination")
    return None


def add_stop(ride: Ride, place: str, before: bool, index: int | None) -> str:
    """Put `place` on the ride's route as a pickup point and return the pickup
    to book (`pickup_or_422`'s answer). A place already on the route is just
    that place: the origin or the stop where it already is.

    `before` puts it into the stops before the origin, else into the ones
    after it, at `index` in that list (None or past the end: last)."""
    known = on_route(ride, place)
    if known is not None:
        return known
    if len(all_stops(ride)) >= MAX_STOPS:
        raise HTTPException(409, f"This ride already has {MAX_STOPS} pickup points")
    field = "stops_before" if before else "stops"
    stops = stops_from_text(getattr(ride, field))
    stops.insert(len(stops) if index is None else min(index, len(stops)), place)
    setattr(ride, field, stops_to_text(stops))
    return place


def drop_orphaned_pickups(ride: Ride) -> None:
    """After the driver edits the stops, a passenger waiting at a stop that no
    longer exists is moved back to the origin."""
    stops = {norm_name(s) for s in all_stops(ride)}
    for b in ride.bookings:
        if b.pickup and norm_name(b.pickup) not in stops:
            b.pickup = ""


def _overlaps(a_start: time, a_end: time | None, b_start: time, b_end: time | None) -> bool:
    """Two rides on the same day overlap if their [departure, return) windows intersect.

    The windows are half-open on purpose: the same car may be handed over back to
    back within a day, so a ride returning at 12:00 does not block one leaving at
    12:00. A ride without a return time has no handover point and is treated as
    occupying the car until end of day.
    """
    a_end = a_end or time.max
    b_end = b_end or time.max
    return a_start < b_end and b_start < a_end


def corporate_car_label(car: CorporateCar) -> str:
    """How a pool car is written on a ride row: `Mazda 6e (BG-123-XY)`."""
    return f"{car.name} ({car.plate})"


def relabel_rides_for_car(session: Session, car: CorporateCar) -> int:
    """Push a renamed / re-plated car out to the rides that already reference it.

    `Ride.car_name` is a denormalised label, so without this an admin rename
    leaves the board showing the old name and plate on every existing ride.
    Returns the number of rides touched; the caller commits.
    """
    label = corporate_car_label(car)
    stmt = select(Ride).where(
        Ride.corporate_car_id == car.id,
        Ride.car_type == CarType.corporate,
        Ride.car_name != label,
    )
    stale = list(session.exec(stmt))
    for ride in stale:
        ride.car_name = label
        session.add(ride)
    return len(stale)


def rename_person(session: Session, user: User, new_name: str) -> list[Ride]:
    """Carry a renamed account's new name onto every row that shows it.

    Rides, seats, waiting places, messages and requests point at the account
    (`driver_id`, `passenger_id`, ...), so who is who never depends on the
    name; but each also keeps the name as it is shown on the board, and those
    have to follow or colleagues would see the old one. Returns the rides
    whose rows changed, so the caller can publish them after committing.
    """
    touched: dict[int, Ride] = {}

    def touch(ride_id: int) -> None:
        ride = session.get(Ride, ride_id)
        if ride is not None:
            touched[ride_id] = ride

    for ride in session.exec(select(Ride).where(Ride.driver_id == user.id)).all():
        if ride.driver_name != new_name:
            ride.driver_name = new_name
            session.add(ride)
            touch(ride.id)  # type: ignore[arg-type]
    for ride in session.exec(select(Ride).where(Ride.added_by_id == user.id)).all():
        if ride.added_by_name != new_name:
            ride.added_by_name = new_name
            session.add(ride)
            touch(ride.id)  # type: ignore[arg-type]
    for booking in session.exec(select(Booking).where(Booking.passenger_id == user.id)).all():
        if booking.passenger_name != new_name:
            booking.passenger_name = new_name
            session.add(booking)
            touch(booking.ride_id)
    for entry in session.exec(select(WaitlistEntry).where(WaitlistEntry.user_id == user.id)).all():
        if entry.name != new_name:
            entry.name = new_name
            session.add(entry)
            touch(entry.ride_id)
    for message in session.exec(select(RideMessage).where(RideMessage.author_id == user.id)).all():
        message.author_name = new_name
        session.add(message)
    for request in session.exec(select(RideRequest).where(RideRequest.user_id == user.id)).all():
        request.name = new_name
        session.add(request)
    for sub in session.exec(select(PushSubscription).where(PushSubscription.user_id == user.id)).all():
        sub.user_name = norm_name(new_name)
        session.add(sub)
    return list(touched.values())


def claim_rows(session: Session, user: User) -> list[Ride]:
    """A new account takes over the rows that already go by its name and
    belong to nobody: rides and seats from before accounts, or a seat a driver
    gave this colleague by name before they registered. `User.name_key` is
    unique, so nobody else can answer to that name. Returns the rides touched."""
    touched: dict[int, Ride] = {}
    for ride in session.exec(select(Ride).where(Ride.driver_id.is_(None))).all():  # type: ignore[union-attr]
        if norm_name(ride.driver_name) == user.name_key:
            ride.driver_id = user.id
            session.add(ride)
            touched[ride.id] = ride  # type: ignore[index]
    for booking in session.exec(select(Booking).where(Booking.passenger_id.is_(None), Booking.client == False)).all():  # type: ignore[union-attr]  # noqa: E712
        if norm_name(booking.passenger_name) == user.name_key:
            booking.passenger_id = user.id
            session.add(booking)
            ride = session.get(Ride, booking.ride_id)
            if ride is not None:
                touched[ride.id] = ride  # type: ignore[index]
    return list(touched.values())


def claim_driver_rides(session: Session, user: User, name: str) -> list[Ride]:
    """Make `user` the driver of every ride that goes by `name` and belongs to
    no account (the shared car's paper log, a ride from before accounts), with
    their stretches at the wheel, under the account's own name. A ride they sit
    in as a passenger is left alone: nobody drives their own seat. Returns the
    rides it changed."""
    key = norm_name(name)
    claimed = []
    for ride in session.exec(select(Ride).where(Ride.driver_id.is_(None))).all():  # type: ignore[union-attr]
        if norm_name(ride.driver_name) != key or any(is_passenger(user, b) for b in ride.bookings):
            continue
        ride.driver_id = user.id
        ride.driver_name = user.display_name
        for leg in ride.legs:
            if leg.driver_id is None and norm_name(leg.driver_name) == key:
                leg.driver_id = user.id
                leg.driver_name = user.display_name
                session.add(leg)
        session.add(ride)
        claimed.append(ride)
    return claimed


def seat_elsewhere(session: Session, user_id: int, ride_date: date, exclude_ride_id: int | None) -> bool:
    """Does this person already sit in another car that day? (The rule is
    `ensure_free_seat_day` / `ensure_free_to_drive`.)"""
    riding = session.exec(
        select(Booking.id)
        .join(Ride, Ride.id == Booking.ride_id)  # type: ignore[arg-type]
        .where(Ride.ride_date == ride_date, Booking.passenger_id == user_id, Ride.id != exclude_ride_id)
    ).first()
    return riding is not None


def driving_elsewhere(session: Session, user_id: int, ride_date: date, exclude_ride_id: int | None) -> bool:
    """Does this person drive another ride that day?"""
    driving = session.exec(
        select(Ride.id).where(Ride.ride_date == ride_date, Ride.driver_id == user_id, Ride.id != exclude_ride_id)
    ).first()
    return driving is not None


def seated_elsewhere(session: Session, user_id: int, ride_date: date, exclude_ride_id: int | None) -> bool:
    """Is this person already driving, or sitting in, another car that day?"""
    return driving_elsewhere(session, user_id, ride_date, exclude_ride_id) or seat_elsewhere(
        session, user_id, ride_date, exclude_ride_id
    )


def ensure_free_seat_day(session: Session, user_id: int, name: str, ride_date: date, exclude_ride_id: int | None) -> None:
    """One car a day, for a seat: 409 when the person already sits in, or
    drives, another car that day. (Driving two rides of your own, there and
    back, is not this rule's business.)"""
    if seat_elsewhere(session, user_id, ride_date, exclude_ride_id):
        raise HTTPException(status.HTTP_409_CONFLICT, f"{name} already has a seat in another car that day")
    if driving_elsewhere(session, user_id, ride_date, exclude_ride_id):
        raise HTTPException(status.HTTP_409_CONFLICT, f"{name} drives another car that day")


def ensure_free_to_drive(session: Session, user_id: int, name: str, ride_date: date, exclude_ride_id: int | None) -> None:
    """The same rule from the wheel: nobody drives a ride on a day they have
    a seat in another car."""
    if seat_elsewhere(session, user_id, ride_date, exclude_ride_id):
        raise HTTPException(status.HTTP_409_CONFLICT, f"{name} already has a seat in another car that day")


def leave_waitlists_that_day(session: Session, user_id: int, ride_date: date) -> list[Ride]:
    """Someone who got a seat stops waiting for one in the cars that day.
    Returns the rides whose queue changed."""
    entries = session.exec(
        select(WaitlistEntry)
        .join(Ride, Ride.id == WaitlistEntry.ride_id)  # type: ignore[arg-type]
        .where(WaitlistEntry.user_id == user_id, Ride.ride_date == ride_date)
    ).all()
    rides = []
    for entry in entries:
        ride = entry.ride
        ride.waitlist.remove(entry)
        session.delete(entry)
        rides.append(ride)
    return rides


def promote_waitlist(session: Session, ride: Ride, new_stops: list[Booking] | None = None) -> list[Booking]:
    """Fill the ride's free seats from its queue, first come first served.

    Someone at the head of the queue who meanwhile drives, or sits in, this
    ride or another car that day has found their way and is dropped instead.
    A pickup point the driver has since removed falls back to the origin. A
    new place someone asked for goes on the route now, while the driver still
    takes passengers' places and there is room; else they get in at the origin
    too. Those bookings are also added to `new_stops`, for telling the driver.
    Returns the new bookings (flushed, so they have ids); the caller commits
    and tells the people in them.
    """
    promoted: list[Booking] = []
    # A private ride's queue is the guest list's (it may have gone private, or
    # the list shorter, since they queued).
    drop_unlisted_waiters(session, ride)
    while ride.waitlist and len(ride.bookings) < ride.seats:
        entry = ride.waitlist[0]
        ride.waitlist.remove(entry)
        session.delete(entry)
        if entry.user_id == ride.driver_id or any(b.passenger_id == entry.user_id for b in ride.bookings):
            continue
        if seated_elsewhere(session, entry.user_id, ride.ride_date, ride.id):
            continue
        pickup = on_route(ride, entry.pickup) if norm_name(entry.pickup) != norm_name(ride.destination) else ""
        added = False
        if pickup is None:
            pickup = ""
            if entry.new_stop_before is not None and ride.passengers_add_stops and len(all_stops(ride)) < MAX_STOPS:
                pickup = add_stop(ride, entry.pickup, entry.new_stop_before, entry.new_stop_index)
                added = True
                if entry.new_stop_lat is not None and entry.new_stop_lng is not None:
                    pin_point(ride, pickup, Point(lat=entry.new_stop_lat, lng=entry.new_stop_lng))
        booking = Booking(
            ride_id=ride.id,  # type: ignore[arg-type]
            passenger_id=entry.user_id,
            passenger_name=entry.name,
            pickup=pickup,
        )
        ride.bookings.append(booking)
        promoted.append(booking)
        if added and new_stops is not None:
            new_stops.append(booking)
    session.flush()
    return promoted


def resolve_corporate_car(session: Session, car_id: int) -> CorporateCar:
    car = session.get(CorporateCar, car_id)
    if car is None or not car.active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Corporate car not found")
    return car


# A shared car is rationed per driver: this many rides a week (Mon to Sun) and
# a day, pending and approved ones counted. Past that an admin has to approve.
# An admin sets how many under Usage (fleet.DEFAULTS: one a week, one a day),
# and a person can have their own week's share (`User.shared_per_week`).
LIMIT_WEEK = "You already have a shared car this week. An admin can approve another"
LIMIT_DAY = "You already have a shared car that day. An admin can approve another"
# Nor may a driver's shared-car rides join up into one stretch longer than this
# (a ride left with no return holds the car to midnight, and the next day's
# ride from 00:00 carries straight on). Rides are same-day, so one ride alone
# is at most 24 hours: it takes two that meet.
# (`share_max_hours`, 24 unless an admin changed it.)


def limit_stretch(hours: int) -> str:
    return f"That keeps a shared car with you for more than {hours} hours in a row. An admin can approve it"


LIMIT_STRETCH = limit_stretch(24)


def shared_car_use(session: Session, driver_id: int, day: date, exclude_ride_id: int | None = None) -> tuple[int, int]:
    """How many shared-car rides the driver already has in `day`'s week and on
    `day` itself, whatever their approval. A ride they cancelled into
    `needs_driver` is not theirs any more."""
    monday = day - timedelta(days=day.weekday())
    stmt = select(Ride.ride_date).where(
        Ride.driver_id == driver_id,
        Ride.car_type == CarType.corporate,
        Ride.ride_date >= monday,
        Ride.ride_date <= monday + timedelta(days=6),
        col(Ride.needs_driver).is_(False),
    )
    if exclude_ride_id is not None:
        stmt = stmt.where(Ride.id != exclude_ride_id)
    dates = list(session.exec(stmt))
    return len(dates), sum(1 for d in dates if d == day)


def _span(day: date, departure: time, return_time: time | None) -> tuple[datetime, datetime]:
    """When a ride holds its car: from departure to its return, or to midnight
    without one (as `ensure_car_available` reads it)."""
    start = datetime.combine(day, departure)
    end = datetime.combine(day, return_time) if return_time else datetime.combine(day + timedelta(days=1), time())
    return start, end


def shared_car_stretch(
    session: Session, driver_id: int, day: date, departure: time, return_time: time | None, exclude_ride_id: int | None = None
) -> timedelta:
    """How long the driver would have a shared car without a break, counting
    this ride and every shared-car ride of theirs that meets or overlaps it,
    one after another, whatever its approval and whichever car it is in.

    The day either side is all it needs to look at: a chain reaching further
    covers a whole neighbouring day, which is already past 24 hours.
    """
    stmt = select(Ride).where(
        Ride.driver_id == driver_id,
        Ride.car_type == CarType.corporate,
        Ride.ride_date >= day - timedelta(days=1),
        Ride.ride_date <= day + timedelta(days=1),
        col(Ride.needs_driver).is_(False),
    )
    if exclude_ride_id is not None:
        stmt = stmt.where(Ride.id != exclude_ride_id)
    others = sorted(_span(r.ride_date, r.departure_time, r.return_time) for r in session.exec(stmt))
    start, end = _span(day, departure, return_time)
    grown = True
    while grown:
        grown = False
        for a, b in others:
            if a <= end and start <= b and (a < start or b > end):
                start, end, grown = min(start, a), max(end, b), True
    return end - start


def over_shared_car_share(
    session: Session,
    driver_id: int,
    day: date,
    departure: time,
    return_time: time | None,
    exclude_ride_id: int | None = None,
) -> str | None:
    """The reason a shared-car ride on `day` is past the driver's share, or
    None while it is within it. The day's text wins, being the nearer one."""
    from .fleet import setting

    driver = session.get(User, driver_id)
    per_week = driver.shared_per_week if driver is not None and driver.shared_per_week is not None else setting(session, "share_per_week")
    per_day = setting(session, "share_per_day")
    hours = setting(session, "share_max_hours")
    week, same_day = shared_car_use(session, driver_id, day, exclude_ride_id)
    if same_day >= per_day:
        return LIMIT_DAY
    if week >= per_week:
        return LIMIT_WEEK
    if shared_car_stretch(session, driver_id, day, departure, return_time, exclude_ride_id) > timedelta(hours=hours):
        return limit_stretch(hours)
    return None


def ensure_car_available(
    session: Session,
    car_id: int,
    ride_date: date,
    departure: time,
    return_time: time | None,
    exclude_ride_id: int | None = None,
) -> None:
    from .fleet import block_on

    if block_on(session, car_id, ride_date) is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "That car is out of service that day")
    stmt = select(Ride).where(
        Ride.corporate_car_id == car_id,
        Ride.ride_date == ride_date,
        Ride.car_type == CarType.corporate,
    )
    for other in session.exec(stmt):
        # A ride waiting for an admin holds nothing yet: the slot is free until
        # it is approved, and approving checks it again (routers/drivers.approve_ride).
        if other.id == exclude_ride_id or other.approval == "pending":
            continue
        if _overlaps(departure, return_time, other.departure_time, other.return_time):
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"That corporate car is already booked by {other.driver_name} "
                f"from {other.departure_time:%H:%M}"
                + (f" to {other.return_time:%H:%M}" if other.return_time else "")
                + " that day",
            )


def ensure_not_released(session: Session, car_id: int | None, ride_date: date, driver_id: int | None) -> None:
    """Refuse a driver the shared car on a day they removed a ride in it that
    had passengers (`CarRelease`). Not for an admin's own booking: the caller
    decides that."""
    from .models import CarRelease

    if car_id is None or driver_id is None:
        return
    stmt = select(CarRelease.id).where(
        CarRelease.corporate_car_id == car_id, CarRelease.ride_date == ride_date, CarRelease.user_id == driver_id
    )
    if session.exec(stmt).first() is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "You removed a ride with passengers in this car that day; only an admin can book it for you again",
        )


# --- History and figures ---------------------------------------------------


def _rides_between(session: Session, start: date, end: date) -> list[Ride]:
    stmt = (
        select(Ride)
        .where(Ride.ride_date >= start, Ride.ride_date <= end)
        .options(selectinload(Ride.bookings))  # type: ignore[arg-type]
        .order_by(Ride.ride_date, Ride.departure_time, Ride.id)
    )
    return list(session.exec(stmt).all())


def rides_of(session: Session, user: User, start: date, end: date) -> list[Ride]:
    """Every ride `user` drives or sits in between `start` and `end`, in board order."""
    seated = select(Booking.ride_id).where(Booking.passenger_id == user.id)
    stmt = (
        select(Ride)
        .where(
            Ride.ride_date >= start,
            Ride.ride_date <= end,
            or_(Ride.driver_id == user.id, Ride.id.in_(seated)),  # type: ignore[union-attr,arg-type]
        )
        .options(selectinload(Ride.bookings))  # type: ignore[arg-type]
        .order_by(Ride.ride_date, Ride.departure_time, Ride.id)
    )
    return list(session.exec(stmt).all())


def _working_days(start: date, end: date) -> int:
    n = 0
    d = start
    while d <= end:
        if d.weekday() < 5:
            n += 1
        d += timedelta(days=1)
    return n


CO2_KG_PER_KM = 0.17
"""What one kilometre of a car on the road puts out, roughly: the average of
the cars on Europe's roads, not of the one in the ride. Good enough for a
figure that only ever says *about*."""
FUEL_L_PER_KM = 0.07
"""And what it burns: 7 l per 100 km."""


def turned_up(ride: Ride) -> list[Booking]:
    """The colleagues who rode: everyone in the car but those the driver
    marked as not having turned up, and the clients, who are nobody's figures."""
    return [b for b in ride.bookings if not b.no_show and not b.client]


def impact(rides: list[Ride], user_id: int | None = None, fuel_price: float | None = None) -> dict:
    """The car trips the rides took off the road, and what they would have put out.

    Every passenger in a ride is one car that stayed at home for the ride's
    one-way distance. With `user_id`, that trip is split half and half between
    the driver and the passenger, so adding up everyone's figure gives the
    team's and nobody's trip is counted twice; without it, the whole of it.
    Rides with no distance count 0, so this is a floor, like *km shared*.
    A passenger who did not turn up (`Booking.no_show`) is no car left at home.
    """
    km = 0.0
    for r in rides:
        dist = r.distance_km or 0
        if user_id is None:
            km += dist * len(turned_up(r))
        elif r.driver_id == user_id:
            km += dist * len(turned_up(r)) / 2
        else:
            km += dist / 2
    return {
        "car_km_avoided": round(km, 1),
        "co2_kg": round(km * CO2_KG_PER_KM, 1),
        "fuel_l": round(km * FUEL_L_PER_KM, 1),
        # What that fuel comes to at the official price (app/fleet.py), when known.
        "fuel_rsd": round(km * FUEL_L_PER_KM * fuel_price) if fuel_price is not None else None,
    }


def person_stats(session: Session, user: User, today: date | None = None) -> dict:
    """What `user` has shared: rides driven and ridden, people carried and the
    kilometres driven together, this month and all time, plus the past rides.

    "km shared" is the one-way distance of every ride the person was in,
    driver or passenger (the drivers set the distance; rides without one count
    as 0). A return ride is not doubled: the figure is a floor, not a claim.
    """
    from .fleet import price_on, setting

    today = today or date.today()
    # A ride this person had a seat in and did not turn up for is not theirs.
    rides = [
        r
        for r in rides_of(session, user, date(2000, 1, 1), today)
        if not any(b.no_show and b.passenger_id == user.id for b in r.bookings)
    ]
    month_start = today.replace(day=1)
    price = price_on(session, today, setting(session, "allowance_fuel"))

    def bucket(subset: list[Ride]) -> dict:
        driven = [r for r in subset if r.driver_id == user.id]
        ridden = [r for r in subset if r.driver_id != user.id]
        return {
            "rides_driven": len(driven),
            "rides_ridden": len(ridden),
            "people_carried": sum(len(turned_up(r)) for r in driven),
            "km_shared": round(sum(r.distance_km or 0 for r in subset), 1),
            **impact(subset, user.id, price),
        }

    history = [
        {
            "id": r.id,
            "ride_date": r.ride_date,
            "departure_time": r.departure_time,
            "driver_name": r.driver_name,
            "car_name": r.car_name,
            "origin": r.origin,
            "destination": r.destination,
            "role": "driver" if r.driver_id == user.id else "passenger",
            "passengers": len(turned_up(r)),
            "distance_km": r.distance_km,
        }
        for r in reversed(rides)
    ]
    return {"month": bucket([r for r in rides if r.ride_date >= month_start]), "all": bucket(rides), "history": history[:100]}


def _hours_out(r: Ride) -> tuple[float, float]:
    """When a ride holds its car, in hours from midnight: no return holds it to
    the end of the day, as `ensure_car_available` counts it."""
    start = r.departure_time.hour + r.departure_time.minute / 60
    end = 24.0 if r.return_time is None else r.return_time.hour + r.return_time.minute / 60
    return start, max(end, start)


def usage_heat(rides: list[Ride]) -> tuple[dict[str, float], list[list[int]]]:
    """A car's heatmaps: the hours it was out on each day it went out, and per
    weekday (Monday first) and hour of the day, on how many days it was out in
    that hour (any part of it). Overlapping rides on a day count once."""
    spans: dict[date, list[tuple[float, float]]] = defaultdict(list)
    for r in rides:
        spans[r.ride_date].append(_hours_out(r))
    per_day: dict[str, float] = {}
    by_hour = [[0] * 24 for _ in range(7)]
    for day, items in spans.items():
        items.sort()
        merged: list[list[float]] = []
        for s, e in items:
            if merged and s <= merged[-1][1]:
                merged[-1][1] = max(merged[-1][1], e)
            else:
                merged.append([s, e])
        per_day[day.isoformat()] = round(sum(e - s for s, e in merged), 2)
        for h in range(24):
            if any(s < h + 1 and h < e for s, e in merged):
                by_hour[day.weekday()][h] += 1
    return per_day, by_hour


def corporate_usage(session: Session, days: int, today: date | None = None, history_limit: int | None = 200) -> dict:
    """How the pool cars were used over the last `days` days (today included):
    per car the rides, the days it went out, the drivers and passengers, the
    kilometres, when it last went out, what is booked ahead, and its use rate
    (days out over the working days in the window plus the weekend days it went
    out, so a car out at the weekend counts as used and the rate never passes
    100%). Plus the recent rides as history.
    """
    from .fleet import price_on, setting

    today = today or date.today()
    start = today - timedelta(days=days - 1)
    working = max(_working_days(start, today), 1)
    cars = list(session.exec(select(CorporateCar).order_by(CorporateCar.name)).all())
    window = list(_rides_between(session, start, today))
    past = [r for r in window if r.car_type == CarType.corporate]
    ahead = [
        r
        for r in _rides_between(session, today + timedelta(days=1), today + timedelta(days=92))
        if r.car_type == CarType.corporate
    ]
    by_car: dict[int | None, list[Ride]] = defaultdict(list)
    for r in past:
        by_car[r.corporate_car_id].append(r)
    ahead_by_car: dict[int | None, int] = defaultdict(int)
    for r in ahead:
        ahead_by_car[r.corporate_car_id] += 1

    rows = []
    for car in cars:
        rides = by_car.get(car.id, [])
        dates = {r.ride_date for r in rides}
        days_used = len(dates)
        weekend_days = sum(1 for d in dates if d.weekday() >= 5)
        per_day, by_hour = usage_heat(rides)
        rows.append(
            {
                "car": {"id": car.id, "name": car.name, "plate": car.plate, "passenger_seats": car.passenger_seats, "active": car.active, "home": car.home},
                "rides": len(rides),
                "days_used": days_used,
                "use_rate": round(days_used / (working + weekend_days), 3),
                "drivers": len({r.driver_id or norm_name(r.driver_name) for r in rides}),
                "passengers": sum(len(r.bookings) for r in rides),
                "seats_offered": sum(r.seats for r in rides),
                "km": round(sum(r.distance_km or 0 for r in rides), 1),
                "last_used": max((r.ride_date for r in rides), default=None),
                "upcoming": ahead_by_car.get(car.id, 0),
                "hours": round(sum(per_day.values()), 1),
                "per_day": per_day,
                "by_hour": by_hour,
            }
        )
    history = [
        {
            "id": r.id,
            "ride_date": r.ride_date,
            "departure_time": r.departure_time,
            "return_time": r.return_time,
            "car_id": r.corporate_car_id,
            "car_name": r.car_name,
            "driver_name": r.driver_name,
            "origin": r.origin,
            "destination": r.destination,
            "passengers": len(r.bookings),
            "seats": r.seats,
            "distance_km": r.distance_km,
        }
        for r in reversed(past)
    ]
    return {
        "from": start,
        "to": today,
        "working_days": working,
        "cars": rows,
        "totals": {
            "rides": len(past),
            "passengers": sum(len(r.bookings) for r in past),
            "km": round(sum(r.distance_km or 0 for r in past), 1),
            "days_used": len({r.ride_date for r in past}),
        },
        # The whole team's, own cars included: what sharing took off the road.
        "team": {
            "rides": len(window),
            "seats_filled": sum(len(r.bookings) for r in window),
            **impact(window, fuel_price=price_on(session, today, setting(session, "allowance_fuel"))),
        },
        "history": history[:history_limit] if history_limit is not None else history,
    }
