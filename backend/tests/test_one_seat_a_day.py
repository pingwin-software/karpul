"""A person sits in one car a day: a second seat that day is refused, whoever
asks for it, and a ride cannot move onto a day one of its passengers is
already taken on."""
from datetime import date, timedelta

TOMORROW = (date.today() + timedelta(days=1)).isoformat()
DAY_AFTER = (date.today() + timedelta(days=2)).isoformat()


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
        "seats": 3,
    }
    base.update(overrides)
    return base


def as_(name):
    return {"X-User-Name": name}


def add(client, **overrides):
    return client.post("/api/rides", json=own_ride(**overrides)).json()


def test_a_second_seat_the_same_day_is_refused(client):
    first, second = add(client), add(client, driver_name="Bojan", car_name="Red Polo")
    assert client.post(f"/api/rides/{first['id']}/bookings", json={"passenger_name": "Marko"}).status_code == 201

    r = client.post(f"/api/rides/{second['id']}/bookings", json={"passenger_name": "Marko"})
    assert r.status_code == 409
    assert r.json()["detail"] == "Marko already has a seat in another car that day"
    assert client.get(f"/api/rides/{second['id']}/bookings").json() == []


def test_the_driver_cannot_add_someone_seated_elsewhere_that_day(client):
    first, second = add(client), add(client, driver_name="Bojan", car_name="Red Polo")
    client.post(f"/api/rides/{first['id']}/bookings", json={"passenger_name": "Marko"})

    r = client.post(f"/api/rides/{second['id']}/bookings", json={"passenger_name": "Marko"}, headers=as_("Bojan"))
    assert r.status_code == 409 and "another car that day" in r.json()["detail"]


def test_another_day_and_leaving_first_are_fine(client):
    first, second = add(client), add(client, driver_name="Bojan", car_name="Red Polo")
    later = add(client, driver_name="Bojan", car_name="Red Polo", ride_date=DAY_AFTER)
    seat = client.post(f"/api/rides/{first['id']}/bookings", json={"passenger_name": "Marko"}).json()["bookings"][0]["id"]

    assert client.post(f"/api/rides/{later['id']}/bookings", json={"passenger_name": "Marko"}).status_code == 201
    # Switching cars: out of the one, into the other.
    assert client.delete(f"/api/rides/{first['id']}/bookings/{seat}", headers=as_("Marko")).status_code < 300
    assert client.post(f"/api/rides/{second['id']}/bookings", json={"passenger_name": "Marko"}).status_code == 201


def test_a_ride_cannot_move_onto_a_day_its_passenger_is_taken(client):
    first = add(client)
    later = add(client, driver_name="Bojan", car_name="Red Polo", ride_date=DAY_AFTER)
    client.post(f"/api/rides/{first['id']}/bookings", json={"passenger_name": "Marko"})
    client.post(f"/api/rides/{later['id']}/bookings", json={"passenger_name": "Marko"})

    r = client.patch(f"/api/rides/{later['id']}", json={"ride_date": TOMORROW}, headers=as_("Bojan"))
    assert r.status_code == 409
    assert r.json()["detail"] == "Marko already has a seat in another car that day"
    # Any other edit of it still goes through.
    assert client.patch(f"/api/rides/{later['id']}", json={"note": "Bring coffee"}, headers=as_("Bojan")).status_code == 200


def test_a_request_from_someone_seated_that_day_is_not_answered_with_a_seat(client):
    first = add(client)
    client.post(f"/api/rides/{first['id']}/bookings", json={"passenger_name": "Marko"})
    ask = {"request_date": TOMORROW, "origin": "HQ", "destination": "Novi Sad", "departure_time": "17:00"}
    r = client.post("/api/requests", json=ask, headers=as_("Marko"))
    assert r.status_code == 201, r.text
    r = client.post("/api/rides", json=own_ride(driver_name="Bojan", car_name="Red Polo", request_id=r.json()["id"]))
    assert r.status_code == 409 and "another car that day" in r.json()["detail"]
