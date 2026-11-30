"""A ride's name, a private ride and its driver's guest list, and the key a
ride's link carries (`services.share_key`)."""

from datetime import date, time, timedelta

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.main import mount_frontend, ride_preview_tags
from app.models import Booking, Guest, Ride
from app.services import share_key

TOMORROW = (date.today() + timedelta(days=1)).isoformat()


def own_ride(**overrides):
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


def as_(name):
    return {"X-User-Name": name}


def user_id(client, name):
    return client.get("/api/auth/me", headers=as_(name)).json()["id"]


def invite(client, owner, guest):
    return client.put(f"/api/guests/{user_id(client, guest)}", headers=as_(owner))


def get_in(client, ride, name, **more):
    return client.post(f"/api/rides/{ride['id']}/bookings", json={"passenger_name": name, **more}, headers=as_(name))


# --- a ride's name ------------------------------------------------------------


def test_a_ride_can_be_named_and_renamed(client):
    ride = client.post("/api/rides", json=own_ride(name="  Team   offsite ")).json()
    assert ride["name"] == "Team offsite"
    assert client.post("/api/rides", json=own_ride(departure_time="09:00")).json()["name"] == ""

    renamed = client.patch(f"/api/rides/{ride['id']}", json={"name": "Offsite, day one"}, headers=as_("Ana"))
    assert renamed.status_code == 200 and renamed.json()["name"] == "Offsite, day one"
    cleared = client.patch(f"/api/rides/{ride['id']}", json={"name": ""}, headers=as_("Ana"))
    assert cleared.json()["name"] == ""


def test_a_name_is_one_short_line(client):
    assert client.post("/api/rides", json=own_ride(name="x" * 61)).status_code == 422
    assert client.post("/api/rides", json=own_ride(name="x" * 60)).status_code == 201


def test_a_rename_asks_nobody(client):
    """A name is no part of the plan the passengers got in for."""
    ride = client.post("/api/rides", json=own_ride()).json()
    get_in(client, ride, "Bojan")
    after = client.patch(f"/api/rides/{ride['id']}", json={"name": "Friday run"}, headers=as_("Ana")).json()
    assert after["name"] == "Friday run" and after["proposal"] is None


def test_every_week_of_a_series_has_the_name(client):
    until = (date.today() + timedelta(days=15)).isoformat()
    first = client.post("/api/rides", json=own_ride(name="Gym", is_private=True, repeat_until=until)).json()
    rides = client.get(f"/api/rides?from={TOMORROW}&to={until}").json()
    series = [r for r in rides if r["series_id"] == first["series_id"]]
    assert len(series) == 3 and all(r["name"] == "Gym" and r["is_private"] for r in series)


def test_the_calendar_goes_by_the_name(client):
    ride = client.post("/api/rides", json=own_ride(name="Airport run")).json()
    ics = client.get(f"/api/rides/{ride['id']}/calendar.ics", headers=as_("Ana")).text
    assert "SUMMARY:Karpul: Airport run" in ics
    assert "Novi Sad to HQ (Ana)" in ics


# --- a private ride -----------------------------------------------------------


def test_a_private_ride_takes_only_the_drivers_guests(client):
    ride = client.post("/api/rides", json=own_ride(is_private=True)).json()
    assert ride["is_private"] is True

    refused = get_in(client, ride, "Bojan")
    assert refused.status_code == 403
    assert refused.json()["detail"] == "This ride is private: only people on the driver's guest list can get in"

    assert invite(client, "Ana", "Bojan").status_code == 200
    assert get_in(client, ride, "Bojan").status_code == 201
    # Being on Ana's list opens Ana's rides, nobody else's.
    other = client.post("/api/rides", json=own_ride(driver_name="Mila", is_private=True)).json()
    assert get_in(client, other, "Bojan").status_code == 403


def test_everyone_still_sees_a_private_ride(client):
    ride = client.post("/api/rides", json=own_ride(is_private=True)).json()
    board = client.get(f"/api/rides?date={TOMORROW}", headers=as_("Bojan")).json()
    assert [r["id"] for r in board] == [ride["id"]]


def test_the_driver_lets_in_whoever_they_put_in(client):
    ride = client.post("/api/rides", json=own_ride(is_private=True)).json()
    r = client.post(
        f"/api/rides/{ride['id']}/bookings",
        json={"passenger_name": "Bojan", "passenger_id": user_id(client, "Bojan")},
        headers=as_("Ana"),
    )
    assert r.status_code == 201 and [b["passenger_name"] for b in r.json()["bookings"]] == ["Bojan"]


