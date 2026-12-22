export type CarType = 'corporate' | 'own'

/** A place on the map, in degrees. */
export interface Point {
  lat: number
  lng: number
}

/** A route's pins, by the place's folded name (`foldName`; backend: app/geo.py). */
export type Points = Record<string, Point>

/** A stretch a shared car is taken (backend: GET /api/cars/corporate/{id}/busy). */
export interface CarBusy {
  ride_id: number
  ride_date: string
  departure_time: string
  return_time: string | null
  driver_name: string
  /** A day the car is out of service: all of it is taken, `driver_name` is the reason. */
  out_of_service?: boolean
}

export interface CorporateCar {
  id: number
  name: string
  plate: string
  passenger_seats: number
  /** Retired cars stay in the DB (rides reference them) but leave the ride form. */
  active: boolean
  /** Where the car is kept: a new ride in it starts here. Blank is nowhere in particular. */
  home: string
  /** Where `home` is on the map, when an admin pinned it. */
  home_lat?: number | null
  home_lng?: number | null
  /** Paperwork and upkeep (backend: app/fleet.py), ISO days. */
  registration_until?: string | null
  insurance_until?: string | null
  service_due_on?: string | null
  service_due_km?: number | null
  tyres?: Tyres
}

export type Tyres = '' | 'summer' | 'winter' | 'all_season'

/** PATCH /api/cars/corporate/{id}: a car's paperwork; null clears one. */
export interface CarPaperwork {
  registration_until: string | null
  insurance_until: string | null
  service_due_on: string | null
  service_due_km: number | null
  tyres: Tyres
}

export interface CorporateCarInput {
  name: string
  plate: string
  passenger_seats: number
  home: string
  /** The pin of `home`; null takes it away. */
  home_point?: Point | null
}

export interface Booking {
  id: number
  /** The passenger's account; null only for a seat from before accounts (the paper log). */
  passenger_id: number | null
  passenger_name: string
  /** Where they get in: "" is the ride's origin, otherwise one of its stops. */
  pickup: string
  /** When they said "I'm at the pickup point", on the day of the ride. */
  here_at?: string | null
  /** The driver's word, after the ride left, that they did not turn up. */
  no_show?: boolean
  /** A seat the driver gave to a client: someone from outside the firm, no account; the name is only a label. */
  client?: boolean
  client_company?: string
  created_at: string
}

/** What the driver types to give a seat to a client (backend: ClientSeatCreate). */
export interface ClientSeat {
  name: string
  company: string
  phone: string | null
  pickup: string
}

/** A passkey in its owner's list (backend: app/passkeys.py). */
export interface Passkey {
  id: number
  /** The device it was made on, as far as the browser let on; may be "". */
  name: string
  created_at: string
  last_used_at: string | null
}

/** The fields a driver's change touches (backend: rides.CONSENT_FIELDS). */
export type ProposalField = 'ride_date' | 'departure_time' | 'return_time' | 'origin' | 'destination'

export interface Proposal {
  /** Who asks: the driver's name and account. */
  by: string
  by_id: number | null
  /** A passenger's suggestion still waiting for the driver (`by` is that passenger). */
  suggested?: boolean
  /** Once the driver accepted a suggestion: whose it was. */
  suggested_by?: string | null
  /** The fields as they would be. */
  fields: Partial<Record<ProposalField, string | null>> & { points?: unknown }
  /** The accounts that agreed so far. */
  agreed: number[]
}

