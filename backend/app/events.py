"""In-process fan-out of board changes to connected WebSocket clients.

Karpul runs as one uvicorn worker (see the Dockerfile), so a plain in-memory
hub is enough: every mutation in the routers calls `hub.publish(...)` after its
commit, and every open `/api/ws` connection gets the event.

The routers are ordinary sync `def` handlers, which FastAPI runs on a worker
thread, while the WebSocket connections live on the event loop. Publishing
therefore never touches a socket directly: each subscriber owns an
`asyncio.Queue` plus the loop it was created on, and `publish` hands the event
over with `call_soon_threadsafe`. The connection's own task drains the queue
and does the sending, so one slow or broken client cannot stall a request.

Event shapes (JSON):

    {"type": "ride.created" | "ride.updated", "ride": <RideRead>}
    {"type": "ride.deleted", "ride_id": 12, "ride_date": "2026-09-10"}
                                  # a private ride's three go only to those who may see it (`ride_saved`)
    {"type": "cars.changed"}      # pool edited; rides may have been relabelled
    {"type": "request.saved", "request": <RideRequestRead>}
    {"type": "request.deleted", "request_id": 4}
    {"type": "photos.changed"}    # a profile photo came, went or changed name
    {"type": "guests.changed"}    # a guest list you own or are on changed; only those accounts hear
    {"type": "buses.changed"}     # a bus line, a seat on one or an announcement changed
    {"type": "ping"}              # keepalive, sent when nothing else happened

**Firms never hear each other.** Each subscription remembers the firm it
signed in to (`tenancy.current`, set from the host by the middleware) and
`publish` only reaches the subscriptions of the firm it is called for. Every
publisher runs inside a request or a firm's turn of a background loop, so the
firm is always known; publishing with none is a bug and raises.

If the app is ever run with several workers this hub has to be replaced by a
shared channel (Redis pub/sub or similar) — events published in one worker
would otherwise only reach the clients connected to that worker.
"""

from __future__ import annotations

import asyncio
import itertools
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy.orm import object_session

from . import tenancy
from .access import audience
from .models import Ride, RideRequest
from .schemas import RideRead, RideRequestRead
from .services import to_ride_read_dict

Event = dict[str, Any]


@dataclass
class Subscription:
    loop: asyncio.AbstractEventLoop
    # The firm the socket belongs to; events of other firms never reach it.
    tenant: str
    # The account the socket signed in as, so it can be shown the door (`disconnect`).
    user_id: int | None = None
    queue: asyncio.Queue[Event] = field(default_factory=asyncio.Queue)


class Hub:
    def __init__(self) -> None:
        self._subs: dict[int, Subscription] = {}
        self._ids = itertools.count()
        self._lock = threading.Lock()

    @property
    def connections(self) -> int:
        with self._lock:
            return len(self._subs)

    @contextmanager
    def subscribe(self, user_id: int | None = None) -> Iterator[Subscription]:
        """Register the calling task; must be entered from inside the event loop."""
        sub = Subscription(loop=asyncio.get_running_loop(), tenant=tenancy.current(), user_id=user_id)
        with self._lock:
            key = next(self._ids)
            self._subs[key] = sub
        try:
            yield sub
        finally:
            with self._lock:
                self._subs.pop(key, None)

    def publish(
        self, event: Event, *, user_id: int | None = None, only: set[int] | None = None, skip: set[int] | None = None
    ) -> None:
        """Queue `event` for every connection of the current firm, or only for
        `user_id`'s, or only for the accounts in `only`, or for everyone but
        those in `skip`. Safe to call from any thread."""
        firm = tenancy.current()
        with self._lock:
            subs = [
                s
                for s in self._subs.values()
                if s.tenant == firm
                and (user_id is None or s.user_id == user_id)
                and (only is None or s.user_id in only)
                and (skip is None or s.user_id not in skip)
            ]
        for sub in subs:
            try:
                sub.loop.call_soon_threadsafe(sub.queue.put_nowait, event)
            except RuntimeError:
                # The loop is closed (shutdown race); the subscriber is going away anyway.
                pass