def test_an_admin_runs_a_private_ride_like_any_other(client, admin_auth):
    ride = client.post("/api/rides", json=own_ride(is_private=True)).json()
    r = client.post(
        f"/api/rides/{ride['id']}/bookings",
        json={"passenger_name": "Bojan", "passenger_id": user_id(client, "Bojan")},
        headers=admin_auth,
    )
    assert r.status_code == 201


def test_a_passenger_with_the_list_adds_only_guests(client):
    """`passengers_manage` hands the passengers the seat list, not the door."""
    ride = client.post("/api/rides", json=own_ride(is_private=True, passengers_manage=True, seats=3)).json()
    invite(client, "Ana", "Bojan")
    invite(client, "Ana", "Mila")
    get_in(client, ride, "Bojan")

    def add(name):
        return client.post(
            f"/api/rides/{ride['id']}/bookings",
            json={"passenger_name": name, "passenger_id": user_id(client, name)},
            headers=as_("Bojan"),
        )

    assert add("Mila").status_code == 201
    stranger = add("Zoran")
    assert stranger.status_code == 403
    assert stranger.json()["detail"] == "This ride is private: only the driver can add someone who is not on their guest list"


def test_going_private_keeps_the_seats_and_clears_the_queue(client):
    ride = client.post("/api/rides", json=own_ride(seats=1)).json()
    get_in(client, ride, "Bojan")
    for name in ("Mila", "Zoran"):
        assert client.post(f"/api/rides/{ride['id']}/waitlist", json={"pickup": ""}, headers=as_(name)).status_code == 201
    invite(client, "Ana", "Mila")

    private = client.patch(f"/api/rides/{ride['id']}", json={"is_private": True}, headers=as_("Ana")).json()
    assert [b["passenger_name"] for b in private["bookings"]] == ["Bojan"]
    assert [w["name"] for w in private["waitlist"]] == ["Mila"]
    # And nobody who is not a guest queues from then on.
    late = client.post(f"/api/rides/{ride['id']}/waitlist", json={"pickup": ""}, headers=as_("Zoran"))
    assert late.status_code == 403


def test_off_the_list_is_out_of_the_queue_but_not_out_of_the_car(client):
    seated = client.post("/api/rides", json=own_ride(is_private=True, seats=1)).json()
    queued = client.post("/api/rides", json=own_ride(is_private=True, seats=1, ride_date=(date.today() + timedelta(days=2)).isoformat())).json()
    invite(client, "Ana", "Bojan")
    invite(client, "Ana", "Mila")
    get_in(client, seated, "Bojan")
    get_in(client, queued, "Mila")
    assert client.post(f"/api/rides/{queued['id']}/waitlist", json={"pickup": ""}, headers=as_("Bojan")).status_code == 201

    left = client.delete(f"/api/guests/{user_id(client, 'Bojan')}", headers=as_("Ana")).json()
    assert [g["display_name"] for g in left["guests"]] == ["Mila"]
    assert [b["passenger_name"] for b in client.get(f"/api/rides/{seated['id']}").json()["bookings"]] == ["Bojan"]
    assert client.get(f"/api/rides/{queued['id']}").json()["waitlist"] == []


# --- the guest list -----------------------------------------------------------


def test_the_list_is_its_owners_and_a_guest_knows_only_their_hosts(client):
    invite(client, "Ana", "Bojan")
    invite(client, "Ana", "Mila")
    invite(client, "Ana", "Bojan")  # twice is once

    ana = client.get("/api/guests", headers=as_("Ana")).json()
    assert [g["display_name"] for g in ana["guests"]] == ["Bojan", "Mila"] and ana["hosts"] == []
    bojan = client.get("/api/guests", headers=as_("Bojan")).json()
    assert bojan == {"guests": [], "hosts": [user_id(client, "Ana")]}


def test_what_cannot_go_on_a_list(client):
    assert client.put(f"/api/guests/{user_id(client, 'Ana')}", headers=as_("Ana")).status_code == 422
    assert client.put("/api/guests/99999", headers=as_("Ana")).status_code == 404
    assert client.anon.get("/api/guests").status_code == 401