export interface Ride {
  id: number
  ride_date: string // YYYY-MM-DD
  car_type: CarType
  car_name: string
  corporate_car_id: number | null
  driver_name: string
  origin: string
  destination: string
  departure_time: string // HH:MM[:SS]
  return_time: string | null
  seats: number
  notes: string
  /** What the driver calls the ride ("" for none): its title, and the name of its link. */
  name: string
  /** Driver's switch, own cars only: the ride is for the driver's guest list. Nobody else is sent it at all (backend: access.may_see). */
  is_private: boolean
  /** Which of the driver's lists a private ride is for: ids of their guest groups, 0 for the guest list itself. */
  guest_groups: number[]
  /** What the ride's link carries after `?k=` (backend: services.share_key). */
  share_key: string
  /** Driver's switch: passengers may add and remove each other. */
  passengers_manage: boolean
  /** Driver's switch: passengers may put new pickup points on the route. */
  passengers_add_stops: boolean
  /** Extra pickup points after `origin`, in the order the car reaches them. */
  stops: string[]
  /** Pickup points before `origin`: passengers collected on the way to the start. */
  stops_before: string[]
  /** One-way distance, the driver's estimate; feeds the "km shared" figures. */
  distance_km: number | null
  /** Free-text "chip in" note per seat ("300 din"); nothing is charged. */
  chip_in: string
  /** Shared by the rides of one "repeat weekly" series. */
  series_id: string | null
  created_at: string
  /** The driver's account; null only for a ride from before accounts nobody claimed. */
  driver_id: number | null
  /** A shared car is one ride a week per driver: "" within that, "pending" while
   * an admin has to approve one past it, "approved" once one did. */
  approval: '' | 'pending' | 'approved'
  /** The driver cancelled a shared car with passengers in it: one of them may
   *  take the wheel (`takeOver`); `driver_name` is still who cancelled. */
  needs_driver: boolean
  /** Until when (local time, `YYYY-MM-DDTHH:MM:SS`) someone can take a ride whose driver cancelled; null while it has a driver. */
  driver_deadline?: string | null
  /** A coming ride from the shared car's paper log its driver has not confirmed:
   *  nobody but whoever runs it puts anyone in (`confirmRide`). */
  unconfirmed: boolean
  /** Driver's hint: they would appreciate a coffee. */
  coffee_please: boolean
  /** The admin who added the ride in the driver's name ("" when the driver did). */
  added_by_name: string
  /** When the driver (or an admin) said the mail to the office about this
   *  shared car went out (`officeMailed`); null until then, and again after
   *  the car, day or times move. Always null for an own car. */
  office_mailed_at: string | null
  /** An own car's plate for the Beograd office's garage ("" none; lib/offices.ts `needsGarage`). */
  plate: string
  /** An admin put `plate` on the garage's list. */
  plate_registered: boolean
  /** A change the driver asks the passengers to agree to; made once they all do. */
  proposal: Proposal | null
  /** The driver's mobile number, when their account has one. */
  driver_phone: string | null
  bookings: Booking[]
  /** Waiting for a seat while the car is full, first in line first. */
  waitlist: WaitlistEntry[]
  /** How many messages the ride's thread has; a change means "fetch it again". */
  message_count: number
  free_seats: number
  /** A shared car's odometer, stretch by stretch, in the order they were driven. */
  legs: DriveLeg[]
  /** *All rides* only: km between the car's last return and this pickup that nobody logged. */
  km_gap?: number | null
  /** The pins of the route; a place nobody pinned is not in it (lib/maps.ts `pointOf`). */
  points: Points
}

/** One stretch at the wheel of a shared car (backend: DriveLeg). */
export interface DriveLeg {
  id: number
  driver_id: number | null
  driver_name: string
  start_km: number
  /** null while this stretch is being driven. */
  end_km: number | null
  created_at: string
}

export interface WaitlistEntry {
  id: number
  user_id: number
  name: string
  /** Where they want to get in once a seat frees up: "" is the origin. */
  pickup: string
  /** Set while `pickup` is a new place, put on the route once the seat is theirs. */
  new_stop_before?: boolean | null
  created_at: string
}

/** One line in a ride's thread (GET /api/rides/{id}/messages). */
export interface RideMessage {
  id: number
  ride_id: number
  author_id: number | null
  author_name: string
  body: string
  /** The driver's one-tap "running N min late"; shown in the reader's language. */
  late_minutes: number | null
  /** Set when the author took this passenger out of the car; shown in the reader's language. */
  removed_name?: string | null
  created_at: string
}

/** "You lost a seat", until seen (GET /api/notices, backend app/notices.py). */
export interface SeatNotice {
  id: number
  ride_id: number | null
  ride_date: string
  departure_time: string
  origin: string
  destination: string
  /** Someone took the passenger out, or the ride itself went. */
  kind: 'taken_out' | 'ride_removed'
  passenger_name: string
  /** The reader lost their own seat; false: a colleague they had put in did. */
  yours: boolean
  by_name: string
  created_at: string
}

