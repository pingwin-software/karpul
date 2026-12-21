"""Karpul - lightweight carpooling for a community."""

import asyncio
import hashlib
import html
import logging
import os
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlmodel import Session

from . import activity, backfill, backfill_notice, geo, ratelimit, tenancy
from .database import get_session
from .fleet import seed_fuel_prices
from .geofence import GeoFence
from .housekeeping import backup_status, housekeeping_loop
from .models import Ride
from .monitoring import init_sentry
from .offices import fill_office_distances
from .reminders import reminder_loop
from .routers import (
    admin,
    auth,
    buses,
    cars,
    donate,
    drivers,
    fleet,
    guests,
    live,
    notices,
    odometer,
    people,
    photos,
    places,
    proposals,
    push,
    requests,
    rides,
    seats,
    site,
    stats,
    thread,
    trips,
    usage,
    waitlist,
)
from .seed import seed_corporate_cars
from .services import same_ride

# The app's own loggers (karpul.*) at INFO next to uvicorn's: push, reminders,
# slow and failed requests. uvicorn configures only its own loggers.
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("karpul.http")

# A request slower than this is logged; on one SQLite file that means
# something is waiting for the write lock.
SLOW_REQUEST_S = 1.0

init_sentry()

# Built frontend location. The Docker image sets KARPUL_FRONTEND_DIST=/app/static;
# a source checkout falls back to frontend/dist after `npm run build`.
FRONTEND_DIST = Path(
    os.getenv("KARPUL_FRONTEND_DIST")
    or Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
)


def start_firm(tenant_id: str) -> None:
    """The one-off work on start for one firm. The cars from
    `CORPORATE_CARS` and the shared Mazda's paper log belong to the first firm
    (the one from before there were firms) and are never given to another."""
    engine = tenancy.engine_for(tenant_id)
    first = tenant_id == tenancy.default_tenant()
    with Session(engine) as session:
        if first:
            seed_corporate_cars(session)
        seed_fuel_prices(session)
    if first:
        start_first_firm(engine)
    # The road between the offices is a known length (app/offices.py): rides
    # on it from before that was so get their distance.
    try:
        fill_office_distances(engine)
    except Exception:
        log.exception("Filling in the office distances failed for %s", tenant_id)
    # The offices as places on the map, and the pins of old rides to them (app/geo.py).
    try:
        geo.seed_places(engine)
    except Exception:
        log.exception("Seeding the known places failed for %s", tenant_id)


def start_first_firm(engine) -> None:
    # The shared Mazda's 2026 paper log, once (app/backfill.py). It must never
    # keep the app from starting.
    try:
        backfill.run_once(engine)
    except Exception:
        backfill.log.exception("Backfilling the shared-car log failed")
    # The coming log rides written before they waited for their drivers'
    # confirmation wait for it now, once.
    try:
        backfill.hold_once(engine)
    except Exception:
        backfill.log.exception("Holding the shared-car log's coming rides failed")
    # Once, while push is on: the people who should check those rides or claim
    # them (app/backfill_notice.py).
    try:
        backfill_notice.run_once(engine)
    except Exception:
        backfill.log.exception("Telling people about the shared-car log failed")


@asynccontextmanager
async def lifespan(_: FastAPI):
    # The platform database, the old single file moved in as the first firm,
    # every firm's schema up to date (app/tenancy.py); then each firm's own
    # start, as that firm (a push sent on start must know whose it is).
    for tenant_id in tenancy.start():
        with tenancy.use(tenant_id):
            start_firm(tenant_id)
    # Departure reminders (app/reminders.py); a no-op tick while push is off.
    reminders = asyncio.create_task(reminder_loop())
    # The nightly backup and the purge of expired rows (app/housekeeping.py).
    chores = asyncio.create_task(housekeeping_loop())
    try:
        yield
    finally:
        reminders.cancel()
        chores.cancel()


app = FastAPI(title="Karpul", version="0.1.0", lifespan=lifespan)

origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",") if o]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

# The 90-day board is the biggest thing on the wire and every tab reloads it on
# reconnect; compressed it is a fraction of the size on the office Wi-Fi.
app.add_middleware(GZipMiddleware, minimum_size=1000)

