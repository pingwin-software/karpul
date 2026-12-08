"""A colleague's trip by train or bus that others come along on.

Not every way to the other office has a steering wheel. Someone taking the
07:32 says so (`Trip`: train or bus, the day, the time, the way, a line of
their own words), it shows on everyone's *Rides* beside the cars, and whoever
wants company taps *I'm coming too* (`TripMate`). Nothing is booked and
nobody drives: it only says who goes together, so there is no seat count and
no waiting list.

The one who posted it goes in any case and is the only one who may change or
remove it; the people coming along are told when they do, and the author is
told who comes and who drops out. Trips ride along with the buses: they are
in `GET /api/buses` (`trips`), the routes are `routers/trips.py`, and every
change publishes `buses.changed`.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time
from typing import Any

from sqlmodel import Session, col, delete, select

from . import push
from .models import Trip, TripMate, User

# How far ahead a trip can be posted, like a bus seat.
MAX_AHEAD_DAYS = 92


def has_left(trip: Trip, now: datetime | None = None) -> bool:
    return datetime.combine(trip.ride_date, trip.departure_time) <= (now or datetime.now())


def mate_ids(session: Session, trip_id: int) -> list[int]:
    """The accounts coming along, in the order they said so (not the author)."""
    return list(session.exec(select(TripMate.user_id).where(TripMate.trip_id == trip_id).order_by(col(TripMate.id))).all())


def _names(session: Session, user_ids: set[int]) -> dict[int, str]:
    if not user_ids:
        return {}
    rows = session.exec(select(User.id, User.first_name, User.last_name).where(col(User.id).in_(user_ids))).all()
    return {uid: f"{first} {last}".strip() for uid, first, last in rows}


def _read(trip: Trip, mates: list[int], names: dict[int, str]) -> dict[str, Any]:
    going = [trip.author_id, *mates]
    return {
        **trip.model_dump(exclude={"created_at"}),
        "author": names.get(trip.author_id, ""),
        "riders": [{"id": uid, "name": names[uid]} for uid in going if uid in names],
    }


def trip_read(session: Session, trip: Trip) -> dict[str, Any]:
    mates = mate_ids(session, trip.id)  # type: ignore[arg-type]
    return _read(trip, mates, _names(session, {trip.author_id, *mates}))


def trips_read(session: Session, date_from: date, date_to: date) -> list[dict[str, Any]]:
    """The trips in the range in board order (day, departure, id), each with who is going."""
    trips = session.exec(
        select(Trip)
        .where(Trip.ride_date >= date_from, Trip.ride_date <= date_to)
        .order_by(col(Trip.ride_date), col(Trip.departure_time), col(Trip.id))
    ).all()
    if not trips:
        return []
    mates: dict[int, list[int]] = {}
    for trip_id, user_id in session.exec(
        select(TripMate.trip_id, TripMate.user_id).where(col(TripMate.trip_id).in_([t.id for t in trips])).order_by(col(TripMate.id))
    ).all():
        mates.setdefault(trip_id, []).append(user_id)
    names = _names(session, {t.author_id for t in trips} | {uid for ids in mates.values() for uid in ids})
    return [_read(t, mates.get(t.id, []), names) for t in trips]  # type: ignore[arg-type]


def forget(session: Session, user_id: int) -> bool:
    """An account is going: the trips it posted go with it, and it comes off
    everyone else's. True when anything went."""
    own = list(session.exec(select(Trip.id).where(Trip.author_id == user_id)).all())
    joined = session.exec(select(TripMate.id).where(TripMate.user_id == user_id)).first() is not None
    if own:
        session.exec(delete(TripMate).where(col(TripMate.trip_id).in_(own)))
        session.exec(delete(Trip).where(col(Trip.id).in_(own)))
    session.exec(delete(TripMate).where(col(TripMate.user_id) == user_id))
    return bool(own) or joined


# --- telling people -----------------------------------------------------------


@dataclass(frozen=True)
class Word:
    """A trip's notification as plain values, for the push thread."""

    kind: str
    trip_id: int
    name: str
    mode: str
    day: date
    departure: time
    origin: str
    destination: str


def message(word: Word, locale: str) -> dict[str, str]:
    """What happened and who, then when and where. Tapping it opens the trip
    (`/trips/<id>`, App.tsx)."""
    t = push._texts(locale)
    return {
        "title": t[word.kind](word.name, word.mode),
        "body": push._when(t, word.day, word.departure, word.origin, word.destination),
        "url": f"/trips/{word.trip_id}",
        "tag": f"trip-{word.trip_id}",
    }


def tell(session: Session, user_ids: list[int], kind: str, trip: Trip, name: str) -> int:
    """Push `kind` about `trip` to `user_ids`; `name` is whoever did it.
    Call before the session closes (and before the trip's row is gone)."""
    word = Word(kind, trip.id or 0, name, trip.mode, trip.ride_date, trip.departure_time, trip.origin, trip.destination)
    return push.notify_with(session, list(user_ids), kind, lambda locale: message(word, locale))
