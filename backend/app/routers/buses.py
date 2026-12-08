"""`/api/buses`: the bus (app/buses.py).

Three kinds of caller:

* **anyone signed in** reads the timetable with who is on which bus and what
  the providers have announced (`GET /api/buses`), and takes or gives up
  their own seat (`/{line_id}/seats`);
* **an admin** keeps the providers and their lines, makes a provider its
  link, and may post or remove an announcement on a provider's behalf
  (`/admin`, `/providers`, `/lines`, `/announcements`), each a line in the
  admin's log;
* **the provider**, with no account, through the key of its link in
  `X-Provider-Key` (`/provider`): its lines and a head count, and its own
  announcements. A wrong key is a 401 and counted per address.

Every change publishes `buses.changed` after its commit.
"""

from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from pydantic import ValidationError
from sqlmodel import Session, col, delete, func, select

from .. import audit, buses, ratelimit, trips
from ..admin import require_admin
from ..auth import CredsDep, require_user
from ..database import get_session, get_write_session
from ..events import buses_changed
from ..models import BusAnnouncement, BusLine, BusProvider, BusSeat
from ..schemas import (
    BusAdminRead,
    BusAnnouncementAdminIn,
    BusAnnouncementIn,
    BusAnnouncementRead,
    BusBoardRead,
    BusDayRead,
    BusDeskRead,
    BusLineIn,
    BusLineRead,
    BusLineUpdate,
    BusLinkOut,
    BusProviderIn,
    BusProviderRead,
    BusProviderUpdate,
    BusSeatIn,
)
from ..services import stops_from_text, stops_to_text

router = APIRouter(prefix="/api/buses", tags=["buses"])

SessionDep = Annotated[Session, Depends(get_session)]
WriteSessionDep = Annotated[Session, Depends(get_write_session)]
ProviderKey = Annotated[str | None, Header(alias="X-Provider-Key")]


def _line_or_404(session: Session, line_id: int) -> BusLine:
    line = session.get(BusLine, line_id)
    if line is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Bus line not found")
    return line


def _provider_or_404(session: Session, provider_id: int) -> BusProvider:
    provider = session.get(BusProvider, provider_id)
    if provider is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Bus provider not found")
    return provider


def _name_free(session: Session, name: str, exclude_id: int | None = None) -> None:
    existing = session.exec(select(BusProvider).where(func.lower(BusProvider.name) == name.lower())).first()
    if existing is not None and existing.id != exclude_id:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Another bus provider already goes by {name}")


# --- for everyone ---------------------------------------------------------------


@router.get("", response_model=BusBoardRead)
def bus_board(
    session: SessionDep,
    creds: CredsDep,
    date_from: date | None = Query(default=None, alias="from"),
    date_to: date | None = Query(default=None, alias="to"),
):
    """The timetable (the lines that run), who has a seat on which bus between
    `from` and `to` (today and the three months ahead when left out), the
    announcements that still hold, and the colleagues' own trips by train or
    bus in those days (app/trips.py)."""
    require_user(session, creds)
    start = date_from or date.today()
    end = date_to or start + timedelta(days=buses.MAX_AHEAD_DAYS)
    if end < start:
        raise HTTPException(422, "`to` must not be before `from`")
    if (end - start).days > buses.MAX_AHEAD_DAYS:
        raise HTTPException(422, f"Range may not exceed {buses.MAX_AHEAD_DAYS} days")
    return {
        "lines": buses.lines_read(session),
        "days": buses.days_read(session, start, end),
        "announcements": buses.announcements_read(session),
        "trips": trips.trips_read(session, start, end),
    }


@router.post("/{line_id}/seats", response_model=BusDayRead, status_code=status.HTTP_201_CREATED)
def take_seat(line_id: int, payload: BusSeatIn, session: WriteSessionDep, creds: CredsDep):
    """A seat for yourself on that line on that day. The write lock is held,
    so the last seat goes to one person."""
    user = require_user(session, creds)
    line = _line_or_404(session, line_id)
    day = payload.date
    if not line.active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Bus line not found")
    if day < date.today():
        raise HTTPException(422, "That day is already over")
    if day > date.today() + timedelta(days=buses.MAX_AHEAD_DAYS):
        raise HTTPException(422, "Take a seat at most three months ahead")
    if not buses.runs_on(line, day):
        raise HTTPException(422, "That bus does not run that day")
    if buses.has_left(line, day):
        raise HTTPException(status.HTTP_409_CONFLICT, "That bus has already left")
    if buses.is_cancelled(session, line, day):
        raise HTTPException(status.HTTP_409_CONFLICT, "That bus is cancelled that day")
    taken = session.exec(select(BusSeat.user_id).where(BusSeat.line_id == line.id, BusSeat.ride_date == day)).all()
    if user.id in taken:
        raise HTTPException(status.HTTP_409_CONFLICT, "You already have a seat on that bus")
    if len(taken) >= line.seats:
        raise HTTPException(status.HTTP_409_CONFLICT, "The bus is full")
    session.add(BusSeat(line_id=line.id, ride_date=day, user_id=user.id))  # type: ignore[arg-type]
    session.commit()
    buses_changed()
    return {"line_id": line.id, "date": day, "riders": buses.riders(session, line.id, day)}  # type: ignore[arg-type]


