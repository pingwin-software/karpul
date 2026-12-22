"""Request / response schemas."""

import json
import re
from datetime import date, datetime, time, timezone
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationInfo, field_validator, model_validator

from .models import CarType

# Where Karpul's people drive: Germany and Serbia and the roads between them,
# generously (south, north, west, east). A point outside is a typo or a slip
# of the finger on the map, not a pickup point.
MAP_AREA = (40.0, 56.0, 4.0, 25.0)


class Point(BaseModel):
    """A place on the map, in degrees (WGS 84), rounded to about 10 cm."""

    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)

    @model_validator(mode="after")
    def in_area(self) -> "Point":
        south, north, west, east = MAP_AREA
        if not (south <= self.lat <= north and west <= self.lng <= east):
            raise ValueError("This point is outside the area Karpul covers")
        self.lat, self.lng = round(self.lat, 6), round(self.lng, 6)
        return self


# A ride's pins: one per place on its route at most (origin, stops, destination).
Points = Annotated[dict[str, Point], Field(max_length=12)]


def _clean_name(value: str) -> str:
    value = " ".join(value.split())
    if not value:
        raise ValueError("must not be empty")
    return value


def _clean_plate(value: str) -> str:
    value = " ".join(value.split()).upper()
    if not value:
        raise ValueError("must not be empty")
    return value


def _clean_home(value: str) -> str:
    return " ".join(value.split())


class CarBusyRead(BaseModel):
    """A stretch a shared car is taken (GET /api/cars/corporate/{id}/busy), for the ride form's calendar."""

    model_config = ConfigDict(from_attributes=True)

    ride_id: int
    ride_date: date
    departure_time: time
    return_time: time | None
    driver_name: str
    # A day the car is out of service (fleet.CarBlock): the whole day is
    # taken, `ride_id` is 0 and `driver_name` the reason.
    out_of_service: bool = False


class CorporateCarRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    plate: str
    passenger_seats: int
    active: bool
    home: str
    # Where `home` is on the map, when an admin pinned it.
    home_lat: float | None = None
    home_lng: float | None = None
    # Paperwork and upkeep (app/fleet.py).
    registration_until: date | None = None
    insurance_until: date | None = None
    service_due_on: date | None = None
    service_due_km: int | None = None
    tyres: str = ""


class CorporateCarCreate(BaseModel):
    """Admin-only: a new car for the company pool."""

    name: str = Field(min_length=1, max_length=80)
    plate: str = Field(min_length=1, max_length=20)
    passenger_seats: int = Field(ge=1, le=8)
    active: bool = True
    # The car's default departure point ("Novi Sad office"); blank is none.
    home: str = Field(default="", max_length=120)
    home_point: Point | None = None

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        return _clean_name(v)

    @field_validator("plate")
    @classmethod
    def clean_plate(cls, v: str) -> str:
        return _clean_plate(v)

    @field_validator("home")
    @classmethod
    def clean_home(cls, v: str) -> str:
        return _clean_home(v)


class CorporateCarUpdate(BaseModel):
    """Admin-only partial update; `active=False` retires a car without deleting it."""

    name: str | None = Field(default=None, min_length=1, max_length=80)
    plate: str | None = Field(default=None, min_length=1, max_length=20)
    passenger_seats: int | None = Field(default=None, ge=1, le=8)
    active: bool | None = None
    home: str | None = Field(default=None, max_length=120)
    # The pin of `home`; null takes it away.
    home_point: Point | None = None
    # Paperwork and upkeep; null clears a date or the km.
    registration_until: date | None = None
    insurance_until: date | None = None
    service_due_on: date | None = None
    service_due_km: int | None = Field(default=None, ge=0, le=9_999_999)
    tyres: Literal["", "summer", "winter", "all_season"] | None = None

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str | None) -> str | None:
        return _clean_name(v) if v is not None else None

    @field_validator("plate")
    @classmethod
    def clean_plate(cls, v: str | None) -> str | None:
        return _clean_plate(v) if v is not None else None

    @field_validator("home")
    @classmethod
    def clean_home(cls, v: str | None) -> str | None:
        return _clean_home(v) if v is not None else None


# --- accounts (app/auth.py) --------------------------------------------------

# A username is a handle, not a name: lowercase letters, digits and . _ -, with
# a letter or digit at each end, 3 to 32 characters. The display name (first +
# last) is where accents and spaces belong.
USERNAME_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{1,30}[a-z0-9]$")
# A mobile number as people type it: digits with spaces, dashes, dots, slashes
# or brackets between them and an optional leading +. 6 to 15 digits (E.164 tops
# out at 15) catches a typo without knowing every country's numbering plan.
PHONE_RE = re.compile(r"^\+?[0-9 ()./-]+$")
MIN_PASSWORD = 8


def _clean_username(value: str) -> str:
    value = value.strip().lower()
    if not USERNAME_RE.match(value):
        raise ValueError(
            "3 to 32 characters: lowercase letters, digits, dot, dash or underscore, "
            "starting and ending with a letter or digit"
        )
    return value


def _clean_phone(value: str | None) -> str | None:
    """Optional, kept as typed (spaces collapsed) so it reads the way its owner wrote it."""
    value = " ".join((value or "").split())
    if not value:
        return None
    digits = sum(c.isdigit() for c in value)
    if not PHONE_RE.match(value) or not 6 <= digits <= 15:
        raise ValueError("must be a phone number")
    return value


def _check_password(value: str) -> str:
    if len(value) < MIN_PASSWORD:
        raise ValueError(f"must be at least {MIN_PASSWORD} characters")
    return value


