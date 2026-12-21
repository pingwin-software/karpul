"""`/api/admin`: the people side of being an admin (the car side is
`routers/cars.py`). An admin sees every account, can make another account an
admin or stop it being one, and can hand someone who forgot their password a
one-time link to set a new one; there is no email to send it by, so the admin
passes it on however the team talks. An admin can also delete an account,
and look every ride up in one table (`/rides`), past ones included; the
app turns what is on screen into a spreadsheet itself.
"""

import secrets
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import selectinload
from sqlmodel import Session, col, delete, select

from .. import audit, buses, fleet, signup, trips
from ..access import audience
from ..admin import admin_by_config, admin_ids, configured_admins, is_admin, require_admin
from ..auth import CredsDep, hash_password, issue_reset, reset_ask_expired
from ..database import get_session, get_write_session
from ..driverless import deadline_of
from ..events import (
    buses_changed,
    disconnect,
    guests_changed,
    photos_changed,
    request_deleted,
    request_saved,
    resets_changed,
    ride_deleted,
    ride_saved,
)
from ..models import (
    ActivityEvent,
    AdminAction,
    AuthSession,
    Booking,
    CarType,
    DriveLeg,
    GaragePlate,
    Passkey,
    PasswordReset,
    ProfilePhoto,
    PushSubscription,
    ResetRequest,
    Ride,
    RideMessage,
    RideRequest,
    SeatNotice,
    User,
    WaitlistEntry,
    utcnow,
)
from ..offices import needs_garage
from ..push import notify
from ..schemas import (
    ActivityRead,
    AddPersonIn,
    AddPersonOut,
    AdminActionRead,
    AdminUserRead,
    AdminUserUpdate,
    GaragePlateRead,
    GaragePlateUpdate,
    ResetAskRead,
    ResetLinkOut,
    RideRead,
    SignupRead,
    SignupUpdate,
)
from ..services import board_extras, claim_rows, new_calendar_token, norm_name, promote_waitlist, to_ride_read_dict
from . import guests

router = APIRouter(prefix="/api/admin", tags=["admin"])

SessionDep = Annotated[Session, Depends(get_session)]
WriteSessionDep = Annotated[Session, Depends(get_write_session)]


def _admin_view(user: User) -> AdminUserRead:
    return AdminUserRead(
        id=user.id,  # type: ignore[arg-type]
        username=user.username,
        display_name=user.display_name,
        phone=user.phone,
        is_admin=is_admin(user),
        admin_by_config=admin_by_config(user),
        created_at=user.created_at,
        department=user.department,
        shared_per_week=user.shared_per_week,
        disabled=user.disabled,
    )


def _keep_an_admin(session: Session, leaving: User) -> None:
    """409 if `leaving` is the last admin, or nobody could manage the pool any more."""
    others = [u for u in session.exec(select(User)).all() if u.id != leaving.id and is_admin(u)]
    if not others and not configured_admins():
        raise HTTPException(status.HTTP_409_CONFLICT, "There has to be at least one admin")


def _get_user_or_404(session: Session, user_id: int) -> User:
    user = session.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Account not found")
    return user


@router.get("/users", response_model=list[AdminUserRead])
def list_users(session: SessionDep, creds: CredsDep):
    require_admin(session, creds)
    users = session.exec(select(User).order_by(User.first_name, User.last_name, User.id)).all()
    return [_admin_view(u) for u in users]


