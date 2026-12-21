"""The admins' Activity (app/activity.py): every change through the API and
every notification Karpul meant to send, kept a week."""

from datetime import date, datetime, timedelta, timezone

import pytest
from sqlmodel import Session, select

from app import activity
from app import push as push_module
from app.models import ActivityEvent, User
from app.services import norm_name
from app.vapid import generate_private_key_b64

TOMORROW = (date.today() + timedelta(days=1)).isoformat()


def ride(**overrides):
    base = {
        "ride_date": TOMORROW,
        "car_type": "own",
        "car_name": "Blue Golf",
        "driver_name": "Ana",
        "origin": "Novi Sad",
        "destination": "HQ",
        "departure_time": "07:30",
        "return_time": "16:30",
        "seats": 2,
    }
    base.update(overrides)
    return base


def lines(engine) -> list[ActivityEvent]:
    with Session(engine) as session:
        return list(session.exec(select(ActivityEvent).order_by(ActivityEvent.id)))


@pytest.fixture()
def configured(monkeypatch):
    monkeypatch.setenv("KARPUL_VAPID_PRIVATE_KEY", generate_private_key_b64())
    monkeypatch.setenv("KARPUL_VAPID_SUBJECT", "mailto:karpul@example.com")

    class Now:
        def submit(self, fn, *args):
            fn(*args)

    monkeypatch.setattr(push_module, "deliver", lambda target, message, identity: 201)
    monkeypatch.setattr(push_module, "_executor", Now())


def test_a_change_is_a_line_with_who_what_and_which_ride(client, engine):
    r = client.post("/api/rides", json=ride())
    assert r.status_code == 201
    ride_id = r.json()["id"]
    client.post(f"/api/rides/{ride_id}/bookings", json={"passenger_name": "Bojan"})
    got = [(x.actor_name, x.route, x.status, x.ride_id) for x in lines(engine) if x.kind == "request"]
    assert got == [
        ("Ana", "POST /api/rides", 201, None),
        ("Bojan", "POST /api/rides/{ride_id}/bookings", 201, ride_id),
    ]


def test_reads_and_the_automatic_writes_are_not_lines(client, engine):
    client.get("/api/rides")
    client.post("/api/usage", json={"counts": {"view.week": 1}})
    assert lines(engine) == []


def test_a_refused_change_is_a_line_with_its_status(client, engine):
    r = client.post("/api/rides", json=ride(return_time="06:00"))
    assert r.status_code == 422
    (line,) = lines(engine)
    assert (line.actor_name, line.route, line.status) == ("Ana", "POST /api/rides", 422)


def test_signing_in_names_who_did_and_a_wrong_password_is_a_line_too(client, engine):
    client.anon.post(
        "/api/auth/register",
        json={"username": "mira", "first_name": "Mira", "last_name": "Kos", "password": "dugacka-lozinka-1"},
    )
    client.anon.post("/api/auth/login", json={"login": "mira", "password": "pogresna-lozinka"})
    client.anon.post("/api/auth/login", json={"login": "mira", "password": "dugacka-lozinka-1"})
    got = [(x.actor_name, x.route, x.status) for x in lines(engine)]
    assert got == [
        ("Mira Kos", "POST /api/auth/register", 201),
        ("", "POST /api/auth/login", 401),
        ("Mira Kos", "POST /api/auth/login", 200),
    ]


def test_each_notification_says_whom_it_was_for_and_what_became_of_it(client, engine, configured):
    ride_id = client.post("/api/rides", json=ride(seats=3)).json()["id"]
    # Ana has a browser for notifications; Bojan none; Ceca muted seats.
    client.post("/api/push/subscriptions", json={
        "endpoint": "https://push.example/ana",
        "keys": {"p256dh": "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", "auth": "BTBZMqHH6r4Tts7J_aSIgg"},
        "locale": "en",
    }, headers=client.auth("Ana"))
    client.post(f"/api/rides/{ride_id}/bookings", json={"passenger_name": "Bojan"})
    client.post(f"/api/rides/{ride_id}/bookings", json={"passenger_name": "Ceca"})
    with Session(engine) as session:
        ceca = session.exec(select(User).where(User.name_key == norm_name("Ceca"))).one()
        ceca.push_muted = "seats"
        session.add(ceca)
        session.commit()
    client.delete(f"/api/rides/{ride_id}", headers=client.auth("Ana"))
    pushes = [(x.actor_name, x.detail, x.target_name, x.outcome) for x in lines(engine) if x.kind == "push"]
    assert ("Bojan", "got_in", "Ana", "sent:1") in pushes
    # The ride's removal reaches everyone, muted or not; Bojan has nowhere to get it.
    assert ("Ana", "ride_removed", "Bojan", "no_browser") in pushes
    assert ("Ana", "ride_removed", "Ceca", "no_browser") in pushes


def test_a_muted_kind_is_said_so(session_factory, engine, configured):
    with Session(engine) as session:
        ana = User(username="ana", first_name="Ana", last_name="A", name_key="ana a", password_hash="!", push_muted="seats")
        session.add(ana)
        session.commit()
        session.refresh(ana)
        gathered, token = activity.begin()
        push_module.notify_with(session, [ana.id], "got_in", lambda locale: {"title": "x"})
        activity.end(token)
    assert [(x.target_name, x.outcome) for x in gathered.lines] == [("Ana A", "muted")]


def test_with_push_not_set_up_every_line_says_off(engine):
    # As the reminder tick does it: the lines are written once its session is closed.
    with activity.collect(), Session(engine) as session:
        ana = User(username="ana", first_name="Ana", last_name="A", name_key="ana a", password_hash="!")
        session.add(ana)
        session.commit()
        session.refresh(ana)
        push_module.notify_with(session, [ana.id], "got_in", lambda locale: {"title": "x"})
    assert [(x.target_name, x.outcome) for x in lines(engine)] == [("Ana A", "off")]


def test_only_admins_read_it_newest_first_and_filtered(client, engine, admin_auth):
    ride_id = client.post("/api/rides", json=ride()).json()["id"]
    client.post(f"/api/rides/{ride_id}/bookings", json={"passenger_name": "Bojan"})
    client.post("/api/rides", json=ride(return_time="06:00"))
    assert client.anon.get("/api/admin/activity", headers=client.auth("Ana")).status_code == 403
    every = client.anon.get("/api/admin/activity?kind=request", headers=admin_auth).json()
    assert [x["route"] for x in every] == ["POST /api/rides", "POST /api/rides/{ride_id}/bookings", "POST /api/rides"][::-1]
    assert every[0]["at"].endswith("Z") or every[0]["at"].endswith("+00:00")
    errors = client.anon.get("/api/admin/activity?kind=error", headers=admin_auth).json()
    assert [x["status"] for x in errors] == [422]
    with Session(engine) as session:
        bojan = session.exec(select(User).where(User.name_key == norm_name("Bojan"))).one()
    his = client.anon.get(f"/api/admin/activity?person={bojan.id}&kind=request", headers=admin_auth).json()
    assert [x["actor_name"] for x in his] == ["Bojan"]
    older = client.anon.get(f"/api/admin/activity?kind=request&before={every[0]['id']}", headers=admin_auth).json()
    assert len(older) == 2


def test_a_week_is_kept_and_older_lines_go(engine):
    now = datetime.now(timezone.utc)
    with Session(engine) as session:
        session.add(ActivityEvent(route="old", at=now - timedelta(days=8)))
        session.add(ActivityEvent(route="new", at=now - timedelta(days=6)))
        session.commit()
        assert activity.purge(session, now) == 1
        session.commit()
    assert [x.route for x in lines(engine)] == ["new"]