class ActivityMiddleware:
    """Each change made through the API becomes a line in the admins'
    *Activity* (app/activity.py): who, which route, the status and the time
    it took, never the body. Inside the firm's middleware, so the line lands in
    the firm's file; written once the answer is out, in its own transaction,
    with the notifications the request tried to send."""

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http" or not scope["path"].startswith("/api/"):
            await self.app(scope, receive, send)
            return
        gathered, token = activity.begin()
        for name, value in scope.get("headers", ()):
            if name == b"authorization" and value[:7].lower() == b"bearer ":
                gathered.token = value[7:].decode("latin-1").strip()
        started = time.perf_counter()
        answered = {"status": 500}

        async def sending(message) -> None:
            if message["type"] == "http.response.start":
                answered["status"] = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, sending)
        finally:
            activity.end(token)
            line = activity.request_line(scope, answered["status"], time.perf_counter() - started, gathered)
            if line is not None:
                # Last, so newest first it stands above the notifications it caused.
                gathered.lines.append(line)
            if gathered.lines:
                await asyncio.to_thread(activity.flush, gathered)


app.add_middleware(ActivityMiddleware)

# Which firm a request is for, from its host (app/tenancy.py). Every route,
# the socket included, runs inside it; a host that is no firm gets a 404.
app.add_middleware(tenancy.TenantMiddleware)

# Outermost: a request from outside KARPUL_ALLOWED_COUNTRIES gets nothing at all.
app.add_middleware(GeoFence)


WRITE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
# The doors count their own attempts (app/ratelimit.py).
UNTHROTTLED = ("/api/auth/login", "/api/auth/register", "/api/auth/reset")


@app.middleware("http")
async def throttle_writes(request: Request, call_next):
    """A ceiling on the writes one signed-in browser can make in a minute
    (`ratelimit.writes_by_token`), keyed by a hash of its bearer token, so it
    costs no database query. Reads, the socket and the doors pass untouched."""
    path = request.url.path
    auth_header = request.headers.get("authorization", "")
    if request.method in WRITE_METHODS and path.startswith("/api/") and not path.startswith(UNTHROTTLED) and auth_header:
        key = hashlib.sha256(auth_header.encode()).hexdigest()
        try:
            ratelimit.writes_by_token.check(key)
        except HTTPException as e:
            return JSONResponse({"detail": e.detail}, status_code=e.status_code, headers=e.headers)
        ratelimit.writes_by_token.hit(key)
    return await call_next(request)


@app.middleware("http")
async def log_slow_and_failed(request: Request, call_next):
    """uvicorn's access log has every request; this adds the ones worth a
    look: answered with a 5xx, slower than SLOW_REQUEST_S, or crashed (with
    the traceback; the exception carries on to Starlette's 500 and to Sentry)."""
    started = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        log.exception("%s %s crashed", request.method, request.url.path)
        raise
    elapsed = time.perf_counter() - started
    if response.status_code >= 500:
        log.error("%s %s -> %s in %.0f ms", request.method, request.url.path, response.status_code, elapsed * 1000)
    elif elapsed > SLOW_REQUEST_S:
        log.warning("%s %s took %.0f ms", request.method, request.url.path, elapsed * 1000)
    return response


app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(cars.router)
app.include_router(fleet.router)
app.include_router(rides.router)
app.include_router(seats.router)
app.include_router(people.router)
app.include_router(guests.router)
app.include_router(proposals.router)
app.include_router(drivers.router)
app.include_router(odometer.router)
app.include_router(waitlist.router)
app.include_router(places.router)
app.include_router(thread.router)
app.include_router(notices.router)
app.include_router(usage.router)
app.include_router(live.router)
app.include_router(push.router)
app.include_router(stats.router)
app.include_router(requests.router)
app.include_router(photos.router)
app.include_router(buses.router)
app.include_router(trips.router)
app.include_router(donate.router)
app.include_router(site.router)