class RegisterIn(BaseModel):
    """A new account. `first_name` + `last_name` become the name colleagues see."""

    username: str = Field(min_length=3, max_length=32)
    phone: str | None = Field(default=None, max_length=40)
    first_name: str = Field(min_length=1, max_length=40)
    last_name: str = Field(min_length=1, max_length=40)
    password: str = Field(min_length=1, max_length=200)
    # The code of the firm's join link (`/join/<code>`), when sign-up is by link.
    join_code: str | None = Field(default=None, max_length=64)

    @field_validator("username")
    @classmethod
    def clean_username(cls, v: str) -> str:
        return _clean_username(v)

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, v: str | None) -> str | None:
        return _clean_phone(v)

    @field_validator("first_name", "last_name")
    @classmethod
    def clean_person_name(cls, v: str) -> str:
        return _clean_name(v)

    @field_validator("password")
    @classmethod
    def check_password(cls, v: str) -> str:
        return _check_password(v)


class LoginIn(BaseModel):
    """`login` is the username."""

    login: str = Field(min_length=1, max_length=200)
    password: str = Field(min_length=1, max_length=200)


class ProfileUpdate(BaseModel):
    """Partial update of your own account. Changing the password needs the
    current one; changing the name renames you everywhere on the board."""

    first_name: str | None = Field(default=None, min_length=1, max_length=40)
    last_name: str | None = Field(default=None, min_length=1, max_length=40)
    phone: str | None = Field(default=None, max_length=40)
    current_password: str | None = Field(default=None, max_length=200)
    new_password: str | None = Field(default=None, min_length=1, max_length=200)
    prefill_rides: bool | None = None

    @field_validator("first_name", "last_name")
    @classmethod
    def clean_person_name(cls, v: str | None) -> str | None:
        return _clean_name(v) if v is not None else None

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, v: str | None) -> str | None:
        return _clean_phone(v)

    @field_validator("new_password")
    @classmethod
    def check_password(cls, v: str | None) -> str | None:
        return _check_password(v) if v is not None else None

    @model_validator(mode="after")
    def check_password_pair(self) -> "ProfileUpdate":
        if self.new_password is not None and not self.current_password:
            raise ValueError("current_password is required to set a new password")
        return self


class UserRead(BaseModel):
    """An account as its owner sees it. Never carries the password hash.
    Build it with `routers.auth.user_read`, which fills in `is_admin` as the
    server sees it (the flag or KARPUL_ADMINS)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    phone: str | None
    first_name: str
    last_name: str
    display_name: str
    is_admin: bool = False
    # The secret in this person's calendar feed address; theirs alone to see.
    calendar_token: str | None = None
    # A new ride's form starts from the last ride this person drove.
    prefill_rides: bool = True
    created_at: datetime


class AdminUserRead(BaseModel):
    """An account in the admin's list of people."""

    id: int
    username: str
    display_name: str
    phone: str | None
    is_admin: bool
    # An admin through KARPUL_ADMINS, which the app cannot change.
    admin_by_config: bool
    created_at: datetime
    department: str = ""
    # Their own shared-car rides a week, None: the office's (fleet.DEFAULTS).
    shared_per_week: int | None = None
    disabled: bool = False


class AdminActionRead(BaseModel):
    """A line of the admin's log (app/audit.py)."""

    id: int
    at: datetime
    admin_id: int | None
    admin_name: str
    action: str
    subject: str
    ride_id: int | None
    ride_date: date | None
    ride_label: str
    # [[field, before, after], ...], each value already in words.
    changes: list[list[str]]

    @classmethod
    def from_row(cls, row) -> "AdminActionRead":
        data = row.model_dump()
        data["changes"] = json.loads(row.changes or "[]")
        # SQLite hands the time back without its zone; it was written in UTC.
        if data["at"].tzinfo is None:
            data["at"] = data["at"].replace(tzinfo=timezone.utc)
        return cls(**data)


class ActivityRead(BaseModel):
    """A line of the admins' *Activity* (app/activity.py)."""

    id: int
    at: datetime
    kind: str
    actor_id: int | None
    actor_name: str
    route: str
    status: int
    ms: int
    ride_id: int | None
    target_id: int | None
    target_name: str
    detail: str
    outcome: str

    @classmethod
    def from_row(cls, row) -> "ActivityRead":
        data = row.model_dump()
        # SQLite hands the time back without its zone; it was written in UTC.
        if data["at"].tzinfo is None:
            data["at"] = data["at"].replace(tzinfo=timezone.utc)
        return cls(**data)


class AdminUserUpdate(BaseModel):
    """What an admin changes about an account; each field optional, and
    `shared_per_week: null` sent goes back to the office's share."""

    is_admin: bool | None = None
    department: str | None = Field(default=None, max_length=60)
    shared_per_week: int | None = Field(default=None, ge=0, le=7)
    # Switch the account off (someone who left) or back on.
    disabled: bool | None = None

    @field_validator("department")
    @classmethod
    def clean_department(cls, v: str | None) -> str | None:
        return " ".join(v.split()) if v is not None else None


class ResetLinkOut(BaseModel):
    """A one-time password reset link for the admin to pass on."""

    path: str
    expires_at: datetime


class AddPersonIn(BaseModel):
    """An account an admin makes for someone (sign-up closed): no password; the
    admin passes on a one-time link that sets it."""

    username: str = Field(min_length=3, max_length=32)
    phone: str | None = Field(default=None, max_length=40)
    first_name: str = Field(min_length=1, max_length=40)
    last_name: str = Field(min_length=1, max_length=40)

    @field_validator("username")
    @classmethod
    def clean_username(cls, v: str) -> str:
        return _clean_username(v)

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, v: str | None) -> str | None:
        return _clean_phone(v)

    @field_validator("first_name", "last_name")
    @classmethod
    def clean_person_name(cls, v: str) -> str:
        return _clean_name(v)


class AddPersonOut(BaseModel):
    user: AdminUserRead
    reset: ResetLinkOut


class SignupRead(BaseModel):
    """How people join this firm's Karpul (app/signup.py)."""

    mode: str
    # `/join/<code>` while sign-up is by link, else None.
    join_path: str | None


class SignupUpdate(BaseModel):
    mode: str


