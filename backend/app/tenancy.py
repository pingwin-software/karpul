"""Firms: one Karpul per firm, each in its own SQLite file.

The layout (all under the data folder, `/data` in production)::

    platform.db          the firms themselves (`tenant`), later the superadmins
    tenants/<id>.db      one firm's whole Karpul, the schema `database.py` knows
    backups/<id>/        that firm's nightly snapshots (app/housekeeping.py)

Why a file per firm and not a firm column on every table: Karpul's unit is
already "the database file" (one write lock, idempotent migrations on start,
a nightly snapshot of the file), so making that unit one firm keeps every
query as it is and makes a leak between firms impossible by construction: a
request can only reach the file it was given. See docs/multi-tenancy-plan.md.

**The current firm** is a context variable. `TenantMiddleware` sets it for
every request and socket from the host it came in on (`resolve`); the
background loops set it with `use(...)` for each firm in turn. Everything that
needs the database asks `current_engine()`, which raises `NoTenant` when no
firm is set, so a missing firm is a loud bug and never a quiet read of
someone else's data. Thread pools that outlive the request (the push sender)
carry the context along with `contextvars.copy_context()`.

**Which firm a host is** (`site`): with `KARPUL_BASE_DOMAIN` set (`karpul.dev`)
a firm is `<slug>.karpul.dev`; the base domain and `www.` are the finder,
whose API still answers as the first firm while old links and sessions move
over; reserved names (`RESERVED`) and unknown slugs are no firm. With no base
domain (development, tests) every host is the first firm, `KARPUL_DEFAULT_TENANT`
("se"). On first start the old single file (`DATABASE_URL`) is moved into
`tenants/se.db` (`adopt_legacy_database`).
"""

from __future__ import annotations

import logging
import os
import re
import sqlite3
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit

from sqlalchemy import Column, DateTime, MetaData, String, Table, insert, select
from sqlalchemy.engine import Engine, make_url

from . import database

log = logging.getLogger("karpul.tenancy")

# A firm's id names its file, so it never changes; its slug (the subdomain)
# may. Lower-case letters, digits and inner dashes, as a DNS label allows.
TENANT_ID = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$")

platform_metadata = MetaData()

tenant_table = Table(
    "tenant",
    platform_metadata,
    Column("id", String, primary_key=True),
    Column("slug", String, nullable=False, unique=True),
    Column("name", String, nullable=False),
    Column("created_at", DateTime, nullable=False),
    Column("suspended_at", DateTime, nullable=True),
)


class NoTenant(RuntimeError):
    """The database was asked for with no firm set: a wiring bug."""


def default_tenant() -> str:
    """The firm that existed before there were firms, and (for now) the only one."""
    return os.getenv("KARPUL_DEFAULT_TENANT", "se").strip() or "se"


# --- where things live ------------------------------------------------------


def legacy_database_file() -> Path | None:
    """The single file Karpul used before firms (`DATABASE_URL`), or None when
    that is not a SQLite file (the tests' in-memory database)."""
    url = make_url(database.DATABASE_URL)
    if url.drivername.split("+")[0] != "sqlite" or not url.database or url.database == ":memory:":
        return None
    return Path(url.database)


def data_dir() -> Path:
    """`KARPUL_DATA_DIR`, else the folder the old single file lived in (`/data`
    in production, `backend/data` in a checkout)."""
    configured = os.getenv("KARPUL_DATA_DIR", "").strip()
    if configured:
        return Path(configured)
    legacy = legacy_database_file()
    return legacy.parent if legacy is not None else database.DATA_DIR


def tenants_dir() -> Path:
    return data_dir() / "tenants"


def tenant_file(tenant_id: str) -> Path:
    if not TENANT_ID.match(tenant_id):
        raise LookupError(f"not a firm id: {tenant_id!r}")
    return tenants_dir() / f"{tenant_id}.db"


# --- engines ------------------------------------------------------------------

_engines: dict[str, Engine] = {}
_platform: Engine | None = None
_engines_lock = threading.Lock()


def engine_for(tenant_id: str) -> Engine:
    """The firm's engine, built once (`database.make_engine`, so every firm
    gets WAL and the write lock)."""
    with _engines_lock:
        target = _engines.get(tenant_id)
        if target is None:
            path = tenant_file(tenant_id)
            path.parent.mkdir(parents=True, exist_ok=True)
            target = _engines[tenant_id] = database.make_engine(f"sqlite:///{path}")
        return target