@router.post("/users", response_model=AddPersonOut, status_code=status.HTTP_201_CREATED)
def add_person(payload: AddPersonIn, session: WriteSessionDep, creds: CredsDep):
    """Make an account for someone, for a firm whose sign-up is closed (or
    anyone the admin would rather add by hand). It has no password anyone
    knows: the answer carries a one-time link that sets it, to pass on."""
    admin = require_admin(session, creds)
    name = f"{payload.first_name} {payload.last_name}"
    name_key = norm_name(name)
    clash = session.exec(select(User).where((User.username == payload.username) | (User.name_key == name_key))).first()
    if clash is not None:
        if clash.username == payload.username:
            raise HTTPException(status.HTTP_409_CONFLICT, "That username is taken")
        raise HTTPException(status.HTTP_409_CONFLICT, f"Another account already goes by {name}")
    user = User(
        username=payload.username,
        phone=payload.phone,
        first_name=payload.first_name,
        last_name=payload.last_name,
        name_key=name_key,
        password_hash=hash_password(secrets.token_urlsafe(32)),
        calendar_token=new_calendar_token(),
    )
    session.add(user)
    session.flush()
    claim_rows(session, user)
    token, row = issue_reset(session, user)
    audit.record(session, admin, "add_person", user.display_name)
    session.commit()
    session.refresh(user)
    session.refresh(row)
    return AddPersonOut(user=_admin_view(user), reset=ResetLinkOut(path=f"/reset/{token}", expires_at=row.expires_at))


def _signup_view(session: Session) -> SignupRead:
    mode = signup.mode(session)
    code = signup.join_code(session) if mode == "link" else None
    return SignupRead(mode=mode, join_path=f"/join/{code}" if code else None)


@router.get("/signup", response_model=SignupRead)
def get_signup(session: SessionDep, creds: CredsDep):
    require_admin(session, creds)
    return _signup_view(session)


@router.put("/signup", response_model=SignupRead)
def put_signup(payload: SignupUpdate, session: WriteSessionDep, creds: CredsDep):
    """Open, by link, or closed (app/signup.py)."""
    admin = require_admin(session, creds)
    signup.set_mode(session, payload.mode)
    audit.record(session, admin, "signup_mode", payload.mode)
    session.commit()
    return _signup_view(session)


@router.post("/signup/new-link", response_model=SignupRead)
def new_join_link(session: WriteSessionDep, creds: CredsDep):
    """A new join link; the old one stops working at once."""
    admin = require_admin(session, creds)
    signup.new_code(session)
    audit.record(session, admin, "join_link")
    session.commit()
    return _signup_view(session)


@router.patch("/users/{user_id}", response_model=AdminUserRead)
def update_user(user_id: int, payload: AdminUserUpdate, session: WriteSessionDep, creds: CredsDep):
    """Change an account: make it an admin or stop it being one (an admin
    through KARPUL_ADMINS stays one whatever this says, and the last admin
    cannot be removed, or nobody could manage the pool any more), its
    department, its own share of shared cars, or switch it off. Switching
    off is for someone who left: their coming rides, seats, queue places and
    requests go as when an account is deleted, every browser of theirs is
    signed out, and the history keeps them linked, unlike a deletion."""
    admin = require_admin(session, creds)
    user = _get_user_or_404(session, user_id)
    sent = payload.model_fields_set
    if payload.is_admin is not None:
        if not payload.is_admin and admin_by_config(user):
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"{user.display_name} is an admin by the server's configuration (KARPUL_ADMINS)",
            )
        if not payload.is_admin and user.is_admin:
            _keep_an_admin(session, user)
        if user.is_admin != payload.is_admin:
            audit.record(session, admin, "admin_granted" if payload.is_admin else "admin_revoked", user.display_name)
        user.is_admin = payload.is_admin
    changes = []
    if payload.department is not None and payload.department != user.department:
        changes.append(("department", user.department, payload.department))
        user.department = payload.department
    if "shared_per_week" in sent and payload.shared_per_week != user.shared_per_week:
        changes.append(("shared_per_week", user.shared_per_week, payload.shared_per_week))
        user.shared_per_week = payload.shared_per_week
    if changes:
        audit.record(session, admin, "account_edited", user.display_name, changes=changes)
    fallout: Fallout | None = None
    if payload.disabled is not None and payload.disabled != user.disabled:
        if payload.disabled:
            if user.id == admin.id:
                raise HTTPException(status.HTTP_409_CONFLICT, "You cannot switch your own account off")
            if admin_by_config(user):
                raise HTTPException(
                    status.HTTP_409_CONFLICT,
                    f"{user.display_name} is an admin by the server's configuration (KARPUL_ADMINS)",
                )
            if is_admin(user):
                _keep_an_admin(session, user)
            fallout = _clear_coming(session, user)
            session.exec(delete(AuthSession).where(col(AuthSession.user_id) == user.id))
            session.exec(delete(PushSubscription).where(col(PushSubscription.user_id) == user.id))
            session.exec(delete(PasswordReset).where(col(PasswordReset.user_id) == user.id))
            session.exec(delete(ResetRequest).where(col(ResetRequest.user_id) == user.id))
        audit.record(session, admin, "account_disabled" if payload.disabled else "account_enabled", user.display_name)
        user.disabled = payload.disabled
    session.add(user)
    session.commit()
    session.refresh(user)
    if fallout is not None:
        disconnect(user_id)
        _publish(session, fallout)
    return _admin_view(user)


