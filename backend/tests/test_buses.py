"""The bus (app/buses.py, routers/buses.py): the timetable and its seats, the
provider's link and its announcements, and what the admins keep."""

from datetime import date, datetime, time, timedelta

import pytest
from sqlmodel import select

from app import buses, ratelimit
from app.models import AdminAction, BusAnnouncement, BusProvider, BusSeat


def next_weekday(weekday: int, *, after: int = 1) -> date:
    """The first day from `after` days ahead that is ISO weekday `weekday`."""
    day = date.today() + timedelta(days=after)
    while day.isoweekday() != weekday:
        day += timedelta(days=1)
    return day


@pytest.fixture()
def provider(client, admin_auth):
    r = client.post("/api/buses/providers", json={"name": "Lasta", "phone": "+381 21 555 333"}, headers=admin_auth)
    assert r.status_code == 201, r.text
    return r.json()


@pytest.fixture()
def line(client, admin_auth, provider):
    """Novi Sad to Beograd at 06:45, Monday to Friday, four seats."""
    r = client.post(
        "/api/buses/lines",
        json={
            "provider_id": provider["id"],
            "name": "Morning bus",
            "origin": "Novi Sad",
            "destination": "Beograd",
            "stops": ["Inđija"],
            "departure_time": "06:45",
            "arrival_time": "08:15",
            "days": "12345",
            "seats": 4,
        },
        headers=admin_auth,
    )
    assert r.status_code == 201, r.text
    return r.json()


@pytest.fixture()
def key(client, admin_auth, provider):
    """The provider's link, as the admin would hand it over."""
    r = client.post(f"/api/buses/providers/{provider['id']}/link", headers=admin_auth)
    assert r.status_code == 201, r.text
    path = r.json()["path"]
    assert path.startswith("/bus#")
    return path.split("#", 1)[1]


def take(client, line, day, name):
    return client.post(f"/api/buses/{line['id']}/seats", json={"date": day.isoformat()}, headers={"X-User-Name": name})


@pytest.fixture()
def pushes(monkeypatch):
    """Record what `buses.tell` would push: (kind, user ids, day)."""
    sent = []

    def fake(session, user_ids, kind, make_message):
        sent.append((kind, sorted(user_ids), make_message("en"), make_message("sr")))
        return len(user_ids)

    monkeypatch.setattr("app.push.notify_with", fake)
    return sent


# --- the timetable and the seats ------------------------------------------------


def test_the_board_needs_a_session(client, line):
    assert client.anon.get("/api/buses").status_code == 401


def test_the_board_shows_lines_and_who_is_on_them(client, line):
    day = next_weekday(2)
    assert take(client, line, day, "Ana Anić").status_code == 201
    r = take(client, line, day, "Marko Marić")
    assert r.status_code == 201
    assert [p["name"] for p in r.json()["riders"]] == ["Ana Anić", "Marko Marić"]

    board = client.get("/api/buses").json()
    assert [(b["name"], b["provider"], b["stops"], b["departure_time"], b["days"]) for b in board["lines"]] == [
        ("Morning bus", "Lasta", ["Inđija"], "06:45:00", "12345")
    ]
    assert board["lines"][0]["provider_phone"] == "+381 21 555 333"
    assert [(d["line_id"], d["date"], [p["name"] for p in d["riders"]]) for d in board["days"]] == [
        (line["id"], day.isoformat(), ["Ana Anić", "Marko Marić"])
    ]
    assert board["announcements"] == []


def test_a_seat_is_taken_once_and_given_back(client, line):
    day = next_weekday(3)
    assert take(client, line, day, "Ana Anić").status_code == 201
    again = take(client, line, day, "Ana Anić")
    assert again.status_code == 409 and again.json()["detail"] == "You already have a seat on that bus"

    r = client.delete(f"/api/buses/{line['id']}/seats?date={day}", headers={"X-User-Name": "Ana Anić"})
    assert r.status_code == 200 and r.json()["riders"] == []
    r = client.delete(f"/api/buses/{line['id']}/seats?date={day}", headers={"X-User-Name": "Ana Anić"})
    assert r.status_code == 404 and r.json()["detail"] == "You have no seat on that bus"


def test_a_full_bus_takes_nobody_else(client, line):
    day = next_weekday(4)
    for name in ("A One", "B Two", "C Three", "D Four"):
        assert take(client, line, day, name).status_code == 201
    r = take(client, line, day, "E Five")
    assert r.status_code == 409 and r.json()["detail"] == "The bus is full"


