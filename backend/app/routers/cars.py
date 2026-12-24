import csv
import io
from datetime import date, time, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from sqlmodel import Session, col, delete, func, select

from .. import audit, fleet, geo, ratelimit
from ..admin import admin_ids, is_admin, require_admin
from ..auth import CredsDep, require_user
from ..carstate import car_states
from ..database import get_session, get_write_session
from ..events import cars_changed, cars_state_changed
from ..models import CarBlock, CarCost, CarReport, CarType, CorporateCar, FleetNotice, Ride, User
from ..push import notify
from ..schemas import (
    CarBusyRead,
    CarReportIn,
    CarReportRead,
    CarStateRead,
    CorporateCarCreate,
    CorporateCarRead,
    CorporateCarUpdate,
    IssueStatusIn,
)
from ..services import corporate_car_label, corporate_usage, relabel_rides_for_car

router = APIRouter(prefix="/api/cars", tags=["cars"])

SessionDep = Annotated[Session, Depends(get_session)]
WriteSessionDep = Annotated[Session, Depends(get_write_session)]


def _get_car_or_404(session: Session, car_id: int) -> CorporateCar:
    car = session.get(CorporateCar, car_id)
    if car is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Corporate car not found")
    return car


def _ensure_plate_free(session: Session, plate: str, exclude_id: int | None = None) -> None:
    """The `plate` column is unique; check first so the client gets a message, not a 500."""
    stmt = select(CorporateCar).where(CorporateCar.plate == plate)
    existing = session.exec(stmt).first()
    if existing is not None and existing.id != exclude_id:
        raise HTTPException(status.HTTP_409_CONFLICT, f"{plate} is already in the pool ({existing.name})")


def _ensure_seats_fit_existing_rides(session: Session, car: CorporateCar, seats: int) -> None:
    """Rides are validated against the car's seat count at creation time.

    Shrinking a car afterwards would leave rides that offer more seats than the
    car has, so refuse it and let the admin fix the ride first. Only the rides
    still to come count: one that has been driven is history (and the paper-log
    backfill gave each of its rides the car's every seat), so it never holds
    the car's seats up.
    """
    stmt = (
        select(Ride)
        .where(
            Ride.corporate_car_id == car.id,
            Ride.car_type == CarType.corporate,
            Ride.seats > seats,
            Ride.ride_date >= date.today(),
        )
        .order_by(col(Ride.seats).desc())
    )
    worst = session.exec(stmt).first()
    if worst is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"{worst.driver_name}'s ride on {worst.ride_date} already offers {worst.seats} "
            f"seats in this car; lower that ride first",
        )


@router.get("/corporate", response_model=list[CorporateCarRead])
def list_corporate_cars(session: SessionDep, creds: CredsDep, include_inactive: bool = Query(default=False)):
    """The active pool, as used by the ride form. `include_inactive=true`
    returns retired cars too and is admin-only."""
    if include_inactive:
        require_admin(session, creds)
    else:
        require_user(session, creds)
    stmt = select(CorporateCar)
    if not include_inactive:
        stmt = stmt.where(col(CorporateCar.active).is_(True))
    return session.exec(stmt.order_by(col(CorporateCar.active).desc(), CorporateCar.name)).all()


@router.get("/corporate/{car_id}/busy", response_model=list[CarBusyRead])
def corporate_car_busy(
    car_id: int,
    session: SessionDep,
    creds: CredsDep,
    date_from: date = Query(alias="from"),
    date_to: date = Query(alias="to"),
    exclude: int | None = Query(default=None),
):
    """When a shared car is taken between two days: the rides that hold it,
    as `services.ensure_car_available` counts them (a pending ride holds
    nothing). The ride form paints the days it clashes on red; `exclude` is
    the ride being edited, which never clashes with itself."""
    require_user(session, creds)
    _get_car_or_404(session, car_id)
    if date_to < date_from or (date_to - date_from).days > 92:
        raise HTTPException(422, "Range may not exceed 92 days")
    stmt = (
        select(Ride)
        .where(
            Ride.corporate_car_id == car_id,
            Ride.car_type == CarType.corporate,
            Ride.ride_date >= date_from,
            Ride.ride_date <= date_to,
        )
        .order_by(Ride.ride_date, Ride.departure_time, Ride.id)
    )
    taken = [
        CarBusyRead(ride_id=r.id, ride_date=r.ride_date, departure_time=r.departure_time, return_time=r.return_time, driver_name=r.driver_name)  # type: ignore[arg-type]
        for r in session.exec(stmt)
        if r.id != exclude and r.approval != "pending"
    ]
    for block in fleet.blocks_from(session, date_from, car_id):
        day = max(block.start_date, date_from)
        last = min(block.end_date or date_to, date_to)
        while day <= last:
            taken.append(
                CarBusyRead(ride_id=0, ride_date=day, departure_time=time(0), return_time=None, driver_name=block.reason, out_of_service=True)
            )
            day += timedelta(days=1)
    return sorted(taken, key=lambda b: (b.ride_date, b.departure_time))