hub = Hub()

# Not sent to the browser: tells the socket task to close (see routers/live.py).
DISCONNECT = "_disconnect"


def disconnect(user_id: int) -> None:
    """Close every live socket of an account that no longer exists."""
    hub.publish({"type": DISCONNECT}, user_id=user_id)


def ride_payload(ride: Ride) -> dict[str, Any]:
    """The same shape the REST endpoints return, made JSON-safe for the socket."""
    return RideRead.model_validate(to_ride_read_dict(ride)).model_dump(mode="json")


# Who was last sent each private ride (by ride id), so that whoever stops
# seeing one (taken off the guest list or out of the car, or the ride just
# went private) is told it is gone from their board, and nobody else hears a
# word of it. In memory, like the hub: after a restart the first news of a
# private ride takes it off every other board once.
_shown: dict[tuple[str, int], set[int]] = {}
_shown_lock = threading.Lock()


def ride_saved(ride: Ride, *, created: bool) -> None:
    """A ride for everyone goes to every tab. A private one goes only to the
    people who may see it (`access.audience`); to whoever saw it until now
    and no longer may, it is a ride that went."""
    event = {"type": "ride.created" if created else "ride.updated", "ride": ride_payload(ride)}
    session = object_session(ride)
    seen = audience(session, ride) if session is not None else None
    key = (tenancy.current(), ride.id)
    with _shown_lock:
        before = _shown.pop(key, None)  # type: ignore[arg-type]
        if seen is not None:
            _shown[key] = seen  # type: ignore[index]
    if seen is None:
        hub.publish(event)
        return
    hub.publish(event, only=seen)
    if created:
        return
    gone = {"type": "ride.deleted", "ride_id": ride.id, "ride_date": str(ride.ride_date)}
    if before is None:
        hub.publish(gone, skip=seen)
    elif before - seen:
        hub.publish(gone, only=before - seen)


def ride_deleted(ride_id: int, ride_date: Any, only: set[int] | None = None) -> None:
    """`only`: the ride was private, and these were the people who saw it
    (`access.audience`, asked before it was deleted)."""
    with _shown_lock:
        _shown.pop((tenancy.current(), ride_id), None)
    hub.publish({"type": "ride.deleted", "ride_id": ride_id, "ride_date": str(ride_date)}, only=only)


def cars_changed() -> None:
    hub.publish({"type": "cars.changed"})


def cars_state_changed() -> None:
    """A shared car was reported on or brought back: the state card fetches again."""
    hub.publish({"type": "cars.state"})


def request_saved(request: RideRequest) -> None:
    hub.publish({"type": "request.saved", "request": RideRequestRead.model_validate(request).model_dump(mode="json")})


def request_deleted(request_id: int) -> None:
    hub.publish({"type": "request.deleted", "request_id": request_id})


def photos_changed() -> None:
    hub.publish({"type": "photos.changed"})


def notices_changed(user_id: int) -> None:
    """That account has a seat notice to see (app/notices.py); nobody else hears."""
    hub.publish({"type": "notices.changed"}, user_id=user_id)


def resets_changed(admin_ids: list[int | None]) -> None:
    """A "forgot password" ask came, went or was decided: the admins' Approvals
    count fetches again. Only the admins hear it (`admin.admin_ids`)."""
    for uid in admin_ids:
        if uid is not None:
            hub.publish({"type": "resets.changed"}, user_id=uid)


def guests_changed(user_ids: list[int] | set[int]) -> None:
    """A guest list changed: its owner's other tabs and the guest it is about
    fetch theirs again (which private rides open for them). Nobody else hears."""
    for uid in user_ids:
        hub.publish({"type": "guests.changed"}, user_id=uid)


def buses_changed() -> None:
    """The bus timetable, who is on a bus, or what a provider announced
    changed (app/buses.py): every tab fetches the buses again."""
    hub.publish({"type": "buses.changed"})