@router.post("/users/{user_id}/reset-link", response_model=ResetLinkOut, status_code=status.HTTP_201_CREATED)
def reset_link(user_id: int, session: WriteSessionDep, creds: CredsDep):
    """A one-time link (`/reset/<token>`) that lets this person set a new
    password; any link issued for them before stops working."""
    admin = require_admin(session, creds)
    user = _get_user_or_404(session, user_id)
    token, row = issue_reset(session, user)
    audit.record(session, admin, "reset_link", user.display_name)
    session.commit()
    session.refresh(row)
    return ResetLinkOut(path=f"/reset/{token}", expires_at=row.expires_at)


@dataclass
class Fallout:
    """What clearing an account's coming plans changed, to publish after the commit."""

    gone: list[tuple[int, date, set[int] | None]] = field(default_factory=list)
    promoted: list[tuple[Ride, list[Booking]]] = field(default_factory=list)
    withdrawn: list[int] = field(default_factory=list)
    reopened: list[RideRequest] = field(default_factory=list)


def _clear_coming(session: Session, user: User) -> Fallout:
    """Take away what `user` had planned from today on: the rides it would
    drive (their passengers are told), its seats in coming rides (the seat
    goes to the first in line), its waiting-list places and its requests."""
    today = date.today()
    out = Fallout()
    reopened: list[RideRequest] = []
    for ride in session.exec(select(Ride).where(Ride.driver_id == user.id, Ride.ride_date >= today)).all():
        passengers = [b.passenger_id for b in ride.bookings]
        if passengers:
            notify(session, passengers, "ride_removed", ride, driver=ride.driver_name)
        for request in session.exec(select(RideRequest).where(RideRequest.ride_id == ride.id)):
            request.ride_id = None
            session.add(request)
            reopened.append(request)
        out.gone.append((ride.id, ride.ride_date, audience(session, ride)))  # type: ignore[arg-type]
        session.delete(ride)

    changed: dict[int, Ride] = {}
    seats = session.exec(
        select(Booking).join(Ride).where(Booking.passenger_id == user.id, Ride.ride_date >= today)
    ).all()
    for booking in seats:
        ride = booking.ride
        ride.bookings.remove(booking)
        session.delete(booking)
        changed[ride.id] = ride  # type: ignore[index]
        notify(session, [ride.driver_id], "got_out", ride, name=booking.passenger_name)
    for entry in session.exec(select(WaitlistEntry).where(WaitlistEntry.user_id == user.id)).all():
        entry.ride.waitlist.remove(entry)
        session.delete(entry)
        changed[entry.ride_id] = entry.ride
    for ride in changed.values():
        if ride in session.deleted:
            continue
        out.promoted.append((ride, promote_waitlist(session, ride)))

    requests = session.exec(select(RideRequest).where(RideRequest.user_id == user.id)).all()
    out.withdrawn = [r.id for r in requests]  # type: ignore[misc]
    for request in requests:
        session.delete(request)
    out.reopened = [r for r in reopened if r.user_id != user.id]
    return out