@router.delete("/{line_id}/seats", response_model=BusDayRead)
def give_up_seat(line_id: int, session: WriteSessionDep, creds: CredsDep, day: date = Query(alias="date")):
    """Give your seat on that line that day back."""
    user = require_user(session, creds)
    seat = session.exec(
        select(BusSeat).where(BusSeat.line_id == line_id, BusSeat.ride_date == day, BusSeat.user_id == user.id)
    ).first()
    if seat is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "You have no seat on that bus")
    session.delete(seat)
    session.commit()
    buses_changed()
    return {"line_id": line_id, "date": day, "riders": buses.riders(session, line_id, day)}


# --- the admin's desk -----------------------------------------------------------


@router.get("/admin", response_model=BusAdminRead)
def admin_desk(session: SessionDep, creds: CredsDep):
    require_admin(session, creds)
    providers = session.exec(select(BusProvider).order_by(func.lower(BusProvider.name))).all()
    return {"providers": [buses.provider_read(p) for p in providers], "lines": buses.lines_read(session, retired=True)}


@router.post("/providers", response_model=BusProviderRead, status_code=status.HTTP_201_CREATED)
def add_provider(payload: BusProviderIn, session: WriteSessionDep, creds: CredsDep):
    admin = require_admin(session, creds)
    _name_free(session, payload.name)
    provider = BusProvider(name=payload.name, phone=payload.phone)
    session.add(provider)
    audit.record(session, admin, "bus_provider_added", provider.name)
    session.commit()
    session.refresh(provider)
    buses_changed()
    return buses.provider_read(provider)


@router.patch("/providers/{provider_id}", response_model=BusProviderRead)
def edit_provider(provider_id: int, payload: BusProviderUpdate, session: WriteSessionDep, creds: CredsDep):
    admin = require_admin(session, creds)
    provider = _provider_or_404(session, provider_id)
    sent = payload.model_dump(exclude_unset=True)
    if sent.get("name") is None:
        sent.pop("name", None)
    if "name" in sent:
        _name_free(session, sent["name"], exclude_id=provider.id)
    changes = audit.diff(provider, sent)
    for key, value in sent.items():
        setattr(provider, key, value)
    session.add(provider)
    if changes:
        audit.record(session, admin, "bus_provider_edited", provider.name, changes=changes)
    session.commit()
    session.refresh(provider)
    buses_changed()
    return buses.provider_read(provider)


@router.delete("/providers/{provider_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_provider(provider_id: int, session: WriteSessionDep, creds: CredsDep):
    """A provider with no lines left goes, its link and its announcements with it."""
    admin = require_admin(session, creds)
    provider = _provider_or_404(session, provider_id)
    if session.exec(select(BusLine.id).where(BusLine.provider_id == provider.id)).first() is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, f"{provider.name} still has bus lines; remove them first")
    session.exec(delete(BusAnnouncement).where(col(BusAnnouncement.provider_id) == provider.id))
    audit.record(session, admin, "bus_provider_removed", provider.name)
    session.delete(provider)
    session.commit()
    buses_changed()


@router.post("/providers/{provider_id}/link", response_model=BusLinkOut, status_code=status.HTTP_201_CREATED)
def make_link(provider_id: int, session: WriteSessionDep, creds: CredsDep):
    """The provider's own link, made anew: the one handed over before stops
    working. There is no email to send it by; the admin passes it on."""
    admin = require_admin(session, creds)
    provider = _provider_or_404(session, provider_id)
    key = buses.issue_key(provider)
    session.add(provider)
    audit.record(session, admin, "bus_link_issued", provider.name)
    session.commit()
    return BusLinkOut(path=f"/bus#{key}")


@router.delete("/providers/{provider_id}/link", status_code=status.HTTP_204_NO_CONTENT)
def revoke_link(provider_id: int, session: WriteSessionDep, creds: CredsDep):
    admin = require_admin(session, creds)
    provider = _provider_or_404(session, provider_id)
    provider.key_hash = None
    provider.key_issued_at = None
    session.add(provider)
    audit.record(session, admin, "bus_link_revoked", provider.name)
    session.commit()