@app.get("/api/health", tags=["meta"])
def health(session: Annotated[Session, Depends(get_session)]):
    """For the container's health check and an uptime monitor: 200 while the
    database answers, 503 when it does not. `backup` and `offsite` say how the
    nightly snapshot stands (`housekeeping.backup_status`); they never turn the
    answer into an error, the uptime check reads them (.github/workflows/uptime.yml)."""
    try:
        session.exec(text("SELECT 1"))  # type: ignore[call-overload]
    except Exception:
        log.exception("health check: database unreachable")
        return JSONResponse({"status": "error", "database": "unreachable"}, status_code=503)
    bind = session.get_bind()
    return {"status": "ok", **backup_status(getattr(bind, "engine", bind))}  # type: ignore[arg-type]


class HashedAssets(StaticFiles):
    """Vite names every bundle by content hash, so a browser may keep it for good
    and a returning phone downloads only `index.html`."""

    def file_response(self, *args, **kwargs):
        response = super().file_response(*args, **kwargs)
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return response


def ride_preview_tags(ride: Ride) -> str:
    """Open Graph tags for a shared ride link, so a chat app shows what the link
    is before anyone taps it: the ride's name when it has one, over who drives
    where and when. A private ride says only that it is one: the page is open
    to whoever holds the link, signed in or not. The values are escaped; the
    shell is otherwise untouched and the app itself reads the id from the path."""
    if ride.is_private:
        title, description = "A private ride", "Only the driver's guests can get in."
    else:
        free = max(ride.seats - len(ride.bookings), 0)
        seats = "1 free seat" if free == 1 else f"{free} free seats"
        way = f"{ride.driver_name} drives {ride.origin} to {ride.destination}"
        when = f"{ride.ride_date:%a %d %b} at {ride.departure_time:%H:%M}"
        rest = f"{when}, {ride.car_name}. {seats}." if free else f"{when}, {ride.car_name}. Full."
        title, description = (ride.name, f"{way}. {rest}") if ride.name else (way, rest)
    tags = [
        f'<meta property="og:title" content="{html.escape(title, quote=True)}">',
        f'<meta property="og:description" content="{html.escape(description, quote=True)}">',
        '<meta property="og:type" content="website">',
        '<meta property="og:site_name" content="Karpul">',
        f'<meta name="description" content="{html.escape(description, quote=True)}">',
    ]
    return "\n".join(tags)


def mount_frontend(app: FastAPI, dist: Path, load_ride=None) -> None:
    """Serve a Vite build from `dist` behind the API routes: hashed bundles from
    `/assets`, everything else (the shell, the service worker, the manifest, the
    icons) by its plain name with an SPA fallback. `/ride/{id}` is the shell
    with a preview of that ride in its head (`load_ride` fetches it; None
    means no preview, which tests use). A link carries the ride's key
    (`?k=`, services.share_key): one that says another ride had this id gets
    no preview, rather than the preview of whichever ride has the id now."""
    app.mount("/assets", HashedAssets(directory=dist / "assets"), name="assets")

    @app.get("/ride/{ride_id}", include_in_schema=False)
    def shared_ride(ride_id: int, k: str | None = None):
        shell = (dist / "index.html").read_text(encoding="utf-8")
        ride = load_ride(ride_id) if load_ride else None
        if ride is not None and same_ride(ride, k) and "</head>" in shell:
            shell = shell.replace("</head>", ride_preview_tags(ride) + "\n</head>", 1)
        return HTMLResponse(shell, headers={"Cache-Control": "no-cache"})

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str):
        candidate = dist / full_path
        # Anything outside /assets keeps its name across builds, so it must be
        # revalidated every time. The shell is tiny and must always point at the
        # current bundles, and `sw.js` must be re-fetched or an installed app would
        # never learn about a new build (the worker itself precaches the rest).
        file = candidate if full_path and candidate.is_file() else dist / "index.html"
        return FileResponse(file, headers={"Cache-Control": "no-cache"})


def _load_ride(ride_id: int) -> Ride | None:
    with Session(tenancy.current_engine()) as session:
        ride = session.get(Ride, ride_id)
        if ride is not None:
            ride.bookings  # noqa: B018 - load before the session closes
        return ride


# Serve the built frontend (if present) so a single process can host everything.
if FRONTEND_DIST.is_dir():
    mount_frontend(app, FRONTEND_DIST, _load_ride)