class ResetInfo(BaseModel):
    """Who a reset link belongs to, so the page can greet them by name."""

    username: str
    display_name: str


class ResetAskIn(BaseModel):
    """A "forgot password" ask to the admins, from the sign-in screen."""

    username: str = Field(min_length=1, max_length=200)


class ResetAskOut(BaseModel):
    """What the asking browser keeps: the secret it polls with (shown only
    now) and the code the admin may ask it to read out."""

    claim: str
    code: str


class ResetClaimIn(BaseModel):
    claim: str = Field(min_length=1, max_length=200)


class ResetAskStatus(BaseModel):
    """Where an ask stands. `token` comes once, with "approved": the reset
    link's token (`/reset/<token>`)."""

    status: Literal["pending", "approved", "declined"]
    token: str | None = None


class ResetAskRead(BaseModel):
    """A waiting ask, as the admins see it under Approvals."""

    id: int
    user_id: int
    username: str
    display_name: str
    code: str
    created_at: datetime


class ResetIn(BaseModel):
    token: str = Field(min_length=1, max_length=200)
    new_password: str = Field(min_length=1, max_length=200)

    @field_validator("new_password")
    @classmethod
    def check_password(cls, v: str) -> str:
        return _check_password(v)


class AuthOut(BaseModel):
    """What a successful register or login hands the browser."""

    token: str
    expires_at: datetime
    user: UserRead


class PasskeyRead(BaseModel):
    """A passkey in its owner's list. The key itself is nobody's business."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    created_at: datetime
    last_used_at: datetime | None = None


class PasskeyRegisterIn(BaseModel):
    """What the browser got from `navigator.credentials.create`, binary as
    base64url: the credential's id, `clientDataJSON`, the authenticator data
    and the public key as `getPublicKey()` gives it (app/passkeys.py)."""

    id: str = Field(min_length=1, max_length=1400)
    client_data: str = Field(min_length=1, max_length=4000)
    authenticator_data: str = Field(min_length=1, max_length=4000)
    public_key: str = Field(min_length=1, max_length=4000)
    name: str = Field(default="", max_length=60)

    @field_validator("name")
    @classmethod
    def _tidy_name(cls, value: str) -> str:
        return " ".join(value.split())


class PasskeyLoginIn(BaseModel):
    """What the browser got from `navigator.credentials.get`, binary as base64url."""

    id: str = Field(min_length=1, max_length=1400)
    client_data: str = Field(min_length=1, max_length=4000)
    authenticator_data: str = Field(min_length=1, max_length=4000)
    signature: str = Field(min_length=1, max_length=2000)


class BookingRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    # None for a colleague put in by name who has no account yet.
    passenger_id: int | None
    passenger_name: str
    pickup: str
    # When they said they are at the pickup point, on the day of the ride.
    here_at: datetime | None = None
    # The driver's word that they did not turn up.
    no_show: bool = False
    # A client of the firm's, with no account; the phone is never here
    # (`GET /api/rides/{id}/clients`).
    client: bool = False
    client_company: str = ""
    created_at: datetime


class WaitlistRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    name: str
    pickup: str
    # Set while `pickup` is a place that goes on the route only once they get the seat.
    new_stop_before: bool | None = None
    created_at: datetime


class DriveLegRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    driver_id: int | None
    driver_name: str
    start_km: int
    # None while this stretch is being driven.
    end_km: int | None
    created_at: datetime


# An odometer reading: a car's whole life fits, a typo of a few extra digits does not.
Km = Annotated[int, Field(ge=0, le=2_000_000)]


class LegStart(BaseModel):
    """Take the wheel at this reading: the first stretch of the ride, or a
    handover that ends the current one here. `booking_id` is the passenger
    taking it; None is the ride's own driver."""

    km: Km
    booking_id: int | None = None


# Battery or fuel, in percent.
Soc = Annotated[int, Field(ge=0, le=100)]
MAX_ISSUES = 300


def _clean_issues(v: str | None) -> str | None:
    return " ".join(v.split()) if v is not None else None


class CarReportIn(BaseModel):
    """How a shared car was found or left (models.CarReport): each field is
    optional, and left out means "not read" rather than "fine"."""

    odometer_km: Km | None = None
    soc: Soc | None = None
    # True clean, False needs a wash.
    clean: bool | None = None
    # What is wrong; "" says nothing is.
    issues: str | None = Field(default=None, max_length=MAX_ISSUES)

    @field_validator("issues")
    @classmethod
    def clean_issues(cls, v: str | None) -> str | None:
        return _clean_issues(v)


class LegEnd(CarReportIn):
    """The car is back: the reading that ends the current stretch, and how
    the car was left (its battery, whether it is clean, anything wrong)."""

    km: Km


class CarReportRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    car_id: int
    ride_id: int | None
    user_id: int | None
    user_name: str
    odometer_km: int | None
    soc: int | None
    clean: bool | None
    issues: str | None
    # Where a reported problem stands: "" open, "seen", "garage".
    issue_status: str = ""
    created_at: datetime


class FactRead(BaseModel):
    """One thing known about a shared car (app/carstate.py): the value, when
    and by whom it was noted, and whether it is a guess from the rides since."""

    value: int | bool | str | None
    at: datetime | None
    by: str | None
    estimated: bool


class CarLocationRead(BaseModel):
    """Where a shared car is now, worked out from its rides (app/carstate.car_location)."""

    state: str  # out | parked | home | unknown
    place: str | None = None
    point: Point | None = None
    ride_id: int | None = None
    driver: str | None = None
    since: datetime | None = None
    until: datetime | None = None
    estimated: bool = True


