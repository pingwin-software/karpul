"""The shared bus: a bus the office pays for, run by an outside provider.

Not everyone drives and not every day has a car going, so the office also
pays for a bus. Karpul keeps its timetable and its seats beside the cars:

* a **provider** (`BusProvider`) is the company that runs it;
* a **line** (`BusLine`) is one departure: a way, a time, how many seats the
  bus has, and when it runs: once, on one day (the bus to the team day, which
  is what the office mostly hires one for), or every week on its weekdays.
  The way back is a line of its own. Admins keep both (`routers/buses.py`);
* a **seat** (`BusSeat`) is one account on one line on one day, taken and
  given up by the person themself, so the provider knows how many to expect;
* an **announcement** (`BusAnnouncement`) is the provider's word: the bus is
  late, a departure is off, the stop has moved. It is about one line or all
  of the provider's, about one day or in general, and shown through `until`.
  A `cancelled` one closes that day's seats.

**The provider has no account.** It gets one secret link from an admin
(`/bus#<key>`; the key sits after the `#`, so it reaches no server log, and
only its SHA-256 is stored, like a session token). The page behind it
(`components/ProviderDesk.tsx`) sends the key in `X-Provider-Key` and can do
three things: read its own lines with a head count for the days ahead (a
number, never who), post an announcement, take one of its own back. A new
link stops the old one.

Everything here is the rules; the routes are in `routers/buses.py`. Every
change is followed by `events.buses_changed()`, and the open tabs fetch the
buses again (`lib/buses.ts`).
"""

from __future__ import annotations

import secrets
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from typing import Any

from sqlmodel import Session, col, delete, or_, select

from . import push
from .auth import TOKEN_BYTES, hash_token
from .models import BusAnnouncement, BusLine, BusProvider, BusSeat, User, utcnow
from .services import stops_from_text

# How far ahead a seat can be taken, like a ride request.
MAX_AHEAD_DAYS = 92
# An announcement about no day in particular is shown this long.
NEWS_DAYS = 7
# The days ahead the provider's own page counts heads for.
DESK_DAYS = 14
# Without a day, an announcement is pushed to whoever rode that bus lately.
REGULAR_DAYS = 30


# --- the timetable ------------------------------------------------------------


def runs_on(line: BusLine, day: date) -> bool:
    """A bus that runs once runs on its day; any other on its weekdays."""
    if line.day is not None:
        return day == line.day
    return str(day.isoweekday()) in line.days


def has_left(line: BusLine, day: date, now: datetime | None = None) -> bool:
    return datetime.combine(day, line.departure_time) <= (now or datetime.now())


def line_label(line: BusLine) -> str:
    """A line in words, for the admin's log: its name, or its time and way."""
    return line.name or f"{line.departure_time.strftime('%H:%M')} {line.origin} → {line.destination}"


def line_read(line: BusLine, provider: BusProvider) -> dict[str, Any]:
    return {
        **line.model_dump(exclude={"stops", "created_at"}),
        "stops": stops_from_text(line.stops),
        "provider": provider.name,
        "provider_phone": provider.phone,
    }


def lines_read(session: Session, *, provider_id: int | None = None, retired: bool = False) -> list[dict[str, Any]]:
    """The lines in timetable order (departure, then id), each with its
    provider. A bus that ran once is history from the day after."""
    stmt = (
        select(BusLine, BusProvider)
        .join(BusProvider, col(BusLine.provider_id) == col(BusProvider.id))
        .where(or_(col(BusLine.day).is_(None), col(BusLine.day) >= date.today()))
    )
    if provider_id is not None:
        stmt = stmt.where(BusLine.provider_id == provider_id)
    if not retired:
        stmt = stmt.where(col(BusLine.active).is_(True))
    rows = session.exec(stmt.order_by(col(BusLine.departure_time), col(BusLine.id))).all()
    return [line_read(line, provider) for line, provider in rows]


def provider_read(provider: BusProvider) -> dict[str, Any]:
    return {
        "id": provider.id,
        "name": provider.name,
        "phone": provider.phone,
        "has_link": provider.key_hash is not None,
        "link_issued_at": provider.key_issued_at,
    }


# --- seats --------------------------------------------------------------------