@router.get("/corporate/state", response_model=list[CarStateRead])
def corporate_car_state(session: SessionDep, creds: CredsDep):
    """Every active shared car as it stands: the odometer, the battery,
    whether it is clean and what is wrong, from the newest reading and
    report, with a guess for the rides since (app/carstate.py). For
    everyone signed in: the next driver wants to know before they go."""
    user = require_user(session, creds)
    states = car_states(session)
    today = date.today()
    blocks = fleet.blocks_from(session, today)
    admin = is_admin(user)
    for state in states:
        car = state["car"]
        state["blocks"] = [b for b in blocks if b.car_id == car.id]
        # The paperwork is the fleet manager's business, not the next driver's.
        state["due"] = [d.as_dict() for d in fleet.due_items(car, state["odometer"]["value"], today)] if admin else []
    return states


@router.put("/corporate/reports/{report_id}/status", response_model=CarReportRead)
def set_issue_status(report_id: int, payload: IssueStatusIn, session: WriteSessionDep, creds: CredsDep):
    """Admin-only: where a reported problem stands: open, seen, at the garage.
    Fixed is not a status: it is a newer report saying nothing is wrong."""
    admin = require_admin(session, creds)
    report = _get_report_or_404(session, report_id)
    if not report.issues:
        raise HTTPException(status.HTTP_409_CONFLICT, "That report names no problem")
    if report.issue_status != payload.status:
        audit.record(
            session, admin, "issue_status", _report_subject(session, report),
            changes=[("issue_status", report.issue_status or "open", payload.status or "open")],
        )
        report.issue_status = payload.status
        session.add(report)
    session.commit()
    session.refresh(report)
    cars_state_changed()
    return report


def file_report(session: Session, user: User, car: CorporateCar, payload: CarReportIn, ride_id: int | None = None) -> CarReport:
    """Write a report on `car` as `user`; the caller commits and then calls
    `report_filed`. A report that names a problem is pushed to the admins."""
    report = CarReport(car_id=car.id, ride_id=ride_id, user_id=user.id, user_name=user.display_name, **payload.model_dump())  # type: ignore[arg-type]
    session.add(report)
    return report


def report_filed(session: Session, user: User, car: CorporateCar, report: CarReport) -> None:
    """After the commit: every tab's state card, and the admins when something is wrong."""
    cars_state_changed()
    if report.issues:
        notify(session, admin_ids(session), "car_issue", name=user.display_name, car=car.name, body=report.issues)


@router.post("/corporate/{car_id}/reports", response_model=CarReportRead, status_code=status.HTTP_201_CREATED)
def report_corporate_car(car_id: int, payload: CarReportIn, session: WriteSessionDep, creds: CredsDep):
    """Say how a shared car is: a reading, the battery, whether it needs a
    wash, what is wrong with it. Anyone signed in may (the person who finds
    it dirty is not the one who left it so); the newest report is the car's
    state. Nothing at all in the report is a 422."""
    user = require_user(session, creds)
    ratelimit.spend("car_report", user.id)
    car = _get_car_or_404(session, car_id)
    if not car.active:
        raise HTTPException(status.HTTP_409_CONFLICT, "That car is retired")
    if payload.odometer_km is None and payload.soc is None and payload.clean is None and payload.issues is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Say at least one thing about the car")
    report = file_report(session, user, car, payload)
    session.commit()
    session.refresh(report)
    report_filed(session, user, car, report)
    return report