/** "I need a ride Tuesday around 8" (backend: routers/requests.py). */
export interface RideRequest {
  id: number
  request_date: string
  user_id: number
  name: string
  origin: string
  destination: string
  /** Roughly when they would like to leave, "HH:MM[:SS]". */
  departure_time: string
  note: string
  /** The ride that answered it; null while it is open. */
  ride_id: number | null
  created_at: string
  /** Where its start and end are on the map, when pinned. */
  points?: Points
}

export interface RideRequestInput {
  request_date: string
  origin: string
  destination: string
  departure_time: string
  note: string
  /** By the place as written. */
  points?: Record<string, Point>
}

/** A suggestion for a place being typed (GET /api/places). */
export interface PlaceSuggestion {
  name: string
  lat: number
  lng: number
  source: 'office' | 'car_home' | 'learned' | 'search'
}

/** A place Karpul knows (GET /api/admin/places). */
export interface KnownPlace {
  id: number
  name: string
  key: string
  lat: number
  lng: number
  kind: 'office' | 'car_home' | 'learned'
  uses: number
  last_used: string
}

/** Where a donation goes (GET /api/donate, backend app/donate.py); off unless the server has an account. */
export interface DonateConfig {
  enabled: boolean
  /** The 18 figures, without dashes. */
  account: string | null
  name: string | null
}

/** Where the map's tiles come from (GET /api/map/config); `tiles` "" is no map. */
export interface MapConfig {
  /** Who has the maps (`KARPUL_MAPS`): everyone, admins only, or nobody. */
  audience: 'everyone' | 'admins' | 'off'
  tiles: string
  attribution: string
  max_zoom: number
  search: boolean
  road: boolean
}

/** The road through some pins (GET /api/places/road). */
export interface Road {
  km: number
  minutes: number
  /** [[lat, lng], ...] */
  line: [number, number][]
}

/** A line of the admin's log (GET /api/admin/log, backend: app/audit.py). */
/** A line of the admins' Activity (backend app/activity.py). */
export interface ActivityLine {
  id: number
  at: string
  kind: 'request' | 'push'
  actor_id: number | null
  actor_name: string
  /** "POST /api/rides/{ride_id}/bookings", a key of t.activity.routes. */
  route: string
  status: number
  ms: number
  ride_id: number | null
  target_id: number | null
  target_name: string
  /** A notification's kind ("got_in"), a key of t.activity.pushes. */
  detail: string
  /** "sent:<browsers>", "muted", "no_browser", "off". */
  outcome: string
}

export type ActivityFilter = 'all' | 'request' | 'push' | 'error'

export interface AdminAction {
  id: number
  at: string
  admin_id: number | null
  admin_name: string
  action: string
  /** Whose ride, which car or which account it was about. */
  subject: string
  ride_id: number | null
  ride_date: string | null
  /** "07:30 Novi Sad → HQ" */
  ride_label: string
  /** [field, before, after], each value in words ("" for nothing). */
  changes: [string, string, string][]
}

/** An account in the admin's People list (GET /api/admin/users). */
/** A profile photo (backend: routers/photos.py); the board draws avatars by name. */
export interface Photo {
  user_id: number
  name: string
  /** Served without a token and never changes: a new photo gets a new address. */
  url: string
}

export interface AdminUser {
  id: number
  username: string
  display_name: string
  phone: string | null
  is_admin: boolean
  /** An admin through KARPUL_ADMINS on the server, which the app cannot change. */
  admin_by_config: boolean
  created_at: string
  department: string
  /** Their own shared-car rides a week; null follows the office's. */
  shared_per_week: number | null
  /** Switched off: someone who left. */
  disabled: boolean
}

/** PATCH /api/admin/users/{id} */
export interface AdminUserPatch {
  is_admin?: boolean
  department?: string
  shared_per_week?: number | null
  disabled?: boolean
}

export interface RideInput {
  ride_date: string
  car_type: CarType
  car_name: string
  corporate_car_id: number | null
  driver_name: string
  origin: string
  destination: string
  departure_time: string
  return_time: string | null
  seats: number
  notes: string
  name?: string
  is_private?: boolean
  guest_groups?: number[]
  passengers_manage: boolean
  passengers_add_stops: boolean
  coffee_please: boolean
  /** An own car's plate, for the Beograd garage. */
  plate?: string
  stops: string[]
  stops_before: string[]
  distance_km: number | null
  chip_in: string
  /** The pins of the route, by the place as written (or folded); replaces them whole on an edit. */
  points?: Record<string, Point>
  /** Create only: one ride per week up to this date (inclusive). */
  repeat_until?: string | null
  /** Create only: the ride answers this request, and its requester gets a seat. */
  request_id?: number | null
  /** Create only, admins only: the account that drives it, when not the caller. */
  driver_id?: number | null
  /** Create only: a shared car past your share, added as pending for an admin to approve. */
  request_approval?: boolean
}