class CarStateRead(BaseModel):
    """A shared car as it stands (GET /api/cars/corporate/state)."""

    car: CorporateCarRead
    odometer: FactRead
    # The last real odometer reading, and the km the rides since add up to (0: none).
    odometer_read: int | None = None
    km_since: int = 0
    soc: FactRead
    clean: FactRead
    issues: FactRead
    recent: list[CarReportRead]
    location: CarLocationRead
    # Where the problem in `issues` stands ("" open, "seen", "garage"), and
    # the report that named it.
    issue_status: str = ""
    issue_report_id: int | None = None
    # When the car is out of service, now and to come (fleet.CarBlock).
    blocks: list["CarBlockRead"] = []
    # What its paperwork and upkeep have coming (fleet.due_items); admins only.
    due: list["DueRead"] = []


class IssueStatusIn(BaseModel):
    status: Literal["", "seen", "garage"]


class CarBlockRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    car_id: int
    start_date: date
    end_date: date | None
    reason: str
    by_name: str
    created_at: datetime


class CarBlockIn(BaseModel):
    """An admin takes a car out of service; no `end_date`: until further notice."""

    car_id: int
    start_date: date
    end_date: date | None = None
    reason: str = Field(default="", max_length=200)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, v: str) -> str:
        return " ".join(v.split())

    @model_validator(mode="after")
    def end_after_start(self) -> "CarBlockIn":
        if self.end_date is not None and self.end_date < self.start_date:
            raise ValueError("The last day cannot be before the first")
        return self


class CarBlockEnd(BaseModel):
    """When a block ends instead (null: until further notice)."""

    end_date: date | None


class CarBlockOut(BaseModel):
    """A new block, and the rides already booked in the car on its days."""

    block: CarBlockRead
    rides: list["RideRead"]


class DueRead(BaseModel):
    kind: str
    level: str
    on: date | None = None
    days_left: int | None = None
    km_left: int | None = None


class CarCostIn(BaseModel):
    car_id: int
    day: date
    kind: Literal["fuel", "charging", "toll", "parking", "wash", "service", "other"]
    amount: float = Field(gt=0, le=10_000_000)
    litres: float | None = Field(default=None, gt=0, le=2000)
    odometer_km: Km | None = None
    note: str = Field(default="", max_length=200)

    @field_validator("note")
    @classmethod
    def clean_note(cls, v: str) -> str:
        return " ".join(v.split())


class CarCostRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    car_id: int
    day: date
    kind: str
    amount: float
    litres: float | None
    odometer_km: int | None
    note: str
    user_name: str
    created_at: datetime


class FuelPriceIn(BaseModel):
    """A week's official price, dinars a litre."""

    valid_from: date
    diesel: float = Field(gt=0, le=10_000)
    petrol: float = Field(gt=0, le=10_000)
    source: str = Field(default="", max_length=200)


class FuelPriceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    valid_from: date
    diesel: float
    petrol: float
    source: str


class FleetSettings(BaseModel):
    """The office's rules an admin can change (fleet.DEFAULTS)."""

    share_per_week: int = Field(ge=1, le=7)
    share_per_day: int = Field(ge=1, le=3)
    share_max_hours: int = Field(ge=1, le=72)
    allowance_fuel: Literal["petrol", "diesel"]
    allowance_cap: int = Field(ge=0, le=1_000_000)


class NewStop(BaseModel):
    """Where a pickup point that is not on the route yet goes: into the list
    before the origin (`before`) or the one after it, at `index` (None: at the
    end, so last before the origin or last before the destination). `point`
    is where it is on the map, when the person pinned it."""

    before: bool = False
    index: int | None = Field(default=None, ge=0)
    point: Point | None = None


class WaitlistJoin(BaseModel):
    # Where to get in once a seat frees up: "" is the origin, else one of the stops.
    pickup: str = Field(default="", max_length=120)
    # A place not on the route yet, put there when the seat comes through.
    new_stop: NewStop | None = None

    @field_validator("pickup")
    @classmethod
    def clean_pickup(cls, v: str) -> str:
        return " ".join(v.split())


MAX_MESSAGE = 500


class MessageIn(BaseModel):
    body: str = Field(min_length=1, max_length=MAX_MESSAGE)

    @field_validator("body")
    @classmethod
    def clean_body(cls, v: str) -> str:
        # Line breaks are kept (a message may be an address on two lines);
        # runs of blank lines and the edges are not.
        lines = [" ".join(line.split()) for line in v.strip().splitlines()]
        cleaned = "\n".join(lines)
        while "\n\n\n" in cleaned:
            cleaned = cleaned.replace("\n\n\n", "\n\n")
        if not cleaned:
            raise ValueError("must not be empty")
        return cleaned


class MessageRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    ride_id: int
    author_id: int | None
    author_name: str
    body: str
    late_minutes: int | None = None
    removed_name: str | None = None
    created_at: datetime


class SeatNoticeRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    ride_id: int | None
    ride_date: date
    departure_time: time
    origin: str
    destination: str
    kind: str
    passenger_name: str
    yours: bool
    by_name: str
    created_at: datetime


class LateIn(BaseModel):
    """The driver's one tap: how late the ride will leave."""

    minutes: Literal[5, 10, 15]


class NoShowIn(BaseModel):
    """The driver's word on one passenger after the ride has left."""

    no_show: bool


class BookingCreate(BaseModel):
    passenger_name: str = Field(min_length=1, max_length=80)
    # Someone else is picked from the people with an account (`GET /api/people`):
    # their id wins over the name, which is then only a label.
    passenger_id: int | None = None
    # "" is the ride's origin; otherwise one of the ride's stops, verbatim.
    pickup: str = Field(default="", max_length=120)
    # A place that is not on the route yet: added as a pickup point there.
    new_stop: NewStop | None = None

    @field_validator("passenger_name")
    @classmethod
    def clean(cls, v: str) -> str:
        return _clean_name(v)

    @field_validator("pickup")
    @classmethod
    def clean_pickup(cls, v: str) -> str:
        return " ".join(v.split())


