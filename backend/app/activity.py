"""What happened in the app over the last week, for the admins (*Activity*).

Two kinds of line (models.ActivityEvent):

* every change made through the API, recorded by `main.record_activity`
  after the answer went out: who (the account `require_user` found, or the one
  that just signed in), the route's template, the status and how long it took.
  Never a body: what was typed stays where it belongs.
* every notification Karpul meant to send (`push.notify`): to whom, which one,
  and whether it went out, was muted, or found no browser to go to. It is how
  an admin answers "why didn't she hear about it?".

Lines are gathered in memory for the request (or the background tick, with
`collect`) and written in one short transaction once it is over: never into
the request's own transaction, which may hold the write lock, and never lost
with a rollback that kept the change from happening either. A line from
outside `collect` is dropped. They are kept ACTIVITY_DAYS and then deleted by
the hourly housekeeping (`purge`).
"""

import contextvars
import logging
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete
from sqlmodel import Session

from .models import ActivityEvent, User

log = logging.getLogger("karpul.activity")

ACTIVITY_DAYS = 7


class Gathered:
    """The lines of one request or tick, and who is acting in it."""

    def __init__(self) -> None:
        self.actor_id: int | None = None
        self.actor_name: str = ""
        # The request's bearer token, for a change refused before its route
        # asked who was calling (a 422 from the schema).
        self.token: str | None = None
        self.lines: list[ActivityEvent] = []


_current: contextvars.ContextVar[Gathered | None] = contextvars.ContextVar("karpul_activity", default=None)


def begin() -> tuple[Gathered, contextvars.Token]:
    """Start gathering for this request; the caller `flush`es and `end`s."""
    gathered = Gathered()
    return gathered, _current.set(gathered)


def end(token: contextvars.Token) -> None:
    _current.reset(token)


def acting(user: User | None) -> None:
    """Who the lines of this request are by. The holder is one object shared by
    every copy of the context, so a sync route's worker thread reaches it too."""
    gathered = _current.get()
    if gathered is not None and user is not None:
        gathered.actor_id = user.id
        gathered.actor_name = user.display_name


def gathering() -> bool:
    return _current.get() is not None


def add(line: ActivityEvent) -> None:
    gathered = _current.get()
    if gathered is not None:
        gathered.lines.append(line)


def pushed(target: User | None, target_id: int, kind: str, outcome: str, ride_id: int | None = None) -> None:
    """A notification `kind` meant for `target_id`, and what became of it."""
    gathered = _current.get()
    if gathered is None:
        return
    gathered.lines.append(
        ActivityEvent(
            kind="push",
            actor_id=gathered.actor_id,
            actor_name=gathered.actor_name,
            target_id=target_id,
            target_name=target.display_name if target is not None else "",
            detail=kind,
            outcome=outcome,
            ride_id=ride_id,
        )
    )


WRITES = {"POST", "PUT", "PATCH", "DELETE"}
# Changes that happen by themselves on every start or poll, not something a
# person did: the screen counts, the browser's subscription renewed on every
# start, a signed-out browser asking after its password reset.
QUIET = {
    "POST /api/usage",
    "POST /api/push/subscriptions",
    "POST /api/auth/reset-requests/status",
}


def request_line(scope: dict, status: int, seconds: float, gathered: Gathered) -> ActivityEvent | None:
    """The line for a finished request, or None when it is not worth one: a
    read that went fine, or one of the QUIET writes."""
    method = scope.get("method", "")
    route = getattr(scope.get("route"), "path", None) or scope.get("path", "")
    name = f"{method} {route}"
    if method not in WRITES and status < 500:
        return None
    if name in QUIET and status < 500:
        return None
    ride = (scope.get("path_params") or {}).get("ride_id")
    try:
        ride_id = int(ride) if ride is not None else None
    except (TypeError, ValueError):
        ride_id = None
    return ActivityEvent(
        kind="request",
        actor_id=gathered.actor_id,
        actor_name=gathered.actor_name,
        route=name,
        status=status,
        ms=round(seconds * 1000),
        ride_id=ride_id,
    )


def flush(gathered: Gathered) -> None:
    """Write what was gathered, in a transaction of its own. Needs the firm set."""
    if not gathered.lines:
        return
    from . import tenancy

    if gathered.actor_id is None and gathered.token:
        from .auth import user_for_token

        try:
            with Session(tenancy.current_engine()) as session:
                acting_user = user_for_token(session, gathered.token)
                if acting_user is not None:
                    gathered.actor_id, gathered.actor_name = acting_user.id, acting_user.display_name
        except Exception:  # noqa: BLE001 - nameless is better than nothing
            pass
    for line in gathered.lines:
        if line.actor_id is None and gathered.actor_id is not None:
            line.actor_id, line.actor_name = gathered.actor_id, gathered.actor_name
    try:
        with Session(tenancy.current_engine()) as session:
            session.add_all(gathered.lines)
            session.commit()
    except Exception as exc:  # noqa: BLE001 - a log line must never break the app
        log.warning("could not write %d activity lines: %s", len(gathered.lines), exc)
    gathered.lines = []


@contextmanager
def collect() -> Iterator[Gathered]:
    """Gather for a background tick and write it when the tick is over (its
    own session closed by then, so nothing holds the write lock)."""
    gathered, token = begin()
    try:
        yield gathered
    finally:
        end(token)
        flush(gathered)


def purge(session: Session, now: datetime | None = None) -> int:
    """Delete the lines older than ACTIVITY_DAYS. The caller commits."""
    now = now or datetime.now(timezone.utc)
    cutoff = now - timedelta(days=ACTIVITY_DAYS)
    result = session.exec(delete(ActivityEvent).where(ActivityEvent.at < cutoff))  # type: ignore[call-overload,arg-type]
    return result.rowcount or 0