/** GET /api/stats/me */
export interface PersonStats {
  month: StatBucket
  all: StatBucket
  history: HistoryRide[]
}

export interface StatBucket {
  rides_driven: number
  rides_ridden: number
  people_carried: number
  km_shared: number
  /** The driver's and the passenger's halves of every car trip a seat saved. */
  car_km_avoided: number
  co2_kg: number
  fuel_l: number
  /** What that fuel comes to at the official price, dinars; null when no price is known. */
  fuel_rsd?: number | null
}

/** What sharing took off the road (`services.impact`). */
export interface Impact {
  car_km_avoided: number
  co2_kg: number
  fuel_l: number
  fuel_rsd?: number | null
}

export interface HistoryRide {
  id: number
  ride_date: string
  departure_time: string
  driver_name: string
  car_name: string
  origin: string
  destination: string
  role: 'driver' | 'passenger'
  passengers: number
  distance_km: number | null
}

/** GET /api/admin/usage: how often each screen was opened (no names, routers/usage.py). */
export interface ScreenUsage {
  from: string
  to: string
  screens: { key: string; count: number; days: number }[]
}

/** GET /api/cars/corporate/usage (admin) */
export interface CarUsage {
  from: string
  to: string
  working_days: number
  cars: CarUsageRow[]
  totals: { rides: number; passengers: number; km: number; days_used: number }
  /** Every ride in the window, own cars included. */
  team: Impact & { rides: number; seats_filled: number }
  history: UsageRide[]
}

export interface CarUsageRow {
  car: CorporateCar
  rides: number
  days_used: number
  use_rate: number
  drivers: number
  passengers: number
  seats_offered: number
  km: number
  last_used: string | null
  upcoming: number
  /** Hours booked in the window (overlaps once). */
  hours: number
  /** The hours out on each day it went out, by ISO day. */
  per_day: Record<string, number>
  /** Per weekday (Monday first) and hour, on how many days it was out then. */
  by_hour: number[][]
}

export interface UsageRide {
  id: number
  ride_date: string
  departure_time: string
  return_time: string | null
  car_id: number | null
  car_name: string
  driver_name: string
  origin: string
  destination: string
  passengers: number
  seats: number
  distance_km: number | null
}

/** What a person can switch off, kind by kind (backend: CATEGORIES in app/push.py). */
export type PushCategory = 'seats' | 'changes' | 'reminders' | 'messages' | 'requests' | 'approvals' | 'cars' | 'bus'

export const PUSH_CATEGORIES: PushCategory[] = ['seats', 'changes', 'reminders', 'messages', 'requests', 'bus', 'approvals', 'cars']

/** How long before departure the reminder comes (backend: reminders.LEAD_CHOICES). */
export type RemindBefore = 15 | 30 | 60
export const REMIND_CHOICES: RemindBefore[] = [15, 30, 60]

export interface PushPreferences {
  muted: PushCategory[]
  remind_before: RemindBefore
}

/** How a shared car was found or left (backend: models.CarReport); each field optional, absent means "not read". */
export interface CarReportInput {
  odometer_km?: number | null
  soc?: number | null
  /** true clean, false needs a wash. */
  clean?: boolean | null
  /** What is wrong; "" says nothing is. */
  issues?: string | null
}

export interface CarReport {
  id: number
  car_id: number
  ride_id: number | null
  user_id: number | null
  user_name: string
  odometer_km: number | null
  soc: number | null
  clean: boolean | null
  issues: string | null
  /** Where a reported problem stands. */
  issue_status?: IssueStatus
  created_at: string
}

export type IssueStatus = '' | 'seen' | 'garage'

/** One thing known about a shared car (backend: app/carstate.py Fact). */
export interface Fact<T> {
  value: T | null
  at: string | null
  by: string | null
  /** A guess from the rides since the last reading, not a reading. */
  estimated: boolean
}