class ClientSeatCreate(BaseModel):
    """The driver (or an admin) giving a seat to a client: someone from outside
    the firm, by name only."""

    name: str = Field(min_length=1, max_length=80)
    company: str = Field(default="", max_length=80)
    phone: str | None = Field(default=None, max_length=40)
    # "" is the ride's origin; otherwise one of the ride's stops, verbatim.
    pickup: str = Field(default="", max_length=120)

    @field_validator("name")
    @classmethod
    def clean(cls, v: str) -> str:
        return _clean_name(v)

    @field_validator("company", "pickup")
    @classmethod
    def clean_text(cls, v: str) -> str:
        return " ".join(v.split())

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, v: str | None) -> str | None:
        return _clean_phone(v)


class ClientContact(BaseModel):
    booking_id: int
    phone: str


class BookingUpdate(BaseModel):
    """A passenger moving to another of the ride's pickup points."""

    pickup: str = Field(max_length=120)
    new_stop: NewStop | None = None

    @field_validator("pickup")
    @classmethod
    def clean_pickup(cls, v: str) -> str:
        return " ".join(v.split())


class StopCreate(NewStop):
    """The driver (or an admin) adding a pickup point to a ride."""

    stop: str = Field(min_length=1, max_length=120)

    @field_validator("stop")
    @classmethod
    def clean_stop(cls, v: str) -> str:
        v = " ".join(v.split())
        if not v:
            raise ValueError("must not be empty")
        return v


# Pickup points on one ride, before the origin and after it together.
MAX_STOPS = 6
MAX_REPEAT_WEEKS = 26
# A ride's name is a title, not a note: one short line.
MAX_RIDE_NAME = 60
# Guest groups: a handful per person, with a short name each.
MAX_GUEST_GROUPS = 10
MAX_GROUP_NAME = 40


def _clean_stops(stops: list[str]) -> list[str]:
    cleaned: list[str] = []
    for stop in stops:
        stop = " ".join(stop.split())
        if not stop:
            continue
        if len(stop) > 120:
            raise ValueError("a pickup point may have at most 120 characters")
        if stop.casefold() in (c.casefold() for c in cleaned):
            continue
        cleaned.append(stop)
    if len(cleaned) > MAX_STOPS:
        raise ValueError(f"at most {MAX_STOPS} extra pickup points")
    return cleaned


def normalise_plate(v: str) -> str:
    """A plate as the garage's list writes it: upper case, single spaces
    ("bg 123-ab" is "BG 123-AB")."""
    return " ".join(v.upper().split())


class RideBase(BaseModel):
    ride_date: date
    car_type: CarType
    car_name: str = Field(default="", max_length=80)
    corporate_car_id: int | None = None
    # Always the signed-in account's name on the way in (routers/rides.py);
    # a client-supplied value is ignored.
    driver_name: str = Field(default="", max_length=80)
    origin: str = Field(min_length=1, max_length=120)
    destination: str = Field(min_length=1, max_length=120)
    departure_time: time
    return_time: time | None = None
    seats: int = Field(ge=0, le=8)
    notes: str = Field(default="", max_length=500)
    # What the driver calls the ride; "" for none.
    name: str = Field(default="", max_length=MAX_RIDE_NAME)
    # Only the driver's guest list gets in (access.may_enter) or sees it at
    # all (access.may_see). Own cars only.
    is_private: bool = False
    # Which of the driver's lists a private ride is for: ids of their guest
    # groups, 0 for the guest list itself. None is the guest list alone.
    guest_groups: list[int] | None = Field(default=None, max_length=MAX_GUEST_GROUPS + 1)
    passengers_manage: bool = False
    passengers_add_stops: bool = True
    # "I would appreciate a coffee": the driver's hint to the passengers.
    coffee_please: bool = False
    # An own car's licence plate, for the Beograd office's garage
    # (offices.needs_garage). Ignored for a shared car, which has its own.
    plate: str = Field(default="", max_length=16)
    stops: list[str] = Field(default_factory=list)
    stops_before: list[str] = Field(default_factory=list)
    distance_km: float | None = Field(default=None, ge=0, le=2000)
    chip_in: str = Field(default="", max_length=40)
    # Where the places of the route are on the map, by the place as written
    # (any spelling of it: services.fold_name). A place without one is fine.
    points: Points = Field(default_factory=dict)

    @field_validator("driver_name", "origin", "destination", "car_name", "notes", "chip_in", "name")
    @classmethod
    def strip_text(cls, v: str) -> str:
        return " ".join(v.split())

    @field_validator("stops", "stops_before")
    @classmethod
    def clean_stops(cls, v: list[str]) -> list[str]:
        return _clean_stops(v)

    @field_validator("plate")
    @classmethod
    def clean_plate(cls, v: str) -> str:
        return normalise_plate(v)

    @model_validator(mode="after")
    def check_consistency(self) -> "RideBase":
        if self.car_type == CarType.corporate:
            self.plate = ""
        if self.car_type == CarType.corporate and self.corporate_car_id is None:
            raise ValueError("corporate_car_id is required for a corporate car")
        # A shared car is everyone's: its rides are on the board for all, with a seat for whoever asks.
        if self.car_type == CarType.corporate and self.is_private:
            raise ValueError("A ride in a shared car cannot be private")
        if self.car_type == CarType.own:
            self.corporate_car_id = None
            if not self.car_name:
                raise ValueError("car_name is required for an own car")
        if self.return_time is not None and self.return_time <= self.departure_time:
            raise ValueError("return_time must be after departure_time")
        origin = self.origin.casefold()
        self.stops_before = [s for s in self.stops_before if s.casefold() != origin]
        before = {s.casefold() for s in self.stops_before}
        self.stops = [s for s in self.stops if s.casefold() != origin and s.casefold() not in before]
        if len(self.stops) + len(self.stops_before) > MAX_STOPS:
            raise ValueError(f"at most {MAX_STOPS} extra pickup points")
        return self