def test_a_seat_only_on_a_day_the_bus_runs(client, line):
    saturday = next_weekday(6)
    r = take(client, line, saturday, "Ana Anić")
    assert r.status_code == 422 and r.json()["detail"] == "That bus does not run that day"
    r = take(client, line, date.today() - timedelta(days=1), "Ana Anić")
    assert r.status_code == 422 and r.json()["detail"] == "That day is already over"
    far = next_weekday(1, after=buses.MAX_AHEAD_DAYS + 1)
    r = take(client, line, far, "Ana Anić")
    assert r.status_code == 422 and r.json()["detail"] == "Take a seat at most three months ahead"
    assert client.post("/api/buses/9999/seats", json={"date": str(next_weekday(1))}).status_code == 404


def test_a_bus_that_left_takes_nobody(client, line):
    today = date.today()
    assert buses.has_left(type("L", (), {"departure_time": time(6, 45)})(), today, datetime.combine(today, time(6, 45)))
    assert not buses.has_left(type("L", (), {"departure_time": time(6, 45)})(), today, datetime.combine(today, time(6, 44)))


def test_the_board_takes_a_range(client, line):
    day = next_weekday(1, after=20)
    take(client, line, day, "Ana Anić")
    near = client.get(f"/api/buses?from={date.today()}&to={date.today() + timedelta(days=5)}").json()
    assert near["days"] == []
    assert client.get(f"/api/buses?from={date.today()}&to={date.today() + timedelta(days=200)}").status_code == 422
    assert client.get(f"/api/buses?from={date.today()}&to={date.today() - timedelta(days=1)}").status_code == 422


# --- the admins -----------------------------------------------------------------


def test_only_admins_keep_the_buses(client, provider, line):
    for method, url, body in (
        ("get", "/api/buses/admin", None),
        ("post", "/api/buses/providers", {"name": "Other"}),
        ("patch", f"/api/buses/providers/{provider['id']}", {"name": "Other"}),
        ("delete", f"/api/buses/providers/{provider['id']}", None),
        ("post", f"/api/buses/providers/{provider['id']}/link", None),
        ("delete", f"/api/buses/providers/{provider['id']}/link", None),
        ("post", "/api/buses/lines", {"provider_id": provider["id"], "origin": "A", "destination": "B", "departure_time": "08:00", "seats": 9}),
        ("patch", f"/api/buses/lines/{line['id']}", {"seats": 9}),
        ("delete", f"/api/buses/lines/{line['id']}", None),
        ("post", "/api/buses/announcements", {"provider_id": provider["id"], "body": "Hi"}),
        ("delete", "/api/buses/announcements/1", None),
    ):
        r = client.request(method, url, json=body, headers={"X-User-Name": "Ana Anić"})
        assert r.status_code == 403, (method, url, r.text)


def test_providers_have_one_name_each(client, admin_auth, provider):
    r = client.post("/api/buses/providers", json={"name": "lasta"}, headers=admin_auth)
    assert r.status_code == 409 and r.json()["detail"] == "Another bus provider already goes by lasta"
    r = client.patch(f"/api/buses/providers/{provider['id']}", json={"name": "Lasta Beograd", "phone": None}, headers=admin_auth)
    assert r.status_code == 200 and r.json() == {
        "id": provider["id"], "name": "Lasta Beograd", "phone": None, "has_link": False, "link_issued_at": None
    }


def test_a_provider_with_lines_stays(client, admin_auth, provider, line):
    r = client.delete(f"/api/buses/providers/{provider['id']}", headers=admin_auth)
    assert r.status_code == 409 and r.json()["detail"] == "Lasta still has bus lines; remove them first"
    assert client.delete(f"/api/buses/lines/{line['id']}", headers=admin_auth).status_code == 204
    assert client.delete(f"/api/buses/providers/{provider['id']}", headers=admin_auth).status_code == 204
    assert client.get("/api/buses/admin", headers=admin_auth).json() == {"providers": [], "lines": []}