def _get_report_or_404(session: Session, report_id: int) -> CarReport:
    report = session.get(CarReport, report_id)
    if report is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Report not found")
    return report


def _report_subject(session: Session, report: CarReport) -> str:
    """The log's subject for a report: the car, and whose report from when."""
    car = session.get(CorporateCar, report.car_id)
    label = corporate_car_label(car) if car is not None else f"#{report.car_id}"
    return f"{label}, {report.user_name} {report.created_at:%Y-%m-%d %H:%M}"


REPORT_FIELDS = ("odometer_km", "soc", "clean", "issues")


@router.patch("/corporate/reports/{report_id}", response_model=CarReportRead)
def edit_car_report(report_id: int, payload: CarReportIn, session: WriteSessionDep, creds: CredsDep):
    """Admin-only: put a report right (a mistyped reading, a problem that was
    never there). The fields sent replace the report's, null clears one; a
    report left saying nothing is a 422 (remove it instead). It keeps its
    author and time, so the car's state reads as before, only right."""
    admin = require_admin(session, creds)
    report = _get_report_or_404(session, report_id)
    data = payload.model_dump(exclude_unset=True)
    after = {k: data.get(k, getattr(report, k)) for k in REPORT_FIELDS}
    if all(v is None for v in after.values()):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Say at least one thing about the car")
    changes = audit.diff(report, after)
    if changes:
        audit.record(session, admin, "car_report_edited", _report_subject(session, report), changes=changes)
        for key, value in after.items():
            setattr(report, key, value)
        session.add(report)
    session.commit()
    session.refresh(report)
    if changes:
        cars_state_changed()
    return report