class RideCreate(RideBase):
    # "Repeat weekly until": one ride per week on the same weekday, from
    # `ride_date` to this date inclusive. Not stored; the rides share a series id.
    repeat_until: date | None = None
    # A ride offered in answer to someone's request (RideRequest): the
    # requester is put in the car. Not stored on the ride.
    request_id: int | None = None
    # Who drives, when an admin adds a ride for someone else. Left out (or
    # the caller's own id) the caller drives. Not stored as given: the ride's
    # driver_id/driver_name are set from the account.
    driver_id: int | None = None
    # A shared car past the driver's share for the week or the day: instead of
    # a 409, add the ride as "pending" and ask the admins to approve it.
    request_approval: bool = False

    @model_validator(mode="after")
    def check_repeat(self) -> "RideCreate":
        if self.repeat_until is not None:
            if self.repeat_until < self.ride_date:
                raise ValueError("repeat_until must not be before ride_date")
            if (self.repeat_until - self.ride_date).days > MAX_REPEAT_WEEKS * 7:
                raise ValueError(f"repeat_until may be at most {MAX_REPEAT_WEEKS} weeks after ride_date")
        return self


class RideUpdate(BaseModel):
    """Partial update; every field optional."""

    ride_date: date | None = None
    car_type: CarType | None = None
    car_name: str | None = Field(default=None, max_length=80)
    corporate_car_id: int | None = None
    origin: str | None = Field(default=None, min_length=1, max_length=120)
    destination: str | None = Field(default=None, min_length=1, max_length=120)
    departure_time: time | None = None
    return_time: time | None = None
    seats: int | None = Field(default=None, ge=0, le=8)
    notes: str | None = Field(default=None, max_length=500)
    name: str | None = Field(default=None, max_length=MAX_RIDE_NAME)
    is_private: bool | None = None
    guest_groups: list[int] | None = Field(default=None, max_length=MAX_GUEST_GROUPS + 1)
    passengers_manage: bool | None = None
    passengers_add_stops: bool | None = None
    coffee_please: bool | None = None
    plate: str | None = Field(default=None, max_length=16)
    stops: list[str] | None = None
    stops_before: list[str] | None = None
    distance_km: float | None = Field(default=None, ge=0, le=2000)
    chip_in: str | None = Field(default=None, max_length=40)
    # Replaces the ride's pins whole; a place left out loses its pin.
    points: Points | None = None


class TimeSuggestion(BaseModel):
    """A passenger's suggestion: another departure or return time, or both."""

    departure_time: time | None = None
    return_time: time | None = None


class ProposalRead(BaseModel):
    by: str
    by_id: int | None = None
    # A passenger's suggestion still waiting for the driver; once the driver
    # accepts it, `suggested_by` names the passenger it came from.
    suggested: bool = False
    suggested_by: str | None = None
    # The fields the driver wants changed, as they would be (RideUpdate, JSON).
    fields: dict
    agreed: list[int] = []


class GaragePlateUpdate(BaseModel):
    """An admin's tick: the plate is on the garage's list, or not after all.
    `standing`: the garage lets it in for good, so its next rides are on the
    list already (`GaragePlate`)."""

    registered: bool
    standing: bool = False


class GaragePlateRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    plate: str
    owner_name: str
    by_name: str
    created_at: datetime


class RideRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    ride_date: date
    car_type: CarType
    car_name: str
    corporate_car_id: int | None
    driver_name: str
    origin: str
    destination: str
    departure_time: time
    return_time: time | None
    seats: int
    notes: str
    name: str = ""
    is_private: bool = False
    guest_groups: list[int] = []
    # What the ride's link carries after `?k=` (services.share_key): it tells
    # this ride from one that had its id before it, and changes with what the
    # link's preview says, so a chat app never shows an old one.
    share_key: str = ""
    passengers_manage: bool
    passengers_add_stops: bool = True
    coffee_please: bool = False
    # An own car's plate for the Beograd garage, and whether an admin has put
    # it on the garage's list yet.
    plate: str = ""
    plate_registered: bool = False
    # A change the driver is asking the passengers to agree to: who asks, the
    # fields as they would be, and the accounts that agreed so far.
    proposal: ProposalRead | None = None
    stops: list[str]
    # Pickup points before `origin`, in the order the car reaches them.
    stops_before: list[str] = []
    distance_km: float | None
    chip_in: str
    series_id: str | None
    created_at: datetime
    driver_id: int | None
    # "" within the driver's share of the shared cars, "pending" while an admin
    # has to approve it, "approved" once one did (services.shared_car_use).
    approval: str = ""
    # The driver cancelled a shared car with passengers in it; one of them may
    # take the wheel (POST /api/rides/{id}/takeover).
    needs_driver: bool = False
    # Until when (local time) one of them can; nobody by then, the ride is
    # cancelled (app/driverless.py). None while it has a driver.
    driver_deadline: datetime | None = None
    # From the shared car's paper log and not confirmed by its driver yet:
    # nobody else can get in (POST /api/rides/{id}/confirm).
    unconfirmed: bool = False
    # The admin who added the ride in the driver's name, "" when the driver did.
    added_by_name: str = ""
    # When the mail to the office about this shared car was said to be sent;
    # None while it has not been (POST /api/rides/{id}/office-mail).
    office_mailed_at: datetime | None = None
    # The driver's mobile number when their account has one, for "Call the driver".
    driver_phone: str | None = None
    bookings: list[BookingRead]
    # Waiting for a seat while the car is full, first in line first.
    waitlist: list[WaitlistRead] = []
    message_count: int = 0
    free_seats: int
    # A shared car's odometer, stretch by stretch, in the order they were driven.
    legs: list[DriveLegRead] = []
    # The pins of the route, by the place's folded name (services.fold_name):
    # {"novi sad": {"lat": 45.25, "lng": 19.84}}.
    points: dict[str, dict[str, float]] = {}
    # *All rides* only: the km between the car's last return and this ride's
    # pickup reading that nobody logged (fleet.odometer_gaps); None elsewhere.
    km_gap: int | None = None