def test_a_line_is_held_to_its_rules(client, admin_auth, provider, line):
    bad = {"provider_id": provider["id"], "origin": "A", "destination": "B", "departure_time": "08:00", "seats": 10}
    assert client.post("/api/buses/lines", json={**bad, "days": ""}, headers=admin_auth).status_code == 422
    assert client.post("/api/buses/lines", json={**bad, "days": "18"}, headers=admin_auth).status_code == 422
    assert client.post("/api/buses/lines", json={**bad, "seats": 0}, headers=admin_auth).status_code == 422
    assert client.post("/api/buses/lines", json={**bad, "arrival_time": "07:00"}, headers=admin_auth).status_code == 422
    assert client.post("/api/buses/lines", json={**bad, "provider_id": 999}, headers=admin_auth).status_code == 404
    # A partial edit is held to the same rules as a new line.
    r = client.patch(f"/api/buses/lines/{line['id']}", json={"arrival_time": "06:00"}, headers=admin_auth)
    assert r.status_code == 422
    r = client.patch(f"/api/buses/lines/{line['id']}", json={"arrival_time": None, "days": "5 1"}, headers=admin_auth)
    assert r.status_code == 200 and r.json()["arrival_time"] is None and r.json()["days"] == "15"


def test_a_bus_cannot_shrink_under_its_riders(client, admin_auth, line):
    day = next_weekday(2)
    for name in ("A One", "B Two", "C Three"):
        take(client, line, day, name)
    r = client.patch(f"/api/buses/lines/{line['id']}", json={"seats": 2}, headers=admin_auth)
    assert r.status_code == 409
    assert r.json()["detail"] == f"3 people already have a seat on {day}; the bus cannot have fewer seats"
    assert client.patch(f"/api/buses/lines/{line['id']}", json={"seats": 3}, headers=admin_auth).status_code == 200


def test_a_day_dropped_from_the_timetable_takes_its_seats(client, admin_auth, line, pushes, session_factory):
    tuesday, friday = next_weekday(2), next_weekday(5)
    take(client, line, tuesday, "Ana Anić")
    take(client, line, friday, "Marko Marić")
    r = client.patch(f"/api/buses/lines/{line['id']}", json={"days": "1234"}, headers=admin_auth)
    assert r.status_code == 200
    with session_factory() as s:
        assert [seat.ride_date for seat in s.exec(select(BusSeat)).all()] == [tuesday]
    assert len(pushes) == 1 and pushes[0][0] == "bus_off" and len(pushes[0][1]) == 1
    assert pushes[0][2]["title"] == "Your bus no longer runs"
    assert pushes[0][3]["title"] == "Tvoj autobus više ne vozi"


def test_a_retired_line_is_off_the_timetable(client, admin_auth, line, pushes):
    take(client, line, next_weekday(2), "Ana Anić")
    r = client.patch(f"/api/buses/lines/{line['id']}", json={"active": False}, headers=admin_auth)
    assert r.status_code == 200 and r.json()["active"] is False
    board = client.get("/api/buses").json()
    assert board["lines"] == [] and board["days"] == []
    assert [p[0] for p in pushes] == ["bus_off"]
    assert [b["active"] for b in client.get("/api/buses/admin", headers=admin_auth).json()["lines"]] == [False]
    assert take(client, line, next_weekday(3), "Ana Anić").status_code == 404


def test_admin_actions_are_logged(client, admin_auth, provider, line, session_factory):
    client.patch(f"/api/buses/lines/{line['id']}", json={"seats": 30, "stops": ["Inđija", "Stara Pazova"]}, headers=admin_auth)
    client.post(f"/api/buses/providers/{provider['id']}/link", headers=admin_auth)
    with session_factory() as s:
        log = [(a.action, a.subject) for a in s.exec(select(AdminAction).order_by(AdminAction.id)).all()]
        edit = s.exec(select(AdminAction).where(AdminAction.action == "bus_line_edited")).one()
    assert log == [
        ("bus_provider_added", "Lasta"),
        ("bus_line_added", "Morning bus"),
        ("bus_line_edited", "Morning bus"),
        ("bus_link_issued", "Lasta"),
    ]
    assert '["seats", "4", "30"]' in edit.changes and "Stara Pazova" in edit.changes


def test_a_deleted_account_leaves_the_bus(client, admin_auth, line, session_factory):
    day = next_weekday(2)
    take(client, line, day, "Ana Anić")
    people = client.get("/api/admin/users", headers=admin_auth).json()
    ana = next(p for p in people if p["display_name"] == "Ana Anić")
    assert client.delete(f"/api/admin/users/{ana['id']}", headers=admin_auth).status_code == 204
    assert client.get("/api/buses").json()["days"] == []


# --- the provider's link --------------------------------------------------------