def platform_engine() -> Engine:
    global _platform
    with _engines_lock:
        if _platform is None:
            url = os.getenv("KARPUL_PLATFORM_DATABASE_URL", "").strip()
            if not url:
                data_dir().mkdir(parents=True, exist_ok=True)
                url = f"sqlite:///{data_dir() / 'platform.db'}"
            _platform = database.make_engine(url)
        return _platform


def use_engines(tenants: dict[str, Engine], platform: Engine | None = None) -> None:
    """Point firms (and the platform) at engines built elsewhere: the tests'
    in-memory databases. Replaces whatever was there."""
    global _platform
    with _engines_lock:
        _engines.clear()
        _engines.update(tenants)
        if platform is not None:
            _platform = platform
    forget_slugs()


def dispose_engines() -> None:
    global _platform
    with _engines_lock:
        for target in _engines.values():
            target.dispose()
        _engines.clear()
        if _platform is not None:
            _platform.dispose()
        _platform = None
    forget_slugs()


# --- the current firm ---------------------------------------------------------

_current: ContextVar[str | None] = ContextVar("karpul_tenant", default=None)


def current_or_none() -> str | None:
    return _current.get()


def current() -> str:
    tenant_id = _current.get()
    if tenant_id is None:
        raise NoTenant("no firm is set for this request or task")
    return tenant_id


def current_engine() -> Engine:
    return engine_for(current())


@contextmanager
def use(tenant_id: str) -> Iterator[str]:
    """Run the block as `tenant_id` (a background loop's turn for one firm)."""
    token = _current.set(tenant_id)
    try:
        yield tenant_id
    finally:
        _current.reset(token)


# --- the platform's own database -------------------------------------------------


def init_platform() -> None:
    platform_metadata.create_all(platform_engine())


def all_tenants() -> list[dict]:
    with platform_engine().connect() as conn:
        return [dict(r._mapping) for r in conn.execute(select(tenant_table).order_by(tenant_table.c.id))]


def tenant_info(tenant_id: str) -> dict | None:
    """One firm's row (id, slug, name, created_at, suspended_at), or None."""
    with platform_engine().connect() as conn:
        row = conn.execute(select(tenant_table).where(tenant_table.c.id == tenant_id)).first()
    return dict(row._mapping) if row is not None else None


def active_tenants() -> list[str]:
    """The ids of the firms that are not suspended, which is who the
    background loops work for."""
    return [t["id"] for t in all_tenants() if t["suspended_at"] is None]


def add_tenant(tenant_id: str, name: str, slug: str | None = None, now: datetime | None = None) -> None:
    tenant_file(tenant_id)  # validates the id
    with platform_engine().begin() as conn:
        conn.execute(
            insert(tenant_table).values(id=tenant_id, slug=slug or tenant_id, name=name, created_at=now or datetime.now())
        )
    forget_slugs()


# --- which firm a host is ------------------------------------------------------------

# Names under the base domain that are never a firm: the finder (www), the
# Backoffice (admin), the bus providers' desk (bus), and a few kept back so a
# firm can never take them.
RESERVED = frozenset({"www", "admin", "bus", "api", "app", "mail", "static", "status", "staging"})

# slug -> firm id for the active firms, read from platform.db at most every
# SLUG_CACHE_SECONDS (a new or suspended firm is seen that quickly; add_tenant
# clears it at once).
SLUG_CACHE_SECONDS = 30.0
_slugs: dict[str, str] = {}
_slugs_read_at = 0.0
_slugs_lock = threading.Lock()


def base_domain() -> str:
    """`KARPUL_BASE_DOMAIN` (`karpul.dev`, or `staging.karpul.dev` on staging):
    firms live one label under it. Empty (development, the tests, the
    end-to-end run) means one firm on every host, as before subdomains."""
    return os.getenv("KARPUL_BASE_DOMAIN", "").strip().lower().strip(".")


def host_name(host: str | None) -> str:
    """The host without its port, lower case; "" for none."""
    if not host:
        return ""
    try:
        return (urlsplit(f"//{host}").hostname or "").lower().rstrip(".")
    except ValueError:
        return ""


def forget_slugs() -> None:
    global _slugs_read_at
    with _slugs_lock:
        _slugs.clear()
        _slugs_read_at = 0.0


def firm_by_slug(slug: str) -> str | None:
    """The active firm answering to `slug`, or None."""
    global _slugs_read_at
    now = time.monotonic()
    with _slugs_lock:
        if not _slugs_read_at or now - _slugs_read_at > SLUG_CACHE_SECONDS:
            _slugs.clear()
            for t in all_tenants():
                if t["suspended_at"] is None:
                    _slugs[t["slug"]] = t["id"]
            _slugs_read_at = now
        return _slugs.get(slug)