def _publish(session: Session, fallout: Fallout) -> None:
    for rid, rdate, seen in fallout.gone:
        ride_deleted(rid, rdate, seen)
    for ride, booked in fallout.promoted:
        session.refresh(ride)
        ride_saved(ride, created=False)
        if booked:
            notify(session, [b.passenger_id for b in booked], "seat_freed", ride, driver=ride.driver_name)
    for rid in fallout.withdrawn:
        request_deleted(rid)
    for request in fallout.reopened:
        session.refresh(request)
        request_saved(request)


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(user_id: int, session: WriteSessionDep, creds: CredsDep):
    """Delete an account. What it had planned goes: the rides it would drive
    from today on (their passengers are told), its seats in coming rides (the
    seat goes to the first in line), its waiting-list places and its ride
    requests. The past stays as it was written, under the name it had then,
    so the history and the car-usage figures still add up; its messages stay
    in their threads too. Its browsers are signed out, live sockets included.
    """
    admin = require_admin(session, creds)
    user = _get_user_or_404(session, user_id)
    if user.id == admin.id:
        raise HTTPException(status.HTTP_409_CONFLICT, "You cannot delete your own account")
    if admin_by_config(user):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"{user.display_name} is an admin by the server's configuration (KARPUL_ADMINS)",
        )
    if is_admin(user):
        _keep_an_admin(session, user)
    fallout = _clear_coming(session, user)

    # The past keeps its names; only the link to the account goes.
    for booking in session.exec(select(Booking).where(Booking.passenger_id == user.id)).all():
        booking.passenger_id = None
        session.add(booking)
    for booking in session.exec(select(Booking).where(Booking.added_by_id == user.id)).all():
        booking.added_by_id = None
        session.add(booking)
    session.exec(delete(SeatNotice).where(col(SeatNotice.user_id) == user.id))
    for ride in session.exec(select(Ride).where(Ride.driver_id == user.id)).all():
        if ride not in session.deleted:
            ride.driver_id = None
            session.add(ride)
    for ride in session.exec(select(Ride).where(Ride.added_by_id == user.id)).all():
        if ride not in session.deleted:
            ride.added_by_id = None
            session.add(ride)
    for message in session.exec(select(RideMessage).where(RideMessage.author_id == user.id)).all():
        message.author_id = None
        session.add(message)
    for leg in session.exec(select(DriveLeg).where(DriveLeg.driver_id == user.id)).all():
        leg.driver_id = None
        session.add(leg)
    session.exec(delete(PushSubscription).where(col(PushSubscription.user_id) == user.id))
    session.exec(delete(PasswordReset).where(col(PasswordReset.user_id) == user.id))
    session.exec(delete(Passkey).where(col(Passkey.user_id) == user.id))
    session.exec(delete(ResetRequest).where(col(ResetRequest.user_id) == user.id))
    # Off every guest list, and its own list with it (an id may be handed on).
    hosts = guests.forget(session, user.id)
    # Its seats on the bus, so the provider's head count is right.
    rode_bus = buses.forget_rider(session, user.id)  # type: ignore[arg-type]
    # The trips by train it posted, and its place on other people's.
    rode_bus = trips.forget(session, user.id) or rode_bus  # type: ignore[arg-type]
    had_photo = session.get(ProfilePhoto, user.id) is not None
    session.exec(delete(ProfilePhoto).where(col(ProfilePhoto.user_id) == user.id))
    audit.record(session, admin, "account_deleted", user.display_name)
    session.delete(user)  # its sessions go with it
    session.commit()

    disconnect(user_id)
    guests_changed(hosts)
    if had_photo:
        photos_changed()
    if rode_bus:
        buses_changed()
    _publish(session, fallout)


# The rides table looks further than the board's 92 days: an office keeps a
# year or two of history, and this is an admin's lookup, not every tab's reload.
MAX_LOG_DAYS = 3 * 366