def test_the_link_opens_the_providers_own_desk(client, admin_auth, provider, line, key, session_factory):
    day = next_weekday(2)
    take(client, line, day, "Ana Anić")
    take(client, line, day, "Marko Marić")
    desk = client.anon.get("/api/buses/provider", headers={"X-Provider-Key": key})
    assert desk.status_code == 200, desk.text
    body = desk.json()
    assert body["provider"] == "Lasta"
    assert [b["name"] for b in body["lines"]] == ["Morning bus"]
    # A head count, never who.
    assert body["counts"] == [{"line_id": line["id"], "date": day.isoformat(), "taken": 2}]
    assert "Ana" not in desk.text
    # Only the hash of the key is kept.
    with session_factory() as s:
        row = s.get(BusProvider, provider["id"])
        assert row.key_hash and key not in row.key_hash
    assert client.get("/api/buses/admin", headers=admin_auth).json()["providers"][0]["has_link"] is True


def test_a_wrong_or_missing_key_is_refused_and_counted(client, key):
    assert client.anon.get("/api/buses/provider").status_code == 401
    r = client.anon.get("/api/buses/provider", headers={"X-Provider-Key": "nope"})
    assert r.status_code == 401
    assert r.json()["detail"] == "This link does not work any more; ask the office for a new one"
    for _ in range(ratelimit.provider_key_attempts.limit):
        client.anon.get("/api/buses/provider", headers={"X-Provider-Key": "guess"})
    # Even the right key waits once the address has guessed too often.
    assert client.anon.get("/api/buses/provider", headers={"X-Provider-Key": key}).status_code == 429


def test_a_new_link_stops_the_old_one(client, admin_auth, provider, key):
    new = client.post(f"/api/buses/providers/{provider['id']}/link", headers=admin_auth).json()["path"].split("#")[1]
    assert client.anon.get("/api/buses/provider", headers={"X-Provider-Key": key}).status_code == 401
    assert client.anon.get("/api/buses/provider", headers={"X-Provider-Key": new}).status_code == 200
    assert client.delete(f"/api/buses/providers/{provider['id']}/link", headers=admin_auth).status_code == 204
    assert client.anon.get("/api/buses/provider", headers={"X-Provider-Key": new}).status_code == 401


# --- announcements --------------------------------------------------------------


def announce(client, key, **body):
    return client.anon.post("/api/buses/provider/announcements", json=body, headers={"X-Provider-Key": key})


def test_the_provider_says_the_bus_is_late(client, line, key, pushes):
    day = next_weekday(2)
    take(client, line, day, "Ana Anić")
    take(client, line, next_weekday(3), "Marko Marić")
    r = announce(client, key, kind="delay", line_id=line["id"], day=day.isoformat(), delay_minutes=20, body="Roadworks  at Inđija")
    assert r.status_code == 201, r.text
    said = r.json()
    assert (said["kind"], said["delay_minutes"], said["body"], said["author"], said["by_provider"], said["until"]) == (
        "delay", 20, "Roadworks at Inđija", "Lasta", True, day.isoformat()
    )
    assert client.get("/api/buses").json()["announcements"] == [said]
    # Only whoever is on that bus that day hears it.
    kind, who, en, sr = pushes[0]
    assert kind == "bus_delayed" and len(who) == 1
    assert en["title"] == "The bus is running 20 min late"
    assert en["body"].endswith("06:45, Novi Sad to Beograd\nRoadworks at Inđija")
    assert en["url"] == f"/buses?day={day}"
    assert sr["title"] == "Autobus kasni 20 min" and "Novi Sad do Beograd" in sr["body"]


def test_a_cancelled_bus_closes_its_seats(client, line, key, pushes):
    day, other = next_weekday(2), next_weekday(3)
    take(client, line, day, "Ana Anić")
    r = announce(client, key, kind="cancelled", line_id=line["id"], day=day.isoformat())
    assert r.status_code == 201, r.text
    assert pushes[0][0] == "bus_cancelled" and pushes[0][2]["title"] == "The bus is cancelled"
    refused = take(client, line, day, "Marko Marić")
    assert refused.status_code == 409 and refused.json()["detail"] == "That bus is cancelled that day"
    assert take(client, line, other, "Marko Marić").status_code == 201
    # Taken back, the day opens again.
    assert client.anon.delete(f"/api/buses/provider/announcements/{r.json()['id']}", headers={"X-Provider-Key": key}).status_code == 204
    assert take(client, line, day, "Marko Marić").status_code == 201