class GuestRead(BaseModel):
    """Someone on a guest list: what the board already shows of a person."""

    id: int
    display_name: str


class GuestGroupRead(BaseModel):
    """One of your guest groups, with the people in it."""

    id: int
    name: str
    members: list[GuestRead]


class GuestListRead(BaseModel):
    """Your guest list and your groups: who sees and gets into your private rides."""

    guests: list[GuestRead]
    groups: list[GuestGroupRead] = []


class GuestGroupIn(BaseModel):
    name: str = Field(min_length=1, max_length=MAX_GROUP_NAME)

    @field_validator("name")
    @classmethod
    def one_line(cls, v: str) -> str:
        v = " ".join(v.split())
        if not v:
            raise ValueError("A group needs a name")
        return v


# --- ride requests ------------------------------------------------------------


class RideRequestCreate(BaseModel):
    request_date: date
    origin: str = Field(min_length=1, max_length=120)
    destination: str = Field(min_length=1, max_length=120)
    departure_time: time
    note: str = Field(default="", max_length=300)
    # Where its start and end are on the map, by place, as on a ride.
    points: Points = Field(default_factory=dict)

    @field_validator("origin", "destination", "note")
    @classmethod
    def strip_text(cls, v: str) -> str:
        return " ".join(v.split())

    @field_validator("origin", "destination")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v:
            raise ValueError("must not be empty")
        return v


class RideRequestRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    request_date: date
    user_id: int
    name: str
    origin: str
    destination: str
    departure_time: time
    note: str
    # The ride that answered it; None while it is open.
    ride_id: int | None
    created_at: datetime
    points: dict[str, dict[str, float]] = {}

    @field_validator("points", mode="before")
    @classmethod
    def read_points(cls, v: object) -> object:
        # The row keeps them as JSON text (models.RideRequest.points).
        if isinstance(v, str):
            from .geo import load

            return load(v)
        return v


# --- places on the map --------------------------------------------------------


class PlaceRead(BaseModel):
    """A suggestion for a place being typed (GET /api/places): a place Karpul
    knows ("office", "car_home", "learned") or one the geocoder found ("search")."""

    name: str
    lat: float
    lng: float
    source: Literal["office", "car_home", "learned", "search"]


class ReverseRead(BaseModel):
    # A short name for the pin ("Bulevar oslobođenja 12, Novi Sad"); None when none is known.
    name: str | None


class RoadRead(BaseModel):
    """The road through some pins, from the router (app/geo.road)."""

    km: float
    minutes: int
    # [[lat, lng], ...], simplified, for drawing.
    line: list[list[float]]


class DonateRead(BaseModel):
    # Off unless the server has a usable account (app/donate.py).
    enabled: bool
    # The 18 figures, without dashes, as the IPS code wants them.
    account: str | None
    name: str | None


class MapConfigRead(BaseModel):
    # Who has the maps: "everyone", "admins" (while they are tried out) or "off".
    audience: Literal["everyone", "admins", "off"]
    # The tile address template ({z}/{x}/{y}); "" is no map.
    tiles: str
    attribution: str
    max_zoom: int
    # Whether the server can look places up, and the road between them.
    search: bool
    road: bool


class KnownPlaceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    key: str
    lat: float
    lng: float
    kind: str
    uses: int
    last_used: datetime


class KnownPlaceUpdate(BaseModel):
    """Admin-only: put a known place (an office above all) where it really is,
    or call it something else."""

    name: str | None = Field(default=None, min_length=1, max_length=120)
    point: Point | None = None

    @field_validator("name")
    @classmethod
    def clean(cls, v: str | None) -> str | None:
        return _clean_name(v) if v is not None else None


# --- the bus (app/buses.py, routers/buses.py) ---------------------------------

BusKind = Literal["info", "delay", "cancelled"]
MAX_BUS_STOPS = 12
MAX_BUS_SEATS = 100


def _clean_days(value: str) -> str:
    """The weekdays a line runs on, as sorted ISO digits: "5 1,3" is "135"."""
    days = sorted({c for c in value if c in "1234567"})
    if not days or any(c not in "1234567 ," for c in value):
        raise ValueError("Pick at least one day of the week")
    return "".join(days)


def _clean_bus_stops(stops: list[str]) -> list[str]:
    cleaned: list[str] = []
    for stop in stops:
        stop = " ".join(stop.split())[:120]
        if stop and stop.casefold() not in (c.casefold() for c in cleaned):
            cleaned.append(stop)
    if len(cleaned) > MAX_BUS_STOPS:
        raise ValueError(f"at most {MAX_BUS_STOPS} stops on a bus line")
    return cleaned


class BusProviderIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    phone: str | None = Field(default=None, max_length=40)

    @field_validator("name")
    @classmethod
    def clean(cls, v: str) -> str:
        return _clean_name(v)

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, v: str | None) -> str | None:
        return _clean_phone(v)


class BusProviderUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    phone: str | None = Field(default=None, max_length=40)

    @field_validator("name")
    @classmethod
    def clean(cls, v: str | None) -> str | None:
        return _clean_name(v) if v is not None else None

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, v: str | None) -> str | None:
        return _clean_phone(v)


class BusProviderRead(BaseModel):
    id: int
    name: str
    phone: str | None
    # Whether a provider link is live, and since when; the link itself is
    # shown once, when it is made.
    has_link: bool
    link_issued_at: datetime | None


class BusLinkOut(BaseModel):
    """`/bus#<key>`: the provider's own page. The key is after the `#`, so it
    never reaches a server log."""

    path: str


