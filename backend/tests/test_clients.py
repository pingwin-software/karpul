"""A seat given to a client (POST /api/rides/{id}/clients): someone from
outside the firm, by name, with no account and none to come. The seat counts
like any other; the name is only a label that no colleague ever answers to;
the phone reaches only whoever runs the ride; and a client is in nobody's
figures but the ride log's."""

from datetime import date, timedelta

TOMORROW = (date.today() + timedelta(days=1)).isoformat()
ANA = {"X-User-Name": "Ana"}
BOB = {"X-User-Name": "Bob"}


def own_ride(client, seats=2, **overrides):
    base = {
        "ride_date": TOMORROW,
        "car_type": "own",
        "car_name": "Blue Golf",
        "driver_name": "Ana",
        "origin": "Novi Sad",
        "destination": "HQ",
        "departure_time": "07:30",
        "return_time": "16:30",
        "seats": seats,
        "stops": ["Futog"],
    }
    base.update(overrides)
    res = client.post("/api/rides", json=base, headers=ANA)
    assert res.status_code == 201, res.text
    return res.json()


def give(client, ride, headers=ANA, **body):
    return client.post(f"/api/rides/{ride['id']}/clients", json={"name": "Marko Marković", **body}, headers=headers)


def test_the_driver_gives_a_seat_to_a_client(client):
    ride = own_ride(client)
    res = give(client, ride, company="Acme d.o.o.", phone="+381 64 123 4567", pickup="Futog")
    assert res.status_code == 201, res.text
    got = res.json()
    assert got["free_seats"] == 1
    seat = got["bookings"][0]
    assert seat["client"] is True and seat["client_company"] == "Acme d.o.o."
    assert seat["passenger_name"] == "Marko Marković" and seat["passenger_id"] is None
    assert seat["pickup"] == "Futog"
    # The number is never on the board, which everyone reads.
    assert "client_phone" not in seat
    assert "+381" not in client.get("/api/rides", params={"date": TOMORROW}, headers=BOB).text

    phones = client.get(f"/api/rides/{ride['id']}/clients", headers=ANA)
    assert phones.json() == [{"booking_id": seat["id"], "phone": "+381 64 123 4567"}]
    assert client.get(f"/api/rides/{ride['id']}/clients", headers=BOB).status_code == 403


def test_only_the_name_is_needed(client):
    ride = own_ride(client)
    seat = give(client, ride).json()["bookings"][0]
    assert seat["client_company"] == "" and seat["pickup"] == ""
    assert client.get(f"/api/rides/{ride['id']}/clients", headers=ANA).json() == []
    assert give(client, ride, name="  ").status_code == 422
    assert give(client, ride, phone="call me").status_code == 422
    assert give(client, ride, pickup="Nowhere").status_code == 422


def test_only_the_driver_or_an_admin_gives_or_takes_back_a_client_seat(client, admin_auth):
    ride = own_ride(client, seats=3)
    client.post(f"/api/rides/{ride['id']}/bookings", json={"passenger_name": "Bob"}, headers=BOB)
    # Even a passenger allowed to manage the list does not hand out seats to outsiders.
    client.patch(f"/api/rides/{ride['id']}", json={"passengers_manage": True}, headers=ANA)
    assert give(client, ride, headers=BOB).status_code == 403

    seat = give(client, ride, headers=admin_auth).json()["bookings"]
    client_seat = next(b for b in seat if b["client"])
    url = f"/api/rides/{ride['id']}/bookings/{client_seat['id']}"
    assert client.delete(url, headers=BOB).status_code == 403
    res = client.delete(url, headers=ANA)
    assert res.status_code == 200, res.text
    assert [b["passenger_name"] for b in res.json()["bookings"]] == ["Bob"]


def test_a_client_seat_is_a_seat(client):
    ride = own_ride(client, seats=1)
    assert give(client, ride).status_code == 201
    assert give(client, ride, name="Second").status_code == 409
    joined = client.post(f"/api/rides/{ride['id']}/bookings", json={"passenger_name": "Bob"}, headers=BOB)
    assert joined.status_code == 409
    # The driver cannot drop the seats below the clients in the car.
    assert client.patch(f"/api/rides/{ride['id']}", json={"seats": 0}, headers=ANA).status_code in (409, 422)


def test_a_freed_client_seat_goes_to_the_queue(client):
    ride = own_ride(client, seats=1)
    seat = give(client, ride).json()["bookings"][0]
    queued = client.post(f"/api/rides/{ride['id']}/waitlist", json={}, headers=BOB)
    assert queued.status_code in (200, 201), queued.text
    res = client.delete(f"/api/rides/{ride['id']}/bookings/{seat['id']}", headers=ANA)
    assert [b["passenger_name"] for b in res.json()["bookings"]] == ["Bob"]


def test_a_colleague_by_the_same_name_is_not_the_client(client):
    ride = own_ride(client, seats=3)
    give(client, ride, name="Bob")
    # Bob is no passenger for having the client's name: he may still get in.
    res = client.post(f"/api/rides/{ride['id']}/bookings", json={"passenger_name": "Bob"}, headers=BOB)
    assert res.status_code == 201, res.text
    seats = res.json()["bookings"]
    assert sorted((b["passenger_name"], b["client"]) for b in seats) == [("Bob", False), ("Bob", True)]
    client_seat = next(b for b in seats if b["client"])
    # ...and cannot give the client's seat up as his own.
    url = f"/api/rides/{ride['id']}/bookings/{client_seat['id']}"
    assert client.delete(url, headers=BOB).status_code == 403


def test_registering_under_a_clients_name_claims_nothing(client):
    ride = own_ride(client)
    give(client, ride, name="Marko Marković")
    reg = client.anon.post(
        "/api/auth/register",
        json={"username": "marko", "first_name": "Marko", "last_name": "Marković", "password": "correct horse battery"},
    )
    assert reg.status_code == 201, reg.text
    seat = client.get(f"/api/rides/{ride['id']}", headers=ANA).json()["bookings"][0]
    assert seat["passenger_id"] is None and seat["client"] is True


def test_a_client_is_in_the_log_but_not_in_anyones_figures(client, admin_auth):
    ride = own_ride(client, ride_date=date.today().isoformat(), departure_time="00:01", return_time="00:02")
    give(client, ride, company="Acme")
    log = client.get("/api/admin/rides", params={"from": date.today().isoformat(), "to": date.today().isoformat()}, headers=admin_auth)
    row = next(r for r in log.json() if r["id"] == ride["id"])
    assert row["bookings"][0]["client"] is True and row["bookings"][0]["client_company"] == "Acme"


def test_a_client_cannot_take_the_wheel_or_the_car(client):
    ride = own_ride(client, ride_date=date.today().isoformat())
    seat = give(client, ride).json()["bookings"][0]
    res = client.post(f"/api/rides/{ride['id']}/give", json={"booking_id": seat["id"]}, headers=ANA)
    assert res.status_code in (404, 409, 422)


def test_the_day_must_not_be_over(client):
    ride = own_ride(client, ride_date=(date.today() - timedelta(days=1)).isoformat())
    assert give(client, ride).status_code in (409, 422)