def test_a_whole_day_off_covers_every_line(client, admin_auth, provider, line, key, pushes):
    back = client.post(
        "/api/buses/lines",
        json={"provider_id": provider["id"], "origin": "Beograd", "destination": "Novi Sad", "departure_time": "16:30", "seats": 4},
        headers=admin_auth,
    ).json()
    day = next_weekday(5)
    take(client, line, day, "Ana Anić")
    take(client, back, day, "Marko Marić")
    r = announce(client, key, kind="cancelled", day=day.isoformat(), body="Public holiday")
    assert r.status_code == 201 and r.json()["line_id"] is None
    assert len(pushes[0][1]) == 2
    assert pushes[0][2]["body"].endswith("every bus by Lasta\nPublic holiday")
    assert take(client, back, day, "Jova Jović").status_code == 409


def test_general_news_reaches_the_regulars_and_lasts_a_week(client, line, key, pushes):
    take(client, line, next_weekday(2), "Ana Anić")
    r = announce(client, key, body="From Monday we leave from platform 4.\n\n  Please be early. ")
    assert r.status_code == 201
    said = r.json()
    assert said["kind"] == "info" and said["day"] is None and said["line_id"] is None
    assert said["body"] == "From Monday we leave from platform 4.\nPlease be early."
    assert said["until"] == (date.today() + timedelta(days=buses.NEWS_DAYS)).isoformat()
    kind, who, en, sr = pushes[0]
    assert kind == "bus_news" and len(who) == 1 and en["title"] == "Lasta: about the bus" and en["url"] == "/buses"
    assert sr["title"] == "Lasta: o autobusu"


def test_an_announcement_says_enough(client, line, key):
    saturday = next_weekday(6)
    assert announce(client, key).status_code == 422  # no words
    assert announce(client, key, kind="delay", delay_minutes=10).status_code == 422  # which day?
    assert announce(client, key, kind="delay", day=str(next_weekday(1))).status_code == 422  # how late?
    assert announce(client, key, kind="cancelled").status_code == 422
    assert announce(client, key, kind="lost", body="x").status_code == 422
    r = announce(client, key, kind="cancelled", line_id=line["id"], day=saturday.isoformat())
    assert r.status_code == 422 and r.json()["detail"] == "That bus does not run that day"
    r = announce(client, key, kind="cancelled", day=(date.today() - timedelta(days=1)).isoformat())
    assert r.status_code == 422 and r.json()["detail"] == "That day is already over"
    assert announce(client, key, body="Hi", line_id=9999).status_code == 404


def test_a_provider_only_touches_its_own(client, admin_auth, line, key):
    other = client.post("/api/buses/providers", json={"name": "Niš Ekspres"}, headers=admin_auth).json()
    their_line = client.post(
        "/api/buses/lines",
        json={"provider_id": other["id"], "origin": "Niš", "destination": "Beograd", "departure_time": "05:00", "seats": 50},
        headers=admin_auth,
    ).json()
    theirs = client.post(
        "/api/buses/announcements", json={"provider_id": other["id"], "body": "Hello from the office"}, headers=admin_auth
    )
    assert theirs.status_code == 201 and theirs.json()["by_provider"] is False and theirs.json()["author"] == "Ada Admin"
    assert announce(client, key, body="Hi", line_id=their_line["id"]).status_code == 404
    r = client.anon.delete(f"/api/buses/provider/announcements/{theirs.json()['id']}", headers={"X-Provider-Key": key})
    assert r.status_code == 404
    assert [b["name"] for b in client.anon.get("/api/buses/provider", headers={"X-Provider-Key": key}).json()["lines"]] == ["Morning bus"]
    # An admin takes any announcement down.
    assert client.delete(f"/api/buses/announcements/{theirs.json()['id']}", headers=admin_auth).status_code == 204
    assert client.delete(f"/api/buses/announcements/{theirs.json()['id']}", headers=admin_auth).status_code == 404


def test_old_announcements_drop_off(client, line, key, session_factory):
    announce(client, key, body="Old news")
    with session_factory() as s:
        row = s.exec(select(BusAnnouncement)).one()
        row.until = date.today() - timedelta(days=1)
        s.add(row)
        s.commit()
    assert client.get("/api/buses").json()["announcements"] == []


def test_announcements_are_throttled_per_provider(client, key):
    for _ in range(ratelimit.WRITES["bus_news"].limit):
        assert announce(client, key, body="Hi").status_code == 201
    assert announce(client, key, body="Hi").status_code == 429


def test_changes_reach_the_open_tabs(client, line):
    with client.websocket_connect("/api/ws") as ws:
        assert ws.receive_json()["type"] == "hello"
        take(client, line, next_weekday(2), "Ana Anić")
        assert ws.receive_json() == {"type": "buses.changed"}