def riders(session: Session, line_id: int, day: date) -> list[dict[str, Any]]:
    """Who has a seat on that line that day, in the order they took it."""
    rows = session.exec(
        select(User.id, User.first_name, User.last_name)
        .join(BusSeat, col(BusSeat.user_id) == col(User.id))
        .where(BusSeat.line_id == line_id, BusSeat.ride_date == day)
        .order_by(col(BusSeat.id))
    ).all()
    return [{"id": uid, "name": f"{first} {last}".strip()} for uid, first, last in rows]


def days_read(session: Session, date_from: date, date_to: date) -> list[dict[str, Any]]:
    """Every (line, day) somebody has a seat on in the range, with who."""
    rows = session.exec(
        select(BusSeat.line_id, BusSeat.ride_date, User.id, User.first_name, User.last_name)
        .join(User, col(BusSeat.user_id) == col(User.id))
        .where(BusSeat.ride_date >= date_from, BusSeat.ride_date <= date_to)
        .order_by(col(BusSeat.ride_date), col(BusSeat.line_id), col(BusSeat.id))
    ).all()
    out: dict[tuple[int, date], dict[str, Any]] = {}
    for line_id, day, uid, first, last in rows:
        entry = out.setdefault((line_id, day), {"line_id": line_id, "date": day, "riders": []})
        entry["riders"].append({"id": uid, "name": f"{first} {last}".strip()})
    return list(out.values())


def counts_read(session: Session, line_ids: list[int], date_from: date, date_to: date) -> list[dict[str, Any]]:
    """How many are coming on each of `line_ids` on each day of the range:
    the provider's view, a count and nothing about who."""
    if not line_ids:
        return []
    rows = session.exec(
        select(BusSeat.line_id, BusSeat.ride_date)
        .where(col(BusSeat.line_id).in_(line_ids), BusSeat.ride_date >= date_from, BusSeat.ride_date <= date_to)
        .order_by(col(BusSeat.ride_date), col(BusSeat.line_id))
    ).all()
    taken: dict[tuple[int, date], int] = {}
    for line_id, day in rows:
        taken[(line_id, day)] = taken.get((line_id, day), 0) + 1
    return [{"line_id": line_id, "date": day, "taken": n} for (line_id, day), n in taken.items()]


def desk_until(lines: list[dict[str, Any]], today: date | None = None) -> date:
    """The last day the provider's page counts heads for: DESK_DAYS ahead, or
    as far as its furthest bus that runs once (it is hired for that day)."""
    end = (today or date.today()) + timedelta(days=DESK_DAYS)
    return max([end, *(line["day"] for line in lines if line["day"] is not None)])


def forget_rider(session: Session, user_id: int) -> bool:
    """An account is going: its bus seats go with it. True when it had any."""
    had = session.exec(select(BusSeat.id).where(BusSeat.user_id == user_id)).first() is not None
    session.exec(delete(BusSeat).where(col(BusSeat.user_id) == user_id))
    return had


# --- announcements --------------------------------------------------------------


def announcement_read(row: BusAnnouncement, provider: BusProvider) -> dict[str, Any]:
    return {**row.model_dump(), "provider": provider.name}


def announcements_read(session: Session, *, provider_id: int | None = None, today: date | None = None) -> list[dict[str, Any]]:
    """What still holds (`until` today or later), newest first."""
    stmt = (
        select(BusAnnouncement, BusProvider)
        .join(BusProvider, col(BusAnnouncement.provider_id) == col(BusProvider.id))
        .where(BusAnnouncement.until >= (today or date.today()))
    )
    if provider_id is not None:
        stmt = stmt.where(BusAnnouncement.provider_id == provider_id)
    rows = session.exec(stmt.order_by(col(BusAnnouncement.id).desc())).all()
    return [announcement_read(row, provider) for row, provider in rows]


def is_cancelled(session: Session, line: BusLine, day: date) -> bool:
    """Has the provider called that departure off: the line itself that day,
    or everything it runs that day."""
    rows = session.exec(
        select(BusAnnouncement.line_id).where(
            BusAnnouncement.provider_id == line.provider_id,
            BusAnnouncement.kind == "cancelled",
            BusAnnouncement.day == day,
        )
    ).all()
    return any(line_id is None or line_id == line.id for line_id in rows)


def shown_until(day: date | None, today: date | None = None) -> date:
    return day if day is not None else (today or date.today()) + timedelta(days=NEWS_DAYS)