/** A shared car as it stands (GET /api/cars/corporate/state). */
export interface CarState {
  car: CorporateCar
  odometer: Fact<number>
  /** The last real odometer reading, and the km the rides since add up to (0: none). */
  odometer_read: number | null
  km_since: number
  soc: Fact<number>
  clean: Fact<boolean>
  issues: Fact<string>
  recent: CarReport[]
  /** Where it is now, worked out from its rides (backend: carstate.car_location). */
  location: CarLocation
  /** Where the problem in `issues` stands, and the report that named it. */
  issue_status?: IssueStatus
  issue_report_id?: number | null
  /** When it is out of service, now and to come. */
  blocks?: CarBlock[]
  /** What its paperwork and upkeep have coming; admins only (empty for others). */
  due?: Due[]
}

/** A car out of service (backend: models.CarBlock); `end_date` null is until further notice. */
export interface CarBlock {
  id: number
  car_id: number
  start_date: string
  end_date: string | null
  reason: string
  by_name: string
  created_at: string
}

export type DueKind = 'registration' | 'insurance' | 'service' | 'tyres'

/** Something a car's paperwork or upkeep has coming (backend: fleet.due_items). */
export interface Due {
  kind: DueKind
  level: 'overdue' | 'soon' | 'ok'
  on: string | null
  days_left: number | null
  km_left: number | null
}

export type CostKind = 'fuel' | 'charging' | 'toll' | 'parking' | 'wash' | 'service' | 'other'

export interface CarCost {
  id: number
  car_id: number
  day: string
  kind: CostKind
  amount: number
  litres: number | null
  odometer_km: number | null
  note: string
  user_name: string
  created_at: string
}

export interface CarCostInput {
  car_id: number
  day: string
  kind: CostKind
  amount: number
  litres?: number | null
  odometer_km?: number | null
  note?: string
}

/** The official price of a litre from a day on (backend: models.FuelPrice), dinars. */
export interface FuelPrice {
  id: number
  valid_from: string
  diesel: number
  petrol: number
  source: string
}

export type Fuel = 'petrol' | 'diesel'

/** GET/PUT /api/fleet/settings */
export interface FleetSettings {
  share_per_week: number
  share_per_day: number
  share_max_hours: number
  allowance_fuel: Fuel
  allowance_cap: number
}

/** GET /api/fleet/overview: per car, over a window. */
export interface FleetOverview {
  from: string
  to: string
  cars: {
    car_id: number
    car: string
    plate: string
    total: number
    by_kind: Partial<Record<CostKind, number>>
    km: number
    unlogged_km: number
    per_km: number | null
  }[]
}

/** A person's month (backend: fleet.month_summary). */
export interface PersonMonth {
  user_id: number | null
  name: string
  department: string
  shared_rides: number
  shared_km: number
  own_rides: number
  own_km: number
  passenger_rides: number
  passenger_km: number
  /** The own-car allowance at the official fuel price, dinars. */
  allowance: number
  /** Past the monthly amount free of income tax. */
  over_cap: boolean
}

export interface MonthSummary {
  month: string
  from: string
  to: string
  fuel: Fuel
  fuel_price: number | null
  allowance_share: number
  allowance_cap: number
  people: PersonMonth[]
}

export interface GaragePlate {
  id: number
  plate: string
  owner_name: string
  by_name: string
  created_at: string
}

export interface CarLocation {
  /** `out` on a ride, `parked` after one, `home` before any, `unknown`. */
  state: 'out' | 'parked' | 'home' | 'unknown'
  place: string | null
  point: Point | null
  ride_id: number | null
  driver: string | null
  since: string | null
  until: string | null
  estimated: boolean
}

export interface PushConfig {
  enabled: boolean
  public_key: string | null
}

/** One browser of the admin's own, as the push tester reached it (backend: routers/push.py `send_test`). */
export interface PushTestDevice {
  host: string
  locale: string
  this_device: boolean
  status: number | null
  error: string | null
  removed: boolean
  ms: number
}

export interface PushTestResult {
  enabled: boolean
  devices: PushTestDevice[]
}

/** PATCH /api/auth/me — every field optional; a new password needs the current one. */
export interface ProfilePatch {
  first_name?: string
  last_name?: string
  /** `''` removes it. */
  phone?: string
  current_password?: string
  new_password?: string
  prefill_rides?: boolean
}