def _log_rides(session: Session, date_from: date | None, date_to: date | None) -> tuple[date, date, list[Ride]]:
    """Every ride from `date_from` to `date_to` inclusive, in the board's order.
    Without dates: the last 30 days and the next 90."""
    today = date.today()
    date_from = date_from or (date_to - timedelta(days=120) if date_to else today - timedelta(days=30))
    date_to = date_to or date_from + timedelta(days=120)
    if date_to < date_from:
        raise HTTPException(422, "`to` must not be before `from`")
    if (date_to - date_from).days > MAX_LOG_DAYS:
        raise HTTPException(422, f"Range may not exceed {MAX_LOG_DAYS} days")
    stmt = (
        select(Ride)
        .where(Ride.ride_date >= date_from, Ride.ride_date <= date_to)
        .options(selectinload(Ride.bookings), selectinload(Ride.waitlist), selectinload(Ride.legs))  # type: ignore[arg-type]
        .order_by(Ride.ride_date, Ride.departure_time, Ride.id)
    )
    return date_from, date_to, list(session.exec(stmt).all())


@router.get("/rides", response_model=list[RideRead])
def ride_log(
    session: SessionDep,
    creds: CredsDep,
    date_from: date | None = Query(default=None, alias="from"),
    date_to: date | None = Query(default=None, alias="to"),
):
    """Admin-only: every ride in a window of up to MAX_LOG_DAYS, past or
    coming, as the board shows them."""
    require_admin(session, creds)
    _, end, rides = _log_rides(session, date_from, date_to)
    extras = board_extras(session, rides)
    gaps = fleet.odometer_gaps(fleet.shared_rides_until(session, end))
    return [{**to_ride_read_dict(r, extras), "km_gap": gaps.get(r.id)} for r in rides]  # type: ignore[arg-type]



@router.get("/log", response_model=list[AdminActionRead])
def admin_log(
    session: SessionDep,
    creds: CredsDep,
    before: int | None = Query(default=None, description="Only lines older than this id: the next page"),
    limit: int = Query(default=100, ge=1, le=500),
):
    """Admin-only: what the admins did (app/audit.py), newest first."""
    require_admin(session, creds)
    stmt = select(AdminAction).order_by(col(AdminAction.id).desc()).limit(limit)
    if before is not None:
        stmt = stmt.where(col(AdminAction.id) < before)
    return [AdminActionRead.from_row(a) for a in session.exec(stmt)]


@router.get("/activity", response_model=list[ActivityRead])
def activity_log(
    session: SessionDep,
    creds: CredsDep,
    before: int | None = Query(default=None, description="Only lines older than this id: the next page"),
    kind: str | None = Query(default=None, pattern="^(request|push|error)$"),
    person: int | None = Query(default=None, description="Only lines by or for this account"),
    limit: int = Query(default=200, ge=1, le=500),
):
    """Admin-only: what happened in the app over the last week (app/activity.py),
    newest first. `kind` "error" is every request answered 400 or worse."""
    require_admin(session, creds)
    stmt = select(ActivityEvent).order_by(col(ActivityEvent.id).desc()).limit(limit)
    if before is not None:
        stmt = stmt.where(col(ActivityEvent.id) < before)
    if kind == "error":
        stmt = stmt.where(ActivityEvent.kind == "request", col(ActivityEvent.status) >= 400)
    elif kind is not None:
        stmt = stmt.where(ActivityEvent.kind == kind)
    if person is not None:
        stmt = stmt.where((ActivityEvent.actor_id == person) | (ActivityEvent.target_id == person))
    return [ActivityRead.from_row(a) for a in session.exec(stmt)]


@router.get("/approvals", response_model=list[RideRead])
def approvals(session: SessionDep, creds: CredsDep):
    """Admin-only: the shared-car rides waiting for approval, from today on,
    soonest first (routers/drivers.approve_ride / decline_ride decide them)."""
    require_admin(session, creds)
    stmt = (
        select(Ride)
        .where(Ride.approval == "pending", Ride.ride_date >= date.today())
        .options(selectinload(Ride.bookings), selectinload(Ride.waitlist), selectinload(Ride.legs))  # type: ignore[arg-type]
        .order_by(Ride.ride_date, Ride.departure_time, Ride.id)
    )
    rides = list(session.exec(stmt).all())
    extras = board_extras(session, rides)
    return [to_ride_read_dict(r, extras) for r in rides]