class BusLineIn(BaseModel):
    provider_id: int
    name: str = Field(default="", max_length=60)
    origin: str = Field(min_length=1, max_length=120)
    destination: str = Field(min_length=1, max_length=120)
    stops: list[str] = Field(default_factory=list)
    departure_time: time
    arrival_time: time | None = None
    # A bus that runs once runs on `day`; its `days` is then that day's weekday.
    day: date | None = None
    days: str = Field(default="12345", max_length=20)
    seats: int = Field(ge=1, le=MAX_BUS_SEATS)
    note: str = Field(default="", max_length=200)
    active: bool = True

    @field_validator("name", "note")
    @classmethod
    def strip_text(cls, v: str) -> str:
        return " ".join(v.split())

    @field_validator("origin", "destination")
    @classmethod
    def clean_place(cls, v: str) -> str:
        return _clean_name(v)

    @field_validator("stops")
    @classmethod
    def clean_stops(cls, v: list[str]) -> list[str]:
        return _clean_bus_stops(v)

    @field_validator("days")
    @classmethod
    def clean_days(cls, v: str, info: ValidationInfo) -> str:
        once = info.data.get("day")
        return str(once.isoweekday()) if once is not None else _clean_days(v)

    @model_validator(mode="after")
    def arrives_later(self) -> "BusLineIn":
        if self.arrival_time is not None and self.arrival_time <= self.departure_time:
            raise ValueError("arrival_time must be after departure_time")
        if self.day is not None:
            # Also when `days` was left out: a default is not validated.
            self.days = str(self.day.isoweekday())
        return self


class BusLineUpdate(BaseModel):
    """A partial edit; the route merges it onto the stored line and holds the
    result to `BusLineIn`, as a ride's PATCH does."""

    provider_id: int | None = None
    name: str | None = Field(default=None, max_length=60)
    origin: str | None = Field(default=None, max_length=120)
    destination: str | None = Field(default=None, max_length=120)
    stops: list[str] | None = None
    departure_time: time | None = None
    arrival_time: time | None = None
    day: date | None = None
    days: str | None = Field(default=None, max_length=20)
    seats: int | None = None
    note: str | None = Field(default=None, max_length=200)
    active: bool | None = None


class BusLineRead(BaseModel):
    id: int
    provider_id: int
    provider: str
    provider_phone: str | None
    name: str
    origin: str
    destination: str
    stops: list[str]
    departure_time: time
    arrival_time: time | None
    day: date | None
    days: str
    seats: int
    note: str
    active: bool


class BusRider(BaseModel):
    id: int
    name: str


# --- a colleague's trip by train or bus (app/trips.py) --------------------------

TripMode = Literal["train", "bus"]


class TripIn(BaseModel):
    mode: TripMode = "train"
    ride_date: date
    departure_time: time
    origin: str = Field(min_length=1, max_length=120)
    destination: str = Field(min_length=1, max_length=120)
    note: str = Field(default="", max_length=200)

    @field_validator("origin", "destination")
    @classmethod
    def clean_place(cls, v: str) -> str:
        return _clean_name(v)

    @field_validator("note")
    @classmethod
    def strip_note(cls, v: str) -> str:
        return " ".join(v.split())


class TripUpdate(BaseModel):
    """A partial edit, merged onto the stored trip and held to `TripIn`."""

    mode: TripMode | None = None
    ride_date: date | None = None
    departure_time: time | None = None
    origin: str | None = Field(default=None, max_length=120)
    destination: str | None = Field(default=None, max_length=120)
    note: str | None = Field(default=None, max_length=200)


class TripRead(BaseModel):
    id: int
    mode: TripMode
    ride_date: date
    departure_time: time
    origin: str
    destination: str
    note: str
    author_id: int
    author: str
    # Everyone going, whoever posted it first.
    riders: list[BusRider]


class BusDayRead(BaseModel):
    """Who has a seat on one line on one day; a day nobody took is not listed."""

    line_id: int
    date: date
    riders: list[BusRider]


class BusSeatIn(BaseModel):
    date: date


class BusAnnouncementIn(BaseModel):
    """What the provider says through its link. An admin's (`BusAnnouncementAdminIn`)
    also names the provider."""

    line_id: int | None = None
    day: date | None = None
    kind: BusKind = "info"
    delay_minutes: int | None = Field(default=None, ge=5, le=240)
    body: str = Field(default="", max_length=MAX_MESSAGE)

    @field_validator("body")
    @classmethod
    def clean_body(cls, v: str) -> str:
        return "\n".join(line for line in (" ".join(line.split()) for line in v.strip().splitlines()) if line)

    @model_validator(mode="after")
    def says_enough(self) -> "BusAnnouncementIn":
        if self.kind != "info" and self.day is None:
            raise ValueError("Pick the day this is about")
        if self.kind == "delay" and self.delay_minutes is None:
            raise ValueError("Say how many minutes late the bus is")
        if self.kind == "info" and not self.body:
            raise ValueError("Write what the announcement says")
        if self.kind != "delay":
            self.delay_minutes = None
        return self


class BusAnnouncementAdminIn(BusAnnouncementIn):
    provider_id: int


class BusAnnouncementRead(BaseModel):
    id: int
    provider_id: int
    provider: str
    line_id: int | None
    day: date | None
    kind: str
    delay_minutes: int | None
    body: str
    author: str
    by_provider: bool
    until: date
    created_at: datetime


class BusBoardRead(BaseModel):
    """GET /api/buses: the timetable, who is on which bus in the days asked
    for, and what the providers have said that still holds."""

    lines: list[BusLineRead]
    days: list[BusDayRead]
    announcements: list[BusAnnouncementRead]
    trips: list[TripRead]


class BusAdminRead(BaseModel):
    """The admin's desk: every provider, and every line, retired ones too."""

    providers: list[BusProviderRead]
    lines: list[BusLineRead]


class BusCountRead(BaseModel):
    line_id: int
    date: date
    taken: int


class BusDeskRead(BaseModel):
    """What the provider's link shows: its lines, how many are coming on each
    in the days ahead (a count, never who), and what it has announced."""

    provider: str
    lines: list[BusLineRead]
    counts: list[BusCountRead]
    announcements: list[BusAnnouncementRead]


CarStateRead.model_rebuild()
CarBlockOut.model_rebuild()