/** A "forgot password" ask, as the browser that made it keeps it. */
export interface ResetAsk {
  claim: string
  /** Four digits the admin may ask to hear before approving. */
  code: string
}

export interface ResetAskStatus {
  status: 'pending' | 'approved' | 'declined'
  /** With "approved": the reset link's token (`/reset/<token>`). */
  token: string | null
}

/** A "forgot password" ask waiting under Approvals. */
export interface WaitingResetAsk {
  id: number
  user_id: number
  username: string
  display_name: string
  code: string
  created_at: string
}

/** Your guest list (backend: routers/guests.py): who sees and gets into your private rides. */
export interface GuestGroup {
  id: number
  name: string
  members: { id: number; display_name: string }[]
}

export interface GuestList {
  guests: { id: number; display_name: string }[]
  /** Your named groups: a private ride is for the guest list, some groups, or both (`Ride.guest_groups`). */
  groups: GuestGroup[]
}

// --- the bus (backend: app/buses.py, routers/buses.py) ---

/** One departure of a bus, once or every week; the way back is a line of its own. */
export interface BusLine {
  id: number
  provider_id: number
  /** The company that runs it, and its dispatcher's number. */
  provider: string
  provider_phone: string | null
  /** What people call it; empty, it goes by its way. */
  name: string
  origin: string
  destination: string
  stops: string[]
  departure_time: string
  arrival_time: string | null
  /** A bus that runs once: the day it runs. Null, it runs every week on `days`. */
  day: string | null
  /** The ISO weekdays it runs on, as digits: "12345" is Monday to Friday. */
  days: string
  seats: number
  note: string
  active: boolean
}

export interface BusLineInput {
  provider_id: number
  name: string
  origin: string
  destination: string
  stops: string[]
  departure_time: string
  arrival_time: string | null
  day: string | null
  days: string
  seats: number
  note: string
  active: boolean
}

export interface BusRider {
  id: number
  name: string
}

/** Who has a seat on one line on one day; a day nobody took is not listed. */
export interface BusDay {
  line_id: number
  date: string
  riders: BusRider[]
}

export type BusKind = 'info' | 'delay' | 'cancelled'

/** Word from the provider, about one line or all of its lines, one day or in general. */
export interface BusAnnouncement {
  id: number
  provider_id: number
  provider: string
  line_id: number | null
  day: string | null
  kind: BusKind
  delay_minutes: number | null
  body: string
  /** Who said it: the provider, or an admin on its behalf (`by_provider` false). */
  author: string
  by_provider: boolean
  /** Shown through this day. */
  until: string
  created_at: string
}

export interface BusAnnouncementInput {
  line_id: number | null
  day: string | null
  kind: BusKind
  delay_minutes: number | null
  body: string
}

export type TripMode = 'train' | 'bus'

/**
 * A colleague's own trip by train or bus that others come along on (backend:
 * app/trips.py): nobody drives and nothing is booked, it says who goes together.
 */
export interface Trip {
  id: number
  mode: TripMode
  ride_date: string
  departure_time: string
  origin: string
  destination: string
  /** Which train, where to meet: the author's own words. */
  note: string
  author_id: number
  author: string
  /** Everyone going, whoever posted it first. */
  riders: BusRider[]
}

export interface TripInput {
  mode: TripMode
  ride_date: string
  departure_time: string
  origin: string
  destination: string
  note: string
}

/** GET /api/buses */
export interface BusBoard {
  lines: BusLine[]
  days: BusDay[]
  announcements: BusAnnouncement[]
  /** The colleagues' trips by train or bus from today on, in board order. */
  trips: Trip[]
}

export interface BusProvider {
  id: number
  name: string
  phone: string | null
  /** Whether its link is live; the link itself is shown once, when it is made. */
  has_link: boolean
  link_issued_at: string | null
}

/** GET /api/buses/admin: every provider, and every line, retired ones too. */
export interface BusAdminDesk {
  providers: BusProvider[]
  lines: BusLine[]
}

/** GET /api/buses/provider: what the provider's own link shows. */
export interface BusProviderDesk {
  provider: string
  lines: BusLine[]
  /** How many are coming, never who. */
  counts: { line_id: number; date: string; taken: number }[]
  announcements: BusAnnouncement[]
}
