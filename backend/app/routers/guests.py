"""`/api/guests`: your guest list, the people who get into your private rides.

A private ride (`Ride.is_private`) takes only the people its driver let in
(`access.may_enter`). Rather than naming them ride by ride, each driver keeps
one list that holds for every private ride they drive: the colleagues they
commute with, whoever they would give a lift anyway. It is filled in from the
people with an account (`GET /api/people`), like putting someone in a car.

The list is its owner's business: nobody else reads it. What a guest learns is
only that they are on it (`hosts` in `GET /api/guests`), which is what makes a
private ride's *Get in* show for them."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session, col, delete, or_, select

from ..auth import CredsDep, require_user
from ..database import get_session, get_write_session
from ..events import guests_changed, ride_saved
from ..models import Guest, Ride, User
from ..schemas import GuestListRead, GuestRead
from ..services import drop_unlisted_waiters

router = APIRouter(prefix="/api/guests", tags=["guests"])

SessionDep = Annotated[Session, Depends(get_session)]
WriteSessionDep = Annotated[Session, Depends(get_write_session)]

# A list is the handful of people someone drives with, not the whole company.
MAX_GUESTS = 50


def _read(session: Session, user: User) -> GuestListRead:
    rows = session.exec(
        select(User).join(Guest, col(Guest.guest_id) == User.id).where(Guest.owner_id == user.id)
    ).all()
    guests = sorted((GuestRead(id=p.id, display_name=p.display_name) for p in rows if p.id is not None), key=lambda g: g.display_name.casefold())
    # A host who was switched off drives nothing; their list still stands for when they are back.
    hosts = session.exec(select(Guest.owner_id).where(Guest.guest_id == user.id)).all()
    return GuestListRead(guests=guests, hosts=sorted(hosts))


def forget(session: Session, user_id: int) -> set[int]:
    """An account going: off every list it is on, and its own list with it.
    Returns the owners whose list got shorter, to tell after the commit."""
    hosts = set(session.exec(select(Guest.owner_id).where(Guest.guest_id == user_id)).all())
    session.exec(delete(Guest).where(or_(col(Guest.owner_id) == user_id, col(Guest.guest_id) == user_id)))
    return hosts


@router.get("", response_model=GuestListRead)
def my_guests(session: SessionDep, creds: CredsDep):
    return _read(session, require_user(session, creds))


@router.put("/{guest_id}", response_model=GuestListRead)
def add_guest(guest_id: int, session: WriteSessionDep, creds: CredsDep):
    """Put someone on your guest list. Putting them there twice changes nothing."""
    user = require_user(session, creds)
    if guest_id == user.id:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "You are always welcome in your own car")
    guest = session.get(User, guest_id)
    if guest is None or guest.disabled:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Account not found")
    listed = session.exec(select(Guest).where(Guest.owner_id == user.id)).all()
    if not any(g.guest_id == guest_id for g in listed):
        if len(listed) >= MAX_GUESTS:
            raise HTTPException(status.HTTP_409_CONFLICT, f"A guest list holds at most {MAX_GUESTS} people")
        session.add(Guest(owner_id=user.id, guest_id=guest_id))  # type: ignore[arg-type]
        session.commit()
        guests_changed([user.id, guest_id])  # type: ignore[list-item]
    return _read(session, user)


@router.delete("/{guest_id}", response_model=GuestListRead)
def remove_guest(guest_id: int, session: WriteSessionDep, creds: CredsDep):
    """Take someone off your guest list. A seat they already have in a private
    ride of yours stays theirs (taking that away is the passenger list's job);
    a place in the queue of one goes, since the queue hands out seats unasked."""
    user = require_user(session, creds)
    row = session.exec(select(Guest).where(Guest.owner_id == user.id, Guest.guest_id == guest_id)).first()
    if row is None:
        return _read(session, user)
    session.delete(row)
    session.flush()
    coming = session.exec(
        select(Ride).where(Ride.driver_id == user.id, Ride.is_private == True, Ride.ride_date >= date.today())  # noqa: E712
    ).all()
    changed = [ride for ride in coming if drop_unlisted_waiters(session, ride)]
    session.commit()
    for ride in changed:
        session.refresh(ride)
        ride_saved(ride, created=False)
    guests_changed([user.id, guest_id])  # type: ignore[list-item]
    return _read(session, user)