def firm_by_name(text: str) -> dict | None:
    """The active firm whose slug or name is `text`, case aside, or None. The
    finder's lookup: an exact answer or nothing, so it never lists firms."""
    wanted = " ".join(text.split()).casefold()
    if not wanted:
        return None
    for t in all_tenants():
        if t["suspended_at"] is None and wanted in (t["slug"].casefold(), " ".join(t["name"].split()).casefold()):
            return t
    return None


def site(host: str | None) -> tuple[str, str | None]:
    """What a host is: `("firm", id)` for `<slug>.<base>`, `("finder", id)` for
    the base domain itself and `www.` (the finder; its API still answers as
    the first firm while the old links and sessions move over), `("none",
    None)` for a reserved or unknown name. With no base domain set, or a host
    outside it (localhost, the container's own health check), every host is
    the first firm."""
    base = base_domain()
    name = host_name(host)
    if not base or not (name == base or name.endswith("." + base)):
        return "firm", default_tenant()
    if name in (base, "www." + base):
        return "finder", default_tenant()
    label = name[: -len(base) - 1]
    if "." in label or label in RESERVED:
        return "none", None
    tenant_id = firm_by_slug(label)
    return ("firm", tenant_id) if tenant_id else ("none", None)


def resolve(host: str | None) -> str | None:
    """The firm a request is for, from its host; None for no firm at all."""
    return site(host)[1]


def firm_url(slug: str) -> str:
    """Where a firm lives: `https://<slug>.<base>`; "" with no base domain."""
    base = base_domain()
    return f"https://{slug}.{base}" if base else ""


# --- moving the old single file in -------------------------------------------------


def adopt_legacy_database(now: datetime | None = None) -> Path | None:
    """Make the old single database the default firm's, once.

    The copy goes through SQLite's backup API after a checkpoint, so commits
    still in the WAL come along and the copy is consistent; it lands under a
    temporary name and is renamed into place. The old file is then renamed
    `karpul.db.moved-<date>` (kept, never deleted) so nothing can write to it
    again. Every step is safe to repeat after a crash half way. Returns the
    old file's new name, or None when there was nothing to move.
    """
    legacy = legacy_database_file()
    if legacy is None or not legacy.exists():
        return None
    target = tenant_file(default_tenant())
    if not target.exists():
        target.parent.mkdir(parents=True, exist_ok=True)
        partial = target.with_name(target.name + ".part")
        src = sqlite3.connect(str(legacy))
        try:
            src.execute("PRAGMA wal_checkpoint(TRUNCATE)")
            dst = sqlite3.connect(str(partial))
            try:
                src.backup(dst)
            finally:
                dst.close()
        finally:
            src.close()
        partial.replace(target)
        log.info("moved the database %s into %s", legacy, target)
    now = now or datetime.now()
    kept = legacy.with_name(f"{legacy.name}.moved-{now:%Y%m%d-%H%M%S}")
    legacy.rename(kept)
    for suffix in ("-wal", "-shm"):
        companion = legacy.with_name(legacy.name + suffix)
        if companion.exists():
            companion.rename(kept.with_name(kept.name + suffix))
    return kept


def start() -> list[str]:
    """On start: the platform database, the old file moved in, the default
    firm registered, and every firm's schema brought up to date. Returns the
    active firms."""
    init_platform()
    adopt_legacy_database()
    known = {t["id"] for t in all_tenants()}
    if default_tenant() not in known:
        add_tenant(default_tenant(), os.getenv("KARPUL_DEFAULT_TENANT_NAME", "").strip() or default_tenant().upper())
    firms = active_tenants()
    for tenant_id in firms:
        database.prepare_schema(engine_for(tenant_id))
    return firms


# --- requests ---------------------------------------------------------------------


class TenantMiddleware:
    """Sets the firm for each request and socket from its host. A host that is
    no firm gets a 404 (a socket is closed) before any route runs."""

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] not in ("http", "websocket"):
            await self.app(scope, receive, send)
            return
        host = None
        for name, value in scope.get("headers", ()):
            if name == b"host":
                host = value.decode("latin-1")
                break
        tenant_id = resolve(host)
        if tenant_id is None:
            if scope["type"] == "websocket":
                await send({"type": "websocket.close", "code": 4404})
                return
            body = b'{"detail":"No such Karpul"}'
            await send(
                {
                    "type": "http.response.start",
                    "status": 404,
                    "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())],
                }
            )
            await send({"type": "http.response.body", "body": body})
            return
        token = _current.set(tenant_id)
        try:
            await self.app(scope, receive, send)
        finally:
            _current.reset(token)