@router.get("/driverless", response_model=list[RideRead])
def driverless(session: SessionDep, creds: CredsDep):
    """Admin-only: the shared cars whose driver cancelled and that no
    passenger took over yet, soonest deadline first (app/driverless.py): an
    admin may pick a driver (routers/drivers.pick_driver) or cancel the ride."""
    require_admin(session, creds)
    stmt = (
        select(Ride)
        .where(Ride.needs_driver == True, Ride.ride_date >= date.today())  # noqa: E712 - SQL comparison
        .options(selectinload(Ride.bookings), selectinload(Ride.waitlist), selectinload(Ride.legs))  # type: ignore[arg-type]
    )
    rides = sorted(session.exec(stmt).all(), key=lambda r: (deadline_of(r), r.id))
    extras = board_extras(session, rides)
    return [to_ride_read_dict(r, extras) for r in rides]


@router.get("/reset-requests", response_model=list[ResetAskRead])
def reset_requests(session: SessionDep, creds: CredsDep):
    """Admin-only: the "forgot password" asks waiting for a decision, oldest
    first (routers/auth.ask_for_reset). Each carries the code the person
    asking sees, so it can be checked with them first."""
    require_admin(session, creds)
    stmt = select(ResetRequest).where(ResetRequest.status == "pending").order_by(col(ResetRequest.created_at), col(ResetRequest.id))
    out = []
    for ask in session.exec(stmt):
        user = session.get(User, ask.user_id)
        if user is None or user.disabled or reset_ask_expired(ask):
            continue
        out.append(
            ResetAskRead(
                id=ask.id,  # type: ignore[arg-type]
                user_id=user.id,  # type: ignore[arg-type]
                username=user.username,
                display_name=user.display_name,
                code=ask.code,
                created_at=ask.created_at,
            )
        )
    return out


