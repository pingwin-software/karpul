"""`/api/buses/trips`: a colleague's own trip by train or bus (app/trips.py).

Anyone signed in posts one, changes or removes their own, and says they come
along on someone else's or drop out again. The trips themselves are read with
the buses (`GET /api/buses`, `trips`), and every change here publishes
`buses.changed` like a seat on the bus does.
"""

from datetime import date, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import ValidationError
from sqlmodel import Session, col, delete, select

from .. import ratelimit, trips
from ..auth import CredsDep, require_user
from ..database import get_write_session
from ..events import buses_changed
from ..models import Trip, TripMate, User
from ..schemas import TripIn, TripRead, TripUpdate

router = APIRouter(prefix="/api/buses/trips", tags=["trips"])

WriteSessionDep = Annotated[Session, Depends(get_write_session)]

# A change to one of these is news to whoever is coming along; the note is not.
WHEN_AND_WHERE = ("mode", "ride_date", "departure_time", "origin", "destination")


def _trip_or_404(session: Session, trip_id: int) -> Trip:
    trip = session.get(Trip, trip_id)
    if trip is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Trip not found")
    return trip


def _own_or_403(trip: Trip, user: User) -> None:
    if trip.author_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only whoever posted the trip can change it")


def _still_ahead(day: date, departure) -> None:
    if day < date.today():
        raise HTTPException(422, "That day is already over")
    if day > date.today() + timedelta(days=trips.MAX_AHEAD_DAYS):
        raise HTTPException(422, "Post a trip at most three months ahead")
    if datetime.combine(day, departure) <= datetime.now():
        raise HTTPException(422, "That time has already passed")


@router.post("", response_model=TripRead, status_code=status.HTTP_201_CREATED)
def post_trip(payload: TripIn, session: WriteSessionDep, creds: CredsDep):
    """"I'm going by train, who's coming?": on everyone's board from now on."""
    user = require_user(session, creds)
    ratelimit.spend("trip", user.id)
    _still_ahead(payload.ride_date, payload.departure_time)
    trip = Trip(author_id=user.id, **payload.model_dump())  # type: ignore[arg-type]
    session.add(trip)
    session.commit()
    session.refresh(trip)
    buses_changed()
    return trips.trip_read(session, trip)


@router.patch("/{trip_id}", response_model=TripRead)
def edit_trip(trip_id: int, payload: TripUpdate, session: WriteSessionDep, creds: CredsDep):
    """The author's change, held to the rules of a new trip. Whoever is coming
    along hears of a new time or way, not of a reworded note."""
    user = require_user(session, creds)
    trip = _trip_or_404(session, trip_id)
    _own_or_403(trip, user)
    before = trip.model_dump(exclude={"id", "author_id", "created_at"})
    sent = {k: v for k, v in payload.model_dump(exclude_unset=True).items() if v is not None}
    try:
        merged = TripIn.model_validate({**before, **sent})
    except ValidationError as exc:
        raise HTTPException(422, [{"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]} for e in exc.errors()]) from exc
    after = merged.model_dump()
    moved = any(before[k] != after[k] for k in WHEN_AND_WHERE)
    if moved:
        _still_ahead(merged.ride_date, merged.departure_time)
    for key, value in after.items():
        setattr(trip, key, value)
    session.add(trip)
    mates = trips.mate_ids(session, trip.id) if moved else []  # type: ignore[arg-type]
    session.commit()
    session.refresh(trip)
    if mates:
        trips.tell(session, mates, "trip_changed", trip, user.display_name)
    buses_changed()
    return trips.trip_read(session, trip)


@router.delete("/{trip_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_trip(trip_id: int, session: WriteSessionDep, creds: CredsDep):
    """The author is not going after all: the trip is off the board, and
    whoever was coming along on one still ahead is told."""
    user = require_user(session, creds)
    trip = _trip_or_404(session, trip_id)
    _own_or_403(trip, user)
    mates = [] if trips.has_left(trip) else trips.mate_ids(session, trip.id)  # type: ignore[arg-type]
    if mates:
        trips.tell(session, mates, "trip_off", trip, user.display_name)
    session.exec(delete(TripMate).where(col(TripMate.trip_id) == trip.id))
    session.delete(trip)
    session.commit()
    buses_changed()


@router.post("/{trip_id}/mates", response_model=TripRead, status_code=status.HTTP_201_CREATED)
def come_along(trip_id: int, session: WriteSessionDep, creds: CredsDep):
    """Yourself on a colleague's trip. There is no seat count: a train has room."""
    user = require_user(session, creds)
    trip = _trip_or_404(session, trip_id)
    if trip.author_id == user.id:
        raise HTTPException(status.HTTP_409_CONFLICT, "It is your own trip")
    if trips.has_left(trip):
        raise HTTPException(status.HTTP_409_CONFLICT, "That trip has already left")
    if user.id in trips.mate_ids(session, trip.id):  # type: ignore[arg-type]
        raise HTTPException(status.HTTP_409_CONFLICT, "You are already coming along")
    session.add(TripMate(trip_id=trip.id, user_id=user.id))  # type: ignore[arg-type]
    session.commit()
    trips.tell(session, [trip.author_id], "trip_joined", trip, user.display_name)
    buses_changed()
    return trips.trip_read(session, trip)


@router.delete("/{trip_id}/mates", response_model=TripRead)
def drop_out(trip_id: int, session: WriteSessionDep, creds: CredsDep):
    """Not coming after all; the author is told while the trip is still ahead."""
    user = require_user(session, creds)
    trip = _trip_or_404(session, trip_id)
    mate = session.exec(select(TripMate).where(TripMate.trip_id == trip.id, TripMate.user_id == user.id)).first()
    if mate is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "You are not on that trip")
    session.delete(mate)
    session.commit()
    if not trips.has_left(trip):
        trips.tell(session, [trip.author_id], "trip_left", trip, user.display_name)
    buses_changed()
    return trips.trip_read(session, trip)
