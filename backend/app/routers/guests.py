"""`/api/guests`: your guest list, the people your private rides are for.

A private ride (`Ride.is_private`, own cars only) is seen and taken only by
the people its driver let in (`access.may_see`, `access.may_enter`). Rather
than naming them ride by ride, each driver keeps one list that holds for
every private ride they drive: the colleagues they commute with, whoever they
would give a lift anyway. It is filled in from the people with an account
(`GET /api/people`), like putting someone in a car.

The list is its owner's business: nobody else reads it, and a guest is not
told whose lists they are on. What a guest gets is the rides themselves: a
change to a list tells the owner's other tabs and that guest to fetch their
board again (`guests.changed`), which is how a private ride turns up on it or
goes.

Beside the list a driver may keep a few named **groups** (`GuestGroup`,
`GroupMember`: the football lot, the neighbours), and say for each private
ride which of them it is for (`Ride.guest_groups`, 0 standing for the guest
list itself): a ride for one group does not exist for the other. Someone may
be in several groups, and need not be on the guest list."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel import Session, col, delete, or_, select

from ..auth import CredsDep, require_user
from ..database import get_session, get_write_session
from ..events import guests_changed, ride_saved
from ..models import GroupMember, Guest, GuestGroup, Ride, User
from ..schemas import MAX_GUEST_GROUPS, GuestGroupIn, GuestGroupRead, GuestListRead, GuestRead
from ..services import drop_unlisted_waiters, groups_to_text, ride_groups

router = APIRouter(prefix="/api/guests", tags=["guests"])

SessionDep = Annotated[Session, Depends(get_session)]
WriteSessionDep = Annotated[Session, Depends(get_write_session)]

# A list is the handful of people someone drives with, not the whole company.
MAX_GUESTS = 50


def _people(rows) -> list[GuestRead]:
    return sorted((GuestRead(id=p.id, display_name=p.display_name) for p in rows if p.id is not None), key=lambda g: g.display_name.casefold())


def _read(session: Session, user: User) -> GuestListRead:
    rows = session.exec(
        select(User).join(Guest, col(Guest.guest_id) == User.id).where(Guest.owner_id == user.id)
    ).all()
    groups = session.exec(select(GuestGroup).where(GuestGroup.owner_id == user.id).order_by(col(GuestGroup.id))).all()
    members: dict[int, list[User]] = {g.id: [] for g in groups}  # type: ignore[misc]
    if groups:
        for group_id, person in session.exec(
            select(GroupMember.group_id, User)
            .join(User, col(User.id) == GroupMember.user_id)
            .where(col(GroupMember.group_id).in_(list(members)))
        ).all():
            members[group_id].append(person)
    return GuestListRead(
        guests=_people(rows),
        groups=[GuestGroupRead(id=g.id, name=g.name, members=_people(members[g.id])) for g in groups],  # type: ignore[arg-type,index]
    )


def forget(session: Session, user_id: int) -> set[int]:
    """An account going: off every list and out of every group it is in, and
    its own list and groups with it. Returns the owners whose list or group
    got shorter, to tell after the commit."""
    hosts = set(session.exec(select(Guest.owner_id).where(Guest.guest_id == user_id)).all())
    hosts.update(
        session.exec(
            select(GuestGroup.owner_id)
            .join(GroupMember, col(GroupMember.group_id) == GuestGroup.id)
            .where(GroupMember.user_id == user_id)
        ).all()
    )
    session.exec(delete(Guest).where(or_(col(Guest.owner_id) == user_id, col(Guest.guest_id) == user_id)))
    own = session.exec(select(GuestGroup.id).where(GuestGroup.owner_id == user_id)).all()
    session.exec(delete(GroupMember).where(or_(col(GroupMember.user_id) == user_id, col(GroupMember.group_id).in_(own))))
    session.exec(delete(GuestGroup).where(col(GuestGroup.owner_id) == user_id))
    hosts.discard(user_id)
    return hosts


def _coming_private(session: Session, user: User) -> list[Ride]:
    return list(
        session.exec(
            select(Ride).where(Ride.driver_id == user.id, Ride.is_private == True, Ride.ride_date >= date.today())  # noqa: E712
        ).all()
    )


def _settle(session: Session, user: User, told: set[int], touched: list[Ride] | None = None) -> GuestListRead:
    """After someone lost their way into the driver's private rides: their
    place in a queue goes (the queue hands out seats unasked), the rides that
    changed are sent again, and the people it is about fetch their boards."""
    changed = {ride.id: ride for ride in touched or []}
    for ride in _coming_private(session, user):
        if drop_unlisted_waiters(session, ride):
            changed[ride.id] = ride
    session.commit()
    for ride in changed.values():
        session.refresh(ride)
        ride_saved(ride, created=False)
    guests_changed({user.id, *told})  # type: ignore[arg-type]
    return _read(session, user)


def _own_group(session: Session, user: User, group_id: int) -> GuestGroup:
    group = session.get(GuestGroup, group_id)
    if group is None or group.owner_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Group not found")
    return group


def _member_ids(session: Session, group_id: int) -> set[int]:
    return set(session.exec(select(GroupMember.user_id).where(GroupMember.group_id == group_id)).all())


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
    return _settle(session, user, {guest_id})


@router.post("/groups", response_model=GuestListRead, status_code=status.HTTP_201_CREATED)
def add_group(payload: GuestGroupIn, session: WriteSessionDep, creds: CredsDep):
    """A new, empty group of yours. Two of yours never share a name."""
    user = require_user(session, creds)
    mine = session.exec(select(GuestGroup).where(GuestGroup.owner_id == user.id)).all()
    if any(g.name.casefold() == payload.name.casefold() for g in mine):
        raise HTTPException(status.HTTP_409_CONFLICT, "You already have a group by that name")
    if len(mine) >= MAX_GUEST_GROUPS:
        raise HTTPException(status.HTTP_409_CONFLICT, f"You can keep at most {MAX_GUEST_GROUPS} groups")
    session.add(GuestGroup(owner_id=user.id, name=payload.name))  # type: ignore[arg-type]
    session.commit()
    guests_changed([user.id])  # type: ignore[list-item]
    return _read(session, user)


@router.patch("/groups/{group_id}", response_model=GuestListRead)
def rename_group(group_id: int, payload: GuestGroupIn, session: WriteSessionDep, creds: CredsDep):
    user = require_user(session, creds)
    group = _own_group(session, user, group_id)
    others = session.exec(select(GuestGroup).where(GuestGroup.owner_id == user.id, GuestGroup.id != group_id)).all()
    if any(g.name.casefold() == payload.name.casefold() for g in others):
        raise HTTPException(status.HTTP_409_CONFLICT, "You already have a group by that name")
    group.name = payload.name
    session.add(group)
    session.commit()
    guests_changed([user.id])  # type: ignore[list-item]
    return _read(session, user)


@router.delete("/groups/{group_id}", response_model=GuestListRead)
def remove_group(group_id: int, session: WriteSessionDep, creds: CredsDep):
    """A group going. The rides that were for it stop being for it, and one
    that was for it alone is then for nobody, never for the guest list by
    accident; seats already taken stay."""
    user = require_user(session, creds)
    group = session.get(GuestGroup, group_id)
    if group is None or group.owner_id != user.id:
        return _read(session, user)
    told = _member_ids(session, group_id)
    session.exec(delete(GroupMember).where(col(GroupMember.group_id) == group_id))
    session.delete(group)
    touched: list[Ride] = []
    for ride in session.exec(select(Ride).where(Ride.driver_id == user.id, Ride.guest_groups != "")).all():
        chosen = ride_groups(ride)
        if group_id in chosen:
            ride.guest_groups = groups_to_text([g for g in chosen if g != group_id])
            session.add(ride)
            if ride.ride_date >= date.today():
                touched.append(ride)
    session.flush()
    return _settle(session, user, told, touched)


@router.put("/groups/{group_id}/members/{member_id}", response_model=GuestListRead)
def add_member(group_id: int, member_id: int, session: WriteSessionDep, creds: CredsDep):
    """Put someone in one of your groups. Twice changes nothing."""
    user = require_user(session, creds)
    _own_group(session, user, group_id)
    if member_id == user.id:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "You are always welcome in your own car")
    person = session.get(User, member_id)
    if person is None or person.disabled:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Account not found")
    members = _member_ids(session, group_id)
    if member_id not in members:
        if len(members) >= MAX_GUESTS:
            raise HTTPException(status.HTTP_409_CONFLICT, f"A group holds at most {MAX_GUESTS} people")
        session.add(GroupMember(group_id=group_id, user_id=member_id))
        session.commit()
        guests_changed([user.id, member_id])  # type: ignore[list-item]
    return _read(session, user)


@router.delete("/groups/{group_id}/members/{member_id}", response_model=GuestListRead)
def remove_member(group_id: int, member_id: int, session: WriteSessionDep, creds: CredsDep):
    user = require_user(session, creds)
    _own_group(session, user, group_id)
    row = session.exec(select(GroupMember).where(GroupMember.group_id == group_id, GroupMember.user_id == member_id)).first()
    if row is None:
        return _read(session, user)
    session.delete(row)
    session.flush()
    return _settle(session, user, {member_id})