def test_only_the_two_of_them_hear_about_a_list(client):
    ana, bojan = user_id(client, "Ana"), user_id(client, "Bojan")
    client.token_for("Mila")
    with client.websocket_connect("/api/ws", as_name="Bojan") as guest:
        assert guest.receive_json() == {"type": "hello"}
        client.put(f"/api/guests/{bojan}", headers=as_("Ana"))
        assert guest.receive_json() == {"type": "guests.changed"}
    with client.websocket_connect("/api/ws", as_name="Mila") as bystander:
        assert bystander.receive_json() == {"type": "hello"}
        client.delete(f"/api/guests/{bojan}", headers=as_("Ana"))
        # The bystander's next word is about something else entirely.
        ride = client.post("/api/rides", json=own_ride()).json()
        heard = bystander.receive_json()
        assert heard["type"] == "ride.created" and heard["ride"]["id"] == ride["id"]
    assert client.get("/api/guests", headers=as_("Bojan")).json()["hosts"] == []
    assert ana != bojan


def test_a_deleted_account_is_off_every_list(client, admin_auth, engine):
    invite(client, "Ana", "Bojan")
    invite(client, "Bojan", "Ana")
    assert client.delete(f"/api/admin/users/{user_id(client, 'Bojan')}", headers=admin_auth).status_code == 204
    with Session(engine) as session:
        assert session.exec(select(Guest)).all() == []


# --- the link -----------------------------------------------------------------


def _ride(**fields) -> Ride:
    base = dict(
        id=3, ride_date=date(2026, 9, 14), car_type="own", car_name="Golf", driver_name="Ana",
        origin="Belgrade Office", destination="NS Office", departure_time=time(7, 30), seats=2,
        bookings=[Booking(passenger_name="Bojan")],
    )
    return Ride(**{**base, **fields})


def _served(tmp_path, ride: Ride) -> TestClient:
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<!doctype html><html><head><title>Karpul</title></head><body><div id='root'></div></body></html>")
    app = FastAPI()
    mount_frontend(app, dist, lambda ride_id: ride if ride_id == ride.id else None)
    return TestClient(app)


def test_a_named_rides_preview_leads_with_the_name():
    tags = ride_preview_tags(_ride(name="Offsite & back"))
    assert 'og:title" content="Offsite &amp; back"' in tags
    assert 'og:description" content="Ana drives Belgrade Office to NS Office. Mon 14 Sep at 07:30, Golf. 1 free seat."' in tags
    assert 'og:title" content="Ana drives Belgrade Office to NS Office"' in ride_preview_tags(_ride())


def test_a_private_rides_preview_says_nothing_of_it():
    tags = ride_preview_tags(_ride(name="Secret", is_private=True))
    assert 'og:title" content="A private ride"' in tags
    for word in ("Ana", "Belgrade", "Secret", "Golf", "07:30"):
        assert word not in tags


def test_the_key_follows_the_ride_and_what_its_preview_says(client):
    first = client.post("/api/rides", json=own_ride(origin="Office", destination="Office")).json()
    assert len(first["share_key"]) == 10
    # The words change, the ride does not: the head of the key stays.
    edited = client.patch(f"/api/rides/{first['id']}", json={"origin": "Belgrade Office"}, headers=as_("Ana")).json()
    assert edited["share_key"][:6] == first["share_key"][:6] and edited["share_key"] != first["share_key"]
    # SQLite hands a removed ride's id to the next one; the key tells them apart.
    client.delete(f"/api/rides/{first['id']}", headers=as_("Ana"))
    second = client.post("/api/rides", json=own_ride(origin="Belgrade Office", destination="NS Office")).json()
    assert second["id"] == first["id"]
    assert second["share_key"][:6] != first["share_key"][:6]


def test_a_link_to_a_ride_that_had_the_id_before_gets_no_preview(tmp_path):
    ride = _ride()
    served = _served(tmp_path, ride)
    key = share_key(ride)
    assert "NS Office" in served.get(f"/ride/3?k={key}").text
    # A bare address (a notification's) still previews; so does one whose tail is old.
    assert "NS Office" in served.get("/ride/3").text
    assert "NS Office" in served.get(f"/ride/3?k={key[:6]}0000").text
    stale = served.get(f"/ride/3?k=000000{key[6:]}")
    assert stale.status_code == 200 and "og:title" not in stale.text and "id='root'" in stale.text