def test_bus_pushes_can_be_muted_except_a_bus_that_will_not_come():
    from app.push import ALWAYS_SENT, CATEGORY_OF

    assert {k for k, c in CATEGORY_OF.items() if c == "bus"} == {"bus_news", "bus_delayed", "bus_cancelled", "bus_off"}
    assert {"bus_cancelled", "bus_off"} <= ALWAYS_SENT


# --- a bus that runs once -----------------------------------------------------


@pytest.fixture()
def charter(client, admin_auth, provider):
    """The bus to the team day: once, eight days from now, three seats."""
    day = date.today() + timedelta(days=8)
    r = client.post(
        "/api/buses/lines",
        json={"provider_id": provider["id"], "name": "Team day", "origin": "Novi Sad", "destination": "Zlatibor", "departure_time": "07:00", "day": day.isoformat(), "seats": 3},
        headers=admin_auth,
    )
    assert r.status_code == 201, r.text
    return r.json()


def test_a_bus_that_runs_once_runs_only_that_day(client, charter):
    day = date.fromisoformat(charter["day"])
    # Its weekdays are that day's, whatever was sent.
    assert charter["days"] == str(day.isoweekday())
    week_later = take(client, charter, day + timedelta(days=7), "Ana Anić")
    assert week_later.status_code == 422 and week_later.json()["detail"] == "That bus does not run that day"
    assert take(client, charter, day, "Ana Anić").status_code == 201
    board = client.get("/api/buses").json()
    assert [(b["name"], b["day"]) for b in board["lines"]] == [("Team day", day.isoformat())]


def test_a_bus_cannot_be_set_for_a_day_gone_by(client, admin_auth, provider, charter):
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    body = {"provider_id": provider["id"], "origin": "Novi Sad", "destination": "Zlatibor", "departure_time": "07:00", "day": yesterday, "seats": 3}
    r = client.post("/api/buses/lines", json=body, headers=admin_auth)
    assert r.status_code == 422 and r.json()["detail"] == "That day is already over"
    r = client.patch(f"/api/buses/lines/{charter['id']}", json={"day": yesterday}, headers=admin_auth)
    assert r.status_code == 422 and r.json()["detail"] == "That day is already over"


def test_a_bus_moved_to_another_day_takes_its_seats(client, admin_auth, charter, pushes):
    day = date.fromisoformat(charter["day"])
    take(client, charter, day, "Ana Anić")
    r = client.patch(f"/api/buses/lines/{charter['id']}", json={"day": (day + timedelta(days=1)).isoformat()}, headers=admin_auth)
    assert r.status_code == 200 and r.json()["day"] == (day + timedelta(days=1)).isoformat()
    assert client.get("/api/buses").json()["days"] == []
    assert [p[0] for p in pushes] == ["bus_off"]


def test_a_bus_goes_from_once_to_every_week_and_back(client, admin_auth, charter):
    r = client.patch(f"/api/buses/lines/{charter['id']}", json={"day": None, "days": "15"}, headers=admin_auth)
    assert r.status_code == 200 and (r.json()["day"], r.json()["days"]) == (None, "15")
    assert take(client, charter, next_weekday(1), "Ana Anić").status_code == 201
    # A weekly line with no weekday is still refused.
    r = client.patch(f"/api/buses/lines/{charter['id']}", json={"days": ""}, headers=admin_auth)
    assert r.status_code == 422


def test_a_bus_that_ran_once_is_history_the_day_after(client, admin_auth, charter, session_factory):
    from app.models import BusLine

    with session_factory() as s:
        row = s.get(BusLine, charter["id"])
        row.day = date.today() - timedelta(days=1)
        s.add(row)
        s.commit()
    assert client.get("/api/buses").json()["lines"] == []
    assert client.get("/api/buses/admin", headers=admin_auth).json()["lines"] == []


def test_the_provider_counts_heads_for_a_bus_far_off(client, admin_auth, provider, key):
    day = date.today() + timedelta(days=40)
    far = client.post(
        "/api/buses/lines",
        json={"provider_id": provider["id"], "origin": "Novi Sad", "destination": "Zlatibor", "departure_time": "07:00", "day": day.isoformat(), "seats": 50},
        headers=admin_auth,
    ).json()
    take(client, far, day, "Ana Anić")
    desk = client.anon.get("/api/buses/provider", headers={"X-Provider-Key": key}).json()
    assert desk["counts"] == [{"line_id": far["id"], "date": day.isoformat(), "taken": 1}]