@router.delete("/corporate/reports/{report_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_car_report(report_id: int, session: WriteSessionDep, creds: CredsDep):
    """Admin-only: take a wrong report out; the car's state falls back on the
    one before it. A ride's odometer is its legs, not this, so it stays."""
    admin = require_admin(session, creds)
    report = _get_report_or_404(session, report_id)
    audit.record(session, admin, "car_report_removed", _report_subject(session, report))
    session.delete(report)
    session.commit()
    cars_state_changed()


@router.get("/corporate/usage")
def corporate_car_usage(session: SessionDep, creds: CredsDep, days: int = Query(default=90, ge=7, le=730)):
    """Admin-only: how the pool cars were used over the last `days` days, per
    car and in total, with the rides as history (services.corporate_usage)."""
    require_admin(session, creds)
    return corporate_usage(session, days)


USAGE_CSV_COLUMNS = [
    ("date", "ride_date"),
    ("departure", "departure_time"),
    ("return", "return_time"),
    ("car", "car_name"),
    ("driver", "driver_name"),
    ("from", "origin"),
    ("to", "destination"),
    ("passengers", "passengers"),
    ("seats", "seats"),
    ("km", "distance_km"),
]


def _csv_cell(value) -> str:
    if value is None:
        return ""
    if isinstance(value, float):
        return f"{value:g}".replace(".", ",")
    text = str(value)
    # A cell that starts like a formula is read as text, not run.
    return "'" + text if text[:1] in ("=", "+", "-", "@") else text


@router.get("/corporate/usage.csv")
def corporate_car_usage_csv(session: SessionDep, creds: CredsDep, days: int = Query(default=90, ge=7, le=730)):
    """Admin-only: the company-car rides of the last `days` days as a
    spreadsheet, one row per ride. Starts with a UTF-8 byte order mark,
    which is how Excel knows to read č and ć as such."""
    require_admin(session, creds)
    usage = corporate_usage(session, days, history_limit=None)
    out = io.StringIO()
    # Semicolons and a decimal comma, like *All rides* (lib/rideLog.ts): Excel in
    # Serbia and Germany reads a comma file as one column.
    writer = csv.writer(out, delimiter=";")
    writer.writerow([header for header, _ in USAGE_CSV_COLUMNS])
    for ride in usage["history"]:
        writer.writerow([_csv_cell(ride[key]) for _, key in USAGE_CSV_COLUMNS])
    filename = f"karpul-company-cars-{usage['from']}-to-{usage['to']}.csv"
    return Response(
        "\ufeff" + out.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/corporate", response_model=CorporateCarRead, status_code=status.HTTP_201_CREATED)
def create_corporate_car(payload: CorporateCarCreate, session: WriteSessionDep, creds: CredsDep):
    admin = require_admin(session, creds)
    _ensure_plate_free(session, payload.plate)
    point = payload.home_point
    car = CorporateCar(
        **payload.model_dump(exclude={"home_point"}),
        home_lat=point.lat if point else None,
        home_lng=point.lng if point else None,
    )
    session.add(car)
    geo.keep_car_home(session, car)
    audit.record(session, admin, "car_added", corporate_car_label(car))
    session.commit()
    session.refresh(car)
    cars_changed()
    return car


@router.patch("/corporate/{car_id}", response_model=CorporateCarRead)
def update_corporate_car(car_id: int, payload: CorporateCarUpdate, session: WriteSessionDep, creds: CredsDep):
    admin = require_admin(session, creds)
    car = _get_car_or_404(session, car_id)
    data = payload.model_dump(exclude_unset=True)
    if "tyres" in data and data["tyres"] is None:
        data["tyres"] = ""
    label = corporate_car_label(car)
    pinned = "home_point" in data
    point = data.pop("home_point", None)
    changes = audit.diff(car, data)
    if pinned:
        lat, lng = (payload.home_point.lat, payload.home_point.lng) if payload.home_point else (None, None)
        if (lat, lng) != (car.home_lat, car.home_lng):
            changes.append(("home_pin", None, data.get("home", car.home) if point else ""))
            # The car's coming rides that start where it is kept, with the old
            # pin, follow it (geo.repin); cars_changed below reloads the boards.
            if lat is not None and lng is not None and car.home_lat is not None and car.home_lng is not None:
                home = geo.fold(data.get("home", car.home))
                if home and home == geo.fold(car.home):
                    moved, _ = geo.repin(
                        session,
                        lambda p: geo.fold(p) == home,
                        [{"lat": car.home_lat, "lng": car.home_lng}],
                        {"lat": lat, "lng": lng},
                    )
                    if moved:
                        changes.append(("rides", None, len(moved)))
        car.home_lat, car.home_lng = lat, lng
    if "plate" in data:
        _ensure_plate_free(session, data["plate"], exclude_id=car.id)
    if "passenger_seats" in data:
        _ensure_seats_fit_existing_rides(session, car, data["passenger_seats"])
    for key, value in data.items():
        setattr(car, key, value)
    session.add(car)
    geo.keep_car_home(session, car)
    # `Ride.car_name` is a denormalised "<Name> (<PLATE>)" label, so a rename has
    # to travel to the rides already booked in this car or the board keeps
    # showing the old one. Same transaction as the car edit: the label and the
    # car never disagree.
    if "name" in data or "plate" in data:
        relabel_rides_for_car(session, car)
    if changes:
        audit.record(session, admin, "car_edited", label, changes=changes)
    session.commit()
    session.refresh(car)
    # One coarse event rather than one per relabelled ride: the client reloads
    # both the pool and the board, which is also what it does after its own edits.
    cars_changed()
    return car


@router.delete("/corporate/{car_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_corporate_car(car_id: int, session: WriteSessionDep, creds: CredsDep):
    """Hard delete, allowed only while no ride references the car.

    Rides keep `corporate_car_id` as a foreign key, so deleting a used car would
    orphan ride history. Retiring it (`active=false`) is the way to take a sold
    car out of circulation.
    """
    admin = require_admin(session, creds)
    car = _get_car_or_404(session, car_id)
    used = session.exec(
        select(func.count()).select_from(Ride).where(Ride.corporate_car_id == car.id)
    ).one()
    if used:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"{car.name} is used by {used} ride(s); retire it instead of deleting it",
        )
    if session.exec(select(CarCost.id).where(CarCost.car_id == car.id)).first() is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, f"{car.name} has costs on record; retire it instead of deleting it")
    for table in (CarBlock, FleetNotice, CarReport):
        session.exec(delete(table).where(col(table.car_id) == car.id))  # type: ignore[attr-defined]
    audit.record(session, admin, "car_removed", corporate_car_label(car))
    session.delete(car)
    session.commit()
    cars_changed()
