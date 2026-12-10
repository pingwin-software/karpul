"""A firm per subdomain (app/tenancy.py `site`), the finder on www, the
handover from www to a firm, the certificate check and the ways to join
(app/signup.py, app/handover.py, app/routers/site.py)."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.pool import StaticPool
from sqlmodel import SQLModel

from app import handover, tenancy
from app.database import make_engine
from app.main import app
from tests.conftest import make_person


def fresh_engine():
    target = make_engine("sqlite://", poolclass=StaticPool)
    SQLModel.metadata.create_all(target)
    return target


@pytest.fixture()
def firms(monkeypatch):
    """Under karpul.dev: "se" (the first firm) and "acme" (Acme d.o.o.), each
    on its own in-memory database."""
    monkeypatch.setenv("KARPUL_BASE_DOMAIN", "karpul.dev")
    engines = {"se": fresh_engine(), "acme": fresh_engine()}
    tenancy.use_engines(engines)
    tenancy.init_platform()
    tenancy.add_tenant("se", "SE")
    tenancy.add_tenant("acme", "Acme d.o.o.")
    handover.clear()
    yield engines
    handover.clear()


def at(host: str, token: str | None = None) -> TestClient:
    c = TestClient(app, base_url=f"https://{host}")
    if token:
        c.headers["Authorization"] = f"Bearer {token}"
    return c


def person(**over) -> dict:
    return {"username": "nina", "first_name": "Nina", "last_name": "Kovač", "password": "a long enough password"} | over


def test_hosts_map_to_firms(firms):
    assert tenancy.site("se.karpul.dev") == ("firm", "se")
    assert tenancy.site("ACME.karpul.dev:443") == ("firm", "acme")
    assert tenancy.site("www.karpul.dev") == ("finder", "se")
    assert tenancy.site("karpul.dev") == ("finder", "se")
    for nobody in ("admin.karpul.dev", "bus.karpul.dev", "nope.karpul.dev", "x.se.karpul.dev"):
        assert tenancy.site(nobody) == ("none", None), nobody
    # Outside the base domain (the container's own health check): the first firm.
    assert tenancy.site("localhost:8000") == ("firm", "se")


def test_without_a_base_domain_every_host_is_the_first_firm(firms, monkeypatch):
    monkeypatch.delenv("KARPUL_BASE_DOMAIN")
    assert tenancy.site("acme.karpul.dev") == ("firm", "se")
    assert tenancy.site("anything") == ("firm", "se")


def test_a_suspended_firm_has_no_address(firms):
    with tenancy.platform_engine().begin() as conn:
        conn.execute(update(tenancy.tenant_table).where(tenancy.tenant_table.c.id == "acme").values(suspended_at=tenancy.datetime.now()))
    tenancy.forget_slugs()
    assert tenancy.site("acme.karpul.dev") == ("none", None)
    assert at("acme.karpul.dev").get("/api/public/site").status_code == 404


def test_the_site_says_what_it_is(firms):
    firm = at("acme.karpul.dev").get("/api/public/site").json()
    assert firm == {"kind": "firm", "slug": "acme", "name": "Acme d.o.o.", "signup": "closed", "firm_url": "https://acme.karpul.dev"}
    finder = at("www.karpul.dev").get("/api/public/site").json()
    assert finder["kind"] == "finder" and finder["slug"] == "se" and finder["signup"] == "open"


def test_an_unknown_subdomain_is_no_karpul(firms):
    r = at("nope.karpul.dev").get("/api/public/site")
    assert r.status_code == 404 and r.json() == {"detail": "No such Karpul"}


def test_the_finder_answers_an_exact_name_only(firms):
    www = at("www.karpul.dev")
    assert www.post("/api/public/find", json={"name": "  acme   D.O.O. "}).json() == {"name": "Acme d.o.o.", "url": "https://acme.karpul.dev"}
    assert www.post("/api/public/find", json={"name": "acme"}).json()["url"] == "https://acme.karpul.dev"
    for guess in ("ac", "Acme", "acme d.o", "%"):
        if guess.lower() == "acme":
            continue
        r = www.post("/api/public/find", json={"name": guess})
        assert r.status_code == 404 and r.json()["detail"] == "No Karpul goes by that name"


def test_the_finder_is_throttled(firms):
    www = at("www.karpul.dev")
    codes = [www.post("/api/public/find", json={"name": f"guess {i}"}).status_code for i in range(31)]
    assert codes[:30] == [404] * 30 and codes[30] == 429


def test_certificates_only_for_real_names(firms):
    caddy = at("127.0.0.1:3004")
    for yes in ("acme.karpul.dev", "se.karpul.dev", "www.karpul.dev", "karpul.dev"):
        assert caddy.get("/api/public/tls-ask", params={"domain": yes}).status_code == 200, yes
    for no in ("nope.karpul.dev", "admin.karpul.dev", "example.com", "a.b.karpul.dev", ""):
        assert caddy.get("/api/public/tls-ask", params={"domain": no}).status_code == 404, no


def test_a_session_moves_from_www_to_its_firm_once(firms):
    _, token = make_person(firms["se"], "Ana Petrović")
    out = at("www.karpul.dev", token).post("/api/auth/handover")
    assert out.status_code == 200
    url = out.json()["url"]
    assert url.startswith("https://se.karpul.dev/handover#")
    code = url.split("#", 1)[1]

    # Another firm cannot use it, and a code tried in the wrong place is burnt.
    assert at("acme.karpul.dev").post("/api/auth/handover/redeem", json={"code": code}).status_code == 401
    assert at("se.karpul.dev").post("/api/auth/handover/redeem", json={"code": code}).status_code == 401

    code = at("www.karpul.dev", token).post("/api/auth/handover").json()["url"].split("#", 1)[1]
    signed = at("se.karpul.dev").post("/api/auth/handover/redeem", json={"code": code})
    assert signed.status_code == 200
    fresh = signed.json()["token"]
    assert fresh != token
    assert at("se.karpul.dev", fresh).get("/api/auth/me").json()["display_name"] == "Ana Petrović"
    # Once only.
    again = at("se.karpul.dev").post("/api/auth/handover/redeem", json={"code": code})
    assert again.status_code == 401 and again.json()["detail"] == "That sign-in link has expired. Sign in again"


def test_a_handover_needs_a_session(firms):
    assert at("www.karpul.dev").post("/api/auth/handover").status_code == 401


def test_a_stale_handover_code_is_refused(firms, monkeypatch):
    _, token = make_person(firms["se"], "Ana Petrović")
    code = at("www.karpul.dev", token).post("/api/auth/handover").json()["url"].split("#", 1)[1]
    monkeypatch.setattr(handover, "TTL_SECONDS", -1.0)
    handover._codes[code] = handover.Pass("se", handover._codes[code].user_id, 0.0)
    assert at("se.karpul.dev").post("/api/auth/handover/redeem", json={"code": code}).status_code == 401


def test_the_first_firm_keeps_open_sign_up(firms):
    assert at("se.karpul.dev").post("/api/auth/register", json=person()).status_code == 201


def test_a_new_firm_starts_closed(firms):
    r = at("acme.karpul.dev").post("/api/auth/register", json=person())
    assert r.status_code == 403 and r.json()["detail"] == "Sign-up is closed here. Ask an admin to add you"


def test_joining_by_link(firms):
    _, admin = make_person(firms["acme"], "Ada Admin", admin=True)
    boss = at("acme.karpul.dev", admin)
    out = boss.put("/api/admin/signup", json={"mode": "link"}).json()
    assert out["mode"] == "link" and out["join_path"].startswith("/join/")
    code = out["join_path"].removeprefix("/join/")

    door = at("acme.karpul.dev")
    nocode = door.post("/api/auth/register", json=person())
    assert nocode.status_code == 403 and nocode.json()["detail"] == "Joining needs the link from your admin"
    assert door.post("/api/auth/register", json=person(join_code="wrong")).status_code == 403
    assert door.post("/api/auth/register", json=person(join_code=code)).status_code == 201

    # A new link kills the old one.
    renewed = boss.post("/api/admin/signup/new-link").json()["join_path"].removeprefix("/join/")
    assert renewed != code
    assert door.post("/api/auth/register", json=person(username="mira", first_name="Mira", join_code=code)).status_code == 403
    assert door.post("/api/auth/register", json=person(username="mira", first_name="Mira", join_code=renewed)).status_code == 201
    # Another firm's code is no good here, and the mode is the admin's alone.
    assert at("acme.karpul.dev").put("/api/admin/signup", json={"mode": "open"}).status_code == 401


def test_sign_up_modes_are_checked(firms):
    _, admin = make_person(firms["acme"], "Ada Admin", admin=True)
    r = at("acme.karpul.dev", admin).put("/api/admin/signup", json={"mode": "everyone"})
    assert r.status_code == 422


def test_an_admin_adds_a_person_with_a_link_to_set_the_password(firms):
    _, admin = make_person(firms["acme"], "Ada Admin", admin=True)
    boss = at("acme.karpul.dev", admin)
    out = boss.post("/api/admin/users", json={"username": "nina", "first_name": "Nina", "last_name": "Kovač"})
    assert out.status_code == 201
    body = out.json()
    assert body["user"]["display_name"] == "Nina Kovač"
    path = body["reset"]["path"]
    assert path.startswith("/reset/")
    # The link sets the password, and that password signs in.
    door = at("acme.karpul.dev")
    assert door.post("/api/auth/reset", json={"token": path.removeprefix("/reset/"), "new_password": "nina's own password"}).status_code == 200
    assert door.post("/api/auth/login", json={"login": "nina", "password": "nina's own password"}).status_code == 200
    # Taken names are taken.
    assert boss.post("/api/admin/users", json={"username": "nina", "first_name": "Other", "last_name": "Person"}).status_code == 409
    assert boss.post("/api/admin/users", json={"username": "nina2", "first_name": "Nina", "last_name": "Kovač"}).status_code == 409
    # The log says so.
    log = boss.get("/api/admin/log").json()
    assert any(line["action"] == "add_person" for line in log)