def riders_to_tell(session: Session, provider_id: int, line_id: int | None, day: date | None) -> list[int]:
    """Whose phone an announcement goes to: with a day, whoever has a seat on
    the line (or on any of the provider's lines) that day; without one,
    whoever had or has a seat there from REGULAR_DAYS ago on."""
    stmt = select(BusSeat.user_id).join(BusLine, col(BusSeat.line_id) == col(BusLine.id)).where(BusLine.provider_id == provider_id)
    if line_id is not None:
        stmt = stmt.where(BusSeat.line_id == line_id)
    if day is not None:
        stmt = stmt.where(BusSeat.ride_date == day)
    else:
        stmt = stmt.where(BusSeat.ride_date >= date.today() - timedelta(days=REGULAR_DAYS))
    return sorted(set(session.exec(stmt).all()))


# --- the provider's link ------------------------------------------------------


def issue_key(provider: BusProvider) -> str:
    """A fresh key for the provider's link; the one before stops working.
    Only its hash is kept. The caller adds and commits."""
    raw = secrets.token_urlsafe(TOKEN_BYTES)
    provider.key_hash = hash_token(raw)
    provider.key_issued_at = utcnow()
    return raw


def provider_for_key(session: Session, raw: str | None) -> BusProvider | None:
    if not raw:
        return None
    return session.exec(select(BusProvider).where(BusProvider.key_hash == hash_token(raw))).first()


# --- telling people -----------------------------------------------------------

# The second line of a bus notification, per language (the titles are push.TEXTS).
WORDS = {
    "en": {"line": lambda hhmm, a, b: f"{hhmm}, {a} to {b}", "all": lambda day, provider: f"{day}, every bus by {provider}"},
    "sr": {"line": lambda hhmm, a, b: f"{hhmm}, {a} do {b}", "all": lambda day, provider: f"{day}, svi autobusi prevoznika {provider}"},
}
PUSH_KIND = {"info": "bus_news", "delay": "bus_delayed", "cancelled": "bus_cancelled"}


@dataclass(frozen=True)
class News:
    """An announcement as plain values, for the push thread."""

    kind: str
    provider: str
    departure: time | None
    origin: str
    destination: str
    day: date | None
    minutes: int | None
    text: str
    tag: str


def message(news: News, locale: str) -> dict[str, str]:
    """One bus notification in the reader's language: what happened, then
    which bus and when, then the provider's own words. Tapping it opens the
    bus on that day (`/buses?day=`, App.tsx)."""
    t = push._texts(locale)
    words = WORDS.get(locale, WORDS["en"])
    if news.kind == "bus_news":
        title = t[news.kind](news.provider)
    elif news.kind == "bus_delayed":
        title = t[news.kind](news.minutes)
    else:
        title = t[news.kind]()
    where = ""
    if news.departure is not None and news.day is not None:
        where = push._when(t, news.day, news.departure, news.origin, news.destination)
    elif news.departure is not None:
        where = words["line"](news.departure.strftime("%H:%M"), news.origin, news.destination)
    elif news.day is not None:
        where = words["all"](t["day"](news.day), news.provider)
    body = "\n".join(part for part in (where, news.text) if part)
    url = f"/buses?day={news.day.isoformat()}" if news.day is not None else "/buses"
    return {"title": title, "body": body, "url": url, "tag": news.tag}


def tell(session: Session, user_ids: list[int], kind: str, provider: BusProvider, line: BusLine | None, *, day: date | None = None, minutes: int | None = None, text: str = "", tag: str = "") -> int:
    """Push `kind` about a bus to `user_ids`. Call before the session closes."""
    news = News(
        kind=kind,
        provider=provider.name,
        departure=line.departure_time if line is not None else None,
        origin=line.origin if line is not None else "",
        destination=line.destination if line is not None else "",
        day=day,
        minutes=minutes,
        text=text,
        tag=tag or f"{kind}-{provider.id}",
    )
    return push.notify_with(session, list(user_ids), kind, lambda locale: message(news, locale))


def announce(session: Session, row: BusAnnouncement, provider: BusProvider, line: BusLine | None) -> int:
    """Push a saved announcement to the people it is about."""
    who = riders_to_tell(session, provider.id, row.line_id, row.day)  # type: ignore[arg-type]
    return tell(session, who, PUSH_KIND[row.kind], provider, line, day=row.day, minutes=row.delay_minutes, text=row.body, tag=f"bus-news-{row.id}")
