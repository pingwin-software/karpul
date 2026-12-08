"""A colleague's trip by train or bus (app/trips.py, routers/trips.py): posting
one, coming along and dropping out, who may change it and who is told."""

from datetime import date, timedelta

import pytest
from sqlmodel import select

from app import ratelimit
from app.models import Trip, TripMate

ANA = {"X-User-Name": "Ana Anić"}
MARKO = {"X-User-Name": "Marko Marić"}
JOVANA = {"X-User-Name": "Jovana Jović"}


def tomorrow() -> date:
    return date.today() + timedelta(days=1)


def post(client, who=ANA, **over):
    body = {"mode": "train", "ride_date": tomorrow().isoformat(), "departure_time": "07:32", "origin": " Novi  Sad ", "destination": "Beograd Centar", "note": "Soko,  vagon 3"}
    return client.post("/api/buses/trips", json={**body, **over}, headers=who)


@pytest.fixture()
def trip(client):
    r = post(client)
    assert r.status_code == 201, r.text
    return r.json()


@pytest.fixture()
def pushes(monkeypatch):
    """Record what `trips.tell` would push: (kind, user ids, English, Serbian)."""
    sent = []

    def fake(session, user_ids, kind, make_message):
        sent.append((kind, sorted(user_ids), make_message("en"), make_message("sr")))
        return len(user_ids)

    monkeypatch.setattr("app.push.notify_with", fake)
    return sent


def user_id(client, name):
    return next(p["id"] for p in client.get("/api/people").json() if p["display_name"] == name)


def test_a_trip_is_on_everyones_board(client, trip):
    assert (trip["mode"], trip["origin"], trip["note"], trip["author"]) == ("train", "Novi Sad", "Soko, vagon 3", "Ana Anić")
    assert [p["name"] for p in trip["riders"]] == ["Ana Anić"]
    board = client.get("/api/buses", headers=MARKO).json()
    assert [(t["id"], t["departure_time"], t["destination"]) for t in board["trips"]] == [(trip["id"], "07:32:00", "Beograd Centar")]
    body = {"ride_date": tomorrow().isoformat(), "departure_time": "07:32", "origin": "Novi Sad", "destination": "Beograd"}
    assert client.anon.post("/api/buses/trips", json=body).status_code == 401


def test_the_board_lists_trips_in_its_range_in_order(client, trip):
    later = post(client, MARKO, departure_time="16:05", mode="bus").json()
    far = post(client, MARKO, ride_date=(date.today() + timedelta(days=30)).isoformat()).json()
    ids = [t["id"] for t in client.get("/api/buses").json()["trips"]]
    assert ids == [trip["id"], later["id"], far["id"]]
    week = client.get(f"/api/buses?from={date.today()}&to={date.today() + timedelta(days=7)}").json()
    assert [t["id"] for t in week["trips"]] == [trip["id"], later["id"]]


def test_a_trip_is_held_to_its_rules(client):
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    r = post(client, ride_date=yesterday)
    assert r.status_code == 422 and r.json()["detail"] == "That day is already over"
    r = post(client, ride_date=date.today().isoformat(), departure_time="00:00")
    assert r.status_code == 422 and r.json()["detail"] == "That time has already passed"
    r = post(client, ride_date=(date.today() + timedelta(days=200)).isoformat())
    assert r.status_code == 422 and r.json()["detail"] == "Post a trip at most three months ahead"
    assert post(client, mode="plane").status_code == 422
    assert post(client, origin="  ").status_code == 422


def test_coming_along_and_dropping_out(client, trip, pushes):
    r = client.post(f"/api/buses/trips/{trip['id']}/mates", headers=MARKO)
    assert r.status_code == 201, r.text
    assert [p["name"] for p in r.json()["riders"]] == ["Ana Anić", "Marko Marić"]
    again = client.post(f"/api/buses/trips/{trip['id']}/mates", headers=MARKO)
    assert again.status_code == 409 and again.json()["detail"] == "You are already coming along"
    own = client.post(f"/api/buses/trips/{trip['id']}/mates", headers=ANA)
    assert own.status_code == 409 and own.json()["detail"] == "It is your own trip"

    r = client.delete(f"/api/buses/trips/{trip['id']}/mates", headers=MARKO)
    assert r.status_code == 200 and [p["name"] for p in r.json()["riders"]] == ["Ana Anić"]
    gone = client.delete(f"/api/buses/trips/{trip['id']}/mates", headers=MARKO)
    assert gone.status_code == 404 and gone.json()["detail"] == "You are not on that trip"

    ana = user_id(client, "Ana Anić")
    assert [(p[0], p[1]) for p in pushes] == [("trip_joined", [ana]), ("trip_left", [ana])]
    assert pushes[0][2]["title"] == "Marko Marić is coming with you by train"
    assert pushes[0][3]["title"] == "Marko Marić ide s tobom vozom"
    assert pushes[0][2]["url"] == f"/trips/{trip['id']}"
    assert "07:32, Novi Sad to Beograd Centar" in pushes[0][2]["body"]
    assert pushes[1][3]["title"] == "Marko Marić ipak ne ide s tobom vozom"