def _line_dict(line: BusLine) -> dict:
    return {**line.model_dump(exclude={"id", "created_at", "stops"}), "stops": stops_from_text(line.stops)}


def _coming_riders(session: Session, line: BusLine) -> list[int]:
    """The accounts with a seat on `line` from today on."""
    return sorted(set(session.exec(select(BusSeat.user_id).where(BusSeat.line_id == line.id, BusSeat.ride_date >= date.today())).all()))


@router.post("/lines", response_model=BusLineRead, status_code=status.HTTP_201_CREATED)
def add_line(payload: BusLineIn, session: WriteSessionDep, creds: CredsDep):
    admin = require_admin(session, creds)
    provider = _provider_or_404(session, payload.provider_id)
    if payload.day is not None and payload.day < date.today():
        raise HTTPException(422, "That day is already over")
    line = BusLine(**payload.model_dump(exclude={"stops"}), stops=stops_to_text(payload.stops))
    session.add(line)
    audit.record(session, admin, "bus_line_added", buses.line_label(line))
    session.commit()
    session.refresh(line)
    buses_changed()
    return buses.line_read(line, provider)


@router.patch("/lines/{line_id}", response_model=BusLineRead)
def edit_line(line_id: int, payload: BusLineUpdate, session: WriteSessionDep, creds: CredsDep):
    """A partial edit, held to the rules of a new line. A bus cannot shrink
    under the people already on it, and whoever has a seat on a day it stops
    running on (retired, a weekday dropped, moved to another day) loses it
    and is told."""
    admin = require_admin(session, creds)
    line = _line_or_404(session, line_id)
    before = _line_dict(line)
    sent = {k: v for k, v in payload.model_dump(exclude_unset=True).items() if v is not None or k in ("arrival_time", "day")}
    try:
        merged = BusLineIn.model_validate({**before, **sent})
    except ValidationError as exc:
        raise HTTPException(422, [{"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]} for e in exc.errors()]) from exc
    provider = _provider_or_404(session, merged.provider_id)
    if merged.day is not None and merged.day != line.day and merged.day < date.today():
        raise HTTPException(422, "That day is already over")
    if merged.seats < line.seats:
        fullest = session.exec(
            select(BusSeat.ride_date, func.count())
            .where(BusSeat.line_id == line.id, BusSeat.ride_date >= date.today())
            .group_by(col(BusSeat.ride_date))
            .order_by(func.count().desc(), col(BusSeat.ride_date))
        ).first()
        if fullest is not None and fullest[1] > merged.seats:
            busy_date, seat_count = fullest
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"{seat_count} people already have a seat on {busy_date}; the bus cannot have fewer seats",
            )
    after = merged.model_dump()
    changes = [(k, before[k], v) for k, v in after.items() if before[k] != v]
    for key, value in after.items():
        setattr(line, key, stops_to_text(value) if key == "stops" else value)
    # Seats on days the bus no longer runs: gone, and their people told.
    losers: set[int] = set()
    for seat in session.exec(select(BusSeat).where(BusSeat.line_id == line.id, BusSeat.ride_date >= date.today())).all():
        if not line.active or not buses.runs_on(line, seat.ride_date):
            losers.add(seat.user_id)
            session.delete(seat)
    session.add(line)
    if changes:
        shown = [(k, ", ".join(a) if k == "stops" else a, ", ".join(b) if k == "stops" else b) for k, a, b in changes]
        audit.record(session, admin, "bus_line_edited", buses.line_label(line), changes=shown)
    session.commit()
    session.refresh(line)
    if losers:
        buses.tell(session, sorted(losers), "bus_off", provider, line, tag=f"bus-off-{line.id}")
    buses_changed()
    return buses.line_read(line, provider)


@router.delete("/lines/{line_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_line(line_id: int, session: WriteSessionDep, creds: CredsDep):
    """Delete a line with its seats and its own announcements; whoever had a
    seat still ahead is told. Retiring it (`active` off) keeps the history."""
    admin = require_admin(session, creds)
    line = _line_or_404(session, line_id)
    provider = _provider_or_404(session, line.provider_id)
    losers = _coming_riders(session, line)
    if losers:
        buses.tell(session, losers, "bus_off", provider, line, tag=f"bus-off-{line.id}")
    session.exec(delete(BusSeat).where(col(BusSeat.line_id) == line.id))
    session.exec(delete(BusAnnouncement).where(col(BusAnnouncement.line_id) == line.id))
    audit.record(session, admin, "bus_line_removed", buses.line_label(line))
    session.delete(line)
    session.commit()
    buses_changed()


# --- announcements --------------------------------------------------------------


def _post(session: Session, provider: BusProvider, payload: BusAnnouncementIn, *, author: str, by_provider: bool) -> tuple[BusAnnouncement, BusLine | None]:
    """Check and add an announcement in the caller's transaction."""
    line = None
    if payload.line_id is not None:
        line = session.get(BusLine, payload.line_id)
        if line is None or line.provider_id != provider.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Bus line not found")
    if payload.day is not None:
        if payload.day < date.today():
            raise HTTPException(422, "That day is already over")
        if line is not None and not buses.runs_on(line, payload.day):
            raise HTTPException(422, "That bus does not run that day")
    row = BusAnnouncement(
        provider_id=provider.id,  # type: ignore[arg-type]
        line_id=payload.line_id,
        day=payload.day,
        kind=payload.kind,
        delay_minutes=payload.delay_minutes,
        body=payload.body,
        author=author,
        by_provider=by_provider,
        until=buses.shown_until(payload.day),
    )
    session.add(row)
    return row, line


@router.post("/announcements", response_model=BusAnnouncementRead, status_code=status.HTTP_201_CREATED)
def admin_announce(payload: BusAnnouncementAdminIn, session: WriteSessionDep, creds: CredsDep):
    """An admin passing on what the provider said some other way."""
    admin = require_admin(session, creds)
    ratelimit.spend("bus_news", admin.id)
    provider = _provider_or_404(session, payload.provider_id)
    row, line = _post(session, provider, payload, author=admin.display_name, by_provider=False)
    audit.record(session, admin, "bus_announced", provider.name)
    session.commit()
    session.refresh(row)
    buses.announce(session, row, provider, line)
    buses_changed()
    return buses.announcement_read(row, provider)


@router.delete("/announcements/{announcement_id}", status_code=status.HTTP_204_NO_CONTENT)
def admin_unannounce(announcement_id: int, session: WriteSessionDep, creds: CredsDep):
    admin = require_admin(session, creds)
    row = session.get(BusAnnouncement, announcement_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Announcement not found")
    provider = _provider_or_404(session, row.provider_id)
    audit.record(session, admin, "bus_announcement_removed", provider.name)
    session.delete(row)
    session.commit()
    buses_changed()


# --- the provider's own page ----------------------------------------------------


def _require_provider(session: Session, request: Request, key: str | None) -> BusProvider:
    """The provider behind the link's key, or a 401; wrong keys are counted
    per address like wrong reset links."""
    ip = ratelimit.client_ip(request)
    ratelimit.provider_key_attempts.check(ip)
    provider = buses.provider_for_key(session, key)
    if provider is None:
        ratelimit.provider_key_attempts.hit(ip)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "This link does not work any more; ask the office for a new one")
    return provider


@router.get("/provider", response_model=BusDeskRead)
def provider_desk(session: SessionDep, request: Request, key: ProviderKey = None):
    """What the provider's link shows: its lines, how many are coming on each
    in the next DESK_DAYS days (and on its buses that run once, however far
    off), and what it has announced."""
    provider = _require_provider(session, request, key)
    lines = buses.lines_read(session, provider_id=provider.id)
    today = date.today()
    return {
        "provider": provider.name,
        "lines": lines,
        "counts": buses.counts_read(session, [line["id"] for line in lines], today, buses.desk_until(lines, today)),
        "announcements": buses.announcements_read(session, provider_id=provider.id),
    }


@router.post("/provider/announcements", response_model=BusAnnouncementRead, status_code=status.HTTP_201_CREATED)
def provider_announce(payload: BusAnnouncementIn, session: WriteSessionDep, request: Request, key: ProviderKey = None):
    provider = _require_provider(session, request, key)
    ratelimit.spend("bus_news", f"provider:{provider.id}")
    row, line = _post(session, provider, payload, author=provider.name, by_provider=True)
    session.commit()
    session.refresh(row)
    buses.announce(session, row, provider, line)
    buses_changed()
    return buses.announcement_read(row, provider)


@router.delete("/provider/announcements/{announcement_id}", status_code=status.HTTP_204_NO_CONTENT)
def provider_unannounce(announcement_id: int, session: WriteSessionDep, request: Request, key: ProviderKey = None):
    """The provider takes back one of its own announcements."""
    provider = _require_provider(session, request, key)
    row = session.get(BusAnnouncement, announcement_id)
    if row is None or row.provider_id != provider.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Announcement not found")
    session.delete(row)
    session.commit()
    buses_changed()