def _decide_reset(session: Session, creds, ask_id: int, verdict: str) -> None:
    admin = require_admin(session, creds)
    ask = session.get(ResetRequest, ask_id)
    if ask is None or ask.status != "pending" or reset_ask_expired(ask):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That request was withdrawn or has expired")
    user = session.get(User, ask.user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That request was withdrawn or has expired")
    ask.status = verdict
    ask.decided_at = utcnow()
    ask.decided_by = admin.display_name
    session.add(ask)
    audit.record(session, admin, "reset_approved" if verdict == "approved" else "reset_declined", user.display_name)
    admins = admin_ids(session)
    session.commit()
    resets_changed(admins)


@router.post("/reset-requests/{ask_id}/approve", status_code=status.HTTP_204_NO_CONTENT)
def approve_reset(ask_id: int, session: WriteSessionDep, creds: CredsDep):
    """Admin-only: let the ask through. The asking browser gets a one-time
    reset link on its next look (routers/auth.reset_ask_status)."""
    _decide_reset(session, creds, ask_id, "approved")


@router.post("/reset-requests/{ask_id}/decline", status_code=status.HTTP_204_NO_CONTENT)
def decline_reset(ask_id: int, session: WriteSessionDep, creds: CredsDep):
    """Admin-only: refuse the ask; the asking browser is told so."""
    _decide_reset(session, creds, ask_id, "declined")


@router.get("/garage", response_model=list[RideRead])
def garage(session: SessionDep, creds: CredsDep):
    """Admin-only: the own cars coming to the Beograd office from today on
    whose plate is not on the garage's list yet (offices.needs_garage),
    soonest first, then the ones ticked off today and later, so a tick can
    be taken back."""
    require_admin(session, creds)
    stmt = (
        select(Ride)
        .where(Ride.car_type == CarType.own, Ride.plate != "", Ride.ride_date >= date.today())
        .options(selectinload(Ride.bookings), selectinload(Ride.waitlist), selectinload(Ride.legs))  # type: ignore[arg-type]
        .order_by(Ride.plate_registered, Ride.ride_date, Ride.departure_time, Ride.id)  # type: ignore[arg-type]
    )
    rides = [r for r in session.exec(stmt).all() if needs_garage(r.car_type, r.plate, r.destination)]
    extras = board_extras(session, rides)
    return [to_ride_read_dict(r, extras) for r in rides]


@router.put("/garage/{ride_id}", response_model=RideRead)
def garage_plate(ride_id: int, payload: GaragePlateUpdate, session: WriteSessionDep, creds: CredsDep):
    """Admin-only: say the ride's plate is on the garage's list (or not after
    all). The driver is told when it is."""
    admin = require_admin(session, creds)
    ride = session.get(Ride, ride_id)
    if ride is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Ride not found")
    if not needs_garage(ride.car_type, ride.plate, ride.destination):
        raise HTTPException(status.HTTP_409_CONFLICT, "This ride has no plate for the garage")
    standing = session.exec(select(GaragePlate).where(GaragePlate.plate == ride.plate)).first()
    others: list[Ride] = []
    if payload.registered and payload.standing and standing is None:
        session.add(GaragePlate(plate=ride.plate, owner_name=ride.driver_name, by_name=admin.display_name))
        audit.record(session, admin, "plate_standing", ride.driver_name, changes=[("plate", None, ride.plate)])
        # Its other coming rides are on the list now too.
        others = [
            r
            for r in session.exec(
                select(Ride).where(Ride.plate == ride.plate, Ride.ride_date >= date.today(), Ride.id != ride.id)
            )
            if not r.plate_registered and needs_garage(r.car_type, r.plate, r.destination)
        ]
        for other in others:
            other.plate_registered = True
            session.add(other)
    elif not payload.registered and standing is not None:
        # Not on the list after all: nor for good.
        session.delete(standing)
        audit.record(session, admin, "plate_standing_removed", standing.owner_name, changes=[("plate", ride.plate, None)])
    if ride.plate_registered == payload.registered and not others:
        session.commit()
        return to_ride_read_dict(ride)
    if ride.plate_registered != payload.registered:
        audit.record(
            session, admin, "plate_registered" if payload.registered else "plate_unregistered", ride.driver_name,
            ride=ride, changes=[("plate", None, ride.plate)],
        )
    ride.plate_registered = payload.registered
    session.add(ride)
    session.commit()
    session.refresh(ride)
    ride_saved(ride, created=False)
    for other in others:
        session.refresh(other)
        ride_saved(other, created=False)
    if payload.registered:
        notify(session, [ride.driver_id], "plate_registered", ride, name=admin.display_name, plate=ride.plate)
    return to_ride_read_dict(ride)


@router.get("/garage/plates", response_model=list[GaragePlateRead])
def standing_plates(session: SessionDep, creds: CredsDep):
    """Admin-only: the plates the Beograd garage lets in for good."""
    require_admin(session, creds)
    return session.exec(select(GaragePlate).order_by(GaragePlate.plate)).all()


@router.delete("/garage/plates/{plate_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_standing_plate(plate_id: int, session: WriteSessionDep, creds: CredsDep):
    """Admin-only: a plate is no longer let in for good; its coming rides
    are asked about again, as new ones."""
    admin = require_admin(session, creds)
    row = session.get(GaragePlate, plate_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Plate not found")
    audit.record(session, admin, "plate_standing_removed", row.owner_name, changes=[("plate", row.plate, None)])
    session.delete(row)
    session.commit()


@router.get("/summary")
def summary(session: SessionDep, creds: CredsDep, month: str = Query(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")):
    """Admin-only: the month's figures per person (fleet.month_summary)."""
    require_admin(session, creds)
    return fleet.month_summary(session, month)
