"""Firms (app/tenancy.py): one database file each, and nothing crosses between them."""

from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, select

from app import database, events, housekeeping, ratelimit, tenancy
from app.database import make_engine
from app.main import app
from app.models import User
from tests.conftest import make_person

TOMORROW = (date.today() + timedelta(days=1)).isoformat()


def own_ride(driver: str) -> dict:
    return {
        "ride_date": TOMORROW,
        "car_type": "own",
        "car_name": "Blue Golf",
        "driver_name": driver,
        "origin": "Novi Sad",
        "destination": "HQ",
        "departure_time": "07:30",
        "return_time": "16:30",
        "seats": 2,
    }


def fresh_engine():
    target = make_engine("sqlite://", poolclass=StaticPool)
    SQLModel.metadata.create_all(target)
    return target


@pytest.fixture()
def two_firms(monkeypatch):
    """Firms "a" and "b", reached on a.test and b.test, each on its own
    in-memory database; any other host is no firm."""
    engines = {"a": fresh_engine(), "b": fresh_engine()}
    tenancy.use_engines(engines)
    hosts = {"a.test": "a", "b.test": "b"}
    monkeypatch.setattr(tenancy, "resolve", lambda host: hosts.get((host or "").split(":")[0]))
    return engines


def signed_in(engine, name: str, host: str) -> TestClient:
    _, token = make_person(engine, name)
    c = TestClient(app, base_url=f"http://{host}")
    c.headers["Authorization"] = f"Bearer {token}"
    return c


def test_firms_see_only_their_own_people_and_rides(two_firms):
    ana = signed_in(two_firms["a"], "Ana Petrović", "a.test")
    bojan = signed_in(two_firms["b"], "Bojan Ilić", "b.test")

    assert ana.post("/api/rides", json=own_ride("Ana Petrović")).status_code == 201

    assert [p["display_name"] for p in ana.get("/api/people").json()] == ["Ana Petrović"]
    assert [p["display_name"] for p in bojan.get("/api/people").json()] == ["Bojan Ilić"]
    assert len(ana.get("/api/rides", params={"date": TOMORROW}).json()) == 1
    assert bojan.get("/api/rides", params={"date": TOMORROW}).json() == []
    # The ride is in a's file and nowhere else.
    with Session(two_firms["b"]) as s:
        assert s.exec(select(User)).all()[0].first_name == "Bojan"


def test_a_session_is_good_only_in_its_own_firm(two_firms):
    ana = signed_in(two_firms["a"], "Ana Petrović", "a.test")
    elsewhere = TestClient(app, base_url="http://b.test")
    elsewhere.headers["Authorization"] = ana.headers["Authorization"]

    assert ana.get("/api/auth/me").status_code == 200
    assert elsewhere.get("/api/auth/me").status_code == 401


def test_a_host_that_is_no_firm_gets_nothing(two_firms):
    r = TestClient(app, base_url="http://nobody.test").get("/api/health")
    assert r.status_code == 404
    assert r.json() == {"detail": "No such Karpul"}


def test_the_live_board_never_carries_another_firms_news(two_firms):
    ana = signed_in(two_firms["a"], "Ana Petrović", "a.test")
    bojan = signed_in(two_firms["b"], "Bojan Ilić", "b.test")
    token = bojan.headers["Authorization"].removeprefix("Bearer ")

    with bojan.websocket_connect("ws://b.test/api/ws") as ws:
        ws.send_json({"type": "auth", "token": token})
        assert ws.receive_json() == {"type": "hello"}
        assert ana.post("/api/rides", json=own_ride("Ana Petrović")).status_code == 201
        assert bojan.post("/api/rides", json=own_ride("Bojan Ilić")).status_code == 201
        # The first thing b's board hears is b's own ride: a's never came.
        event = ws.receive_json()
        assert event["type"] == "ride.created"
        assert event["ride"]["driver_name"] == "Bojan Ilić"


def test_publishing_with_no_firm_is_a_loud_bug():
    token = tenancy._current.set(None)
    try:
        with pytest.raises(tenancy.NoTenant):
            events.cars_changed()
    finally:
        tenancy._current.reset(token)


def test_rate_limits_count_per_firm():
    limiter = ratelimit.Limiter(1, 60)
    with tenancy.use("a"):
        limiter.hit("7")
        with pytest.raises(Exception, match="Too many"):
            limiter.check("7")
    with tenancy.use("b"):
        limiter.check("7")  # account 7 of firm b is someone else


def test_each_firm_has_its_own_backup_folder(tmp_path, monkeypatch):
    monkeypatch.delenv("KARPUL_BACKUP_DIR", raising=False)
    firm_file = make_engine(f"sqlite:///{tmp_path / 'tenants' / 'acme.db'}")
    assert housekeeping.backup_dir(firm_file) == tmp_path / "backups" / "acme"
    monkeypatch.setenv("KARPUL_BACKUP_DIR", str(tmp_path / "snapshots"))
    assert housekeeping.backup_dir(firm_file) == tmp_path / "snapshots" / "acme"
    # An old single file keeps the folder it always had.
    single = make_engine(f"sqlite:///{tmp_path / 'karpul.db'}")
    assert housekeeping.backup_dir(single) == tmp_path / "snapshots"


def test_the_old_database_becomes_the_first_firm_once(tmp_path, monkeypatch):
    legacy = tmp_path / "old" / "karpul.db"
    legacy.parent.mkdir()
    monkeypatch.setattr(database, "DATABASE_URL", f"sqlite:///{legacy}")
    old = make_engine(f"sqlite:///{legacy}")
    SQLModel.metadata.create_all(old)
    make_person(old, "Ana Petrović")
    old.dispose()

    assert tenancy.start() == ["se"]

    moved = list(legacy.parent.glob("karpul.db.moved-*"))
    assert not legacy.exists() and len([m for m in moved if m.suffix != ".db-wal"]) >= 1
    assert tenancy.tenant_file("se").exists()
    with Session(tenancy.engine_for("se")) as s:
        assert [u.first_name for u in s.exec(select(User))] == ["Ana"]
    # A second start finds the firm in place and moves nothing.
    assert tenancy.start() == ["se"]
    assert tenancy.all_tenants()[0]["slug"] == "se"
    with Session(tenancy.engine_for("se")) as s:
        assert len(s.exec(select(User)).all()) == 1


def test_a_fresh_install_starts_with_the_first_firm_and_no_old_file(tmp_path, monkeypatch):
    monkeypatch.setattr(database, "DATABASE_URL", f"sqlite:///{tmp_path / 'nothing-here.db'}")
    assert tenancy.start() == ["se"]
    assert tenancy.tenant_file("se").exists()


def test_firm_ids_are_dns_labels():
    for bad in ("", "UPPER", "-dash", "dash-", "a b", "../etc", "x" * 40):
        with pytest.raises(LookupError):
            tenancy.tenant_file(bad)
    assert tenancy.tenant_file("acme-2").name == "acme-2.db"


def test_nothing_imports_the_old_single_engine():
    assert not hasattr(database, "engine")