def test_only_the_author_changes_a_trip(client, trip, pushes):
    client.post(f"/api/buses/trips/{trip['id']}/mates", headers=MARKO)
    pushes.clear()
    r = client.patch(f"/api/buses/trips/{trip['id']}", json={"note": "x"}, headers=MARKO)
    assert r.status_code == 403 and r.json()["detail"] == "Only whoever posted the trip can change it"
    assert client.delete(f"/api/buses/trips/{trip['id']}", headers=MARKO).status_code == 403

    # A reworded note is nobody's news; a new time is.
    r = client.patch(f"/api/buses/trips/{trip['id']}", json={"note": "Vagon 5"}, headers=ANA)
    assert r.status_code == 200 and r.json()["note"] == "Vagon 5" and pushes == []
    r = client.patch(f"/api/buses/trips/{trip['id']}", json={"departure_time": "08:02", "mode": "bus"}, headers=ANA)
    assert r.status_code == 200 and (r.json()["departure_time"], r.json()["mode"]) == ("08:02:00", "bus")
    marko = user_id(client, "Marko Marić")
    assert [(p[0], p[1]) for p in pushes] == [("trip_changed", [marko])]
    assert pushes[0][2]["title"] == "Ana Anić changed the trip by bus"
    assert pushes[0][3]["title"] == "Ana Anić je izmenio/la put autobusom"
    # An edit is held to the same rules as a new trip.
    r = client.patch(f"/api/buses/trips/{trip['id']}", json={"ride_date": (date.today() - timedelta(days=2)).isoformat()}, headers=ANA)
    assert r.status_code == 422
    assert client.patch(f"/api/buses/trips/{trip['id']}", json={"origin": " "}, headers=ANA).status_code == 422
    assert client.patch("/api/buses/trips/999", json={"note": "x"}, headers=ANA).status_code == 404


def test_a_trip_called_off_tells_who_was_coming(client, trip, pushes, session_factory):
    client.post(f"/api/buses/trips/{trip['id']}/mates", headers=MARKO)
    client.post(f"/api/buses/trips/{trip['id']}/mates", headers=JOVANA)
    pushes.clear()
    assert client.delete(f"/api/buses/trips/{trip['id']}", headers=ANA).status_code == 204
    assert client.get("/api/buses").json()["trips"] == []
    with session_factory() as s:
        assert s.exec(select(TripMate)).all() == []
    mates = sorted([user_id(client, "Marko Marić"), user_id(client, "Jovana Jović")])
    assert [(p[0], p[1]) for p in pushes] == [("trip_off", mates)]
    assert pushes[0][2]["title"] == "Ana Anić is not going by train after all"
    assert pushes[0][3]["title"] == "Ana Anić ipak ne ide vozom"


def test_a_trip_that_left_takes_nobody_and_goes_quietly(client, trip, pushes, session_factory):
    client.post(f"/api/buses/trips/{trip['id']}/mates", headers=MARKO)
    with session_factory() as s:
        row = s.get(Trip, trip["id"])
        row.ride_date = date.today() - timedelta(days=1)
        s.add(row)
        s.commit()
    pushes.clear()
    late = client.post(f"/api/buses/trips/{trip['id']}/mates", headers=JOVANA)
    assert late.status_code == 409 and late.json()["detail"] == "That trip has already left"
    assert client.delete(f"/api/buses/trips/{trip['id']}/mates", headers=MARKO).status_code == 200
    assert client.delete(f"/api/buses/trips/{trip['id']}", headers=ANA).status_code == 204
    assert pushes == []


def test_a_deleted_account_takes_its_trips_along(client, admin_auth, trip):
    other = post(client, MARKO, departure_time="09:00").json()
    client.post(f"/api/buses/trips/{other['id']}/mates", headers=ANA)
    people = client.get("/api/admin/users", headers=admin_auth).json()
    ana = next(p for p in people if p["display_name"] == "Ana Anić")
    assert client.delete(f"/api/admin/users/{ana['id']}", headers=admin_auth).status_code == 204
    left = client.get("/api/buses", headers=MARKO).json()["trips"]
    assert [(t["id"], [p["name"] for p in t["riders"]]) for t in left] == [(other["id"], ["Marko Marić"])]


def test_trips_are_throttled_per_account(client):
    limit = ratelimit.WRITES["trip"].limit
    for i in range(limit):
        assert post(client, departure_time=f"{6 + i % 12:02d}:{i % 60:02d}").status_code == 201
    assert post(client).status_code == 429
    assert post(client, MARKO).status_code == 201


def test_changes_reach_the_open_tabs(client, trip):
    with client.websocket_connect("/api/ws") as ws:
        assert ws.receive_json()["type"] == "hello"
        client.post(f"/api/buses/trips/{trip['id']}/mates", headers=MARKO)
        assert ws.receive_json() == {"type": "buses.changed"}


def test_a_trip_called_off_cannot_be_muted():
    from app.push import ALWAYS_SENT, CATEGORY_OF

    assert (CATEGORY_OF["trip_joined"], CATEGORY_OF["trip_left"]) == ("seats", "seats")
    assert (CATEGORY_OF["trip_changed"], CATEGORY_OF["trip_off"]) == ("changes", "changes")
    assert "trip_off" in ALWAYS_SENT
