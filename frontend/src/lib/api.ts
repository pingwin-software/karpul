import { authToken, clearSession, type AuthUser, type Session } from './auth'
import type { Person } from './people'
import type { NewStop } from './stops'
import type {
  DonateConfig,
  BusAdminDesk,
  BusAnnouncement,
  BusAnnouncementInput,
  BusBoard,
  BusDay,
  BusLine,
  BusLineInput,
  BusProvider,
  BusProviderDesk,
  GuestList,
  ActivityLine,
  AdminAction,
  AdminUser,
  AdminUserPatch,
  CarBlock,
  CarCost,
  CarCostInput,
  CarPaperwork,
  FleetOverview,
  FleetSettings,
  FuelPrice,
  GaragePlate,
  IssueStatus,
  MonthSummary,
  CarBusy,
  CarReport,
  CarReportInput,
  CarState,
  ClientSeat,
  CarUsage,
  CorporateCar,
  CorporateCarInput,
  KnownPlace,
  MapConfig,
  Passkey,
  PersonStats,
  ScreenUsage,
  Photo,
  PlaceSuggestion,
  Point,
  ProfilePatch,
  PushConfig,
  PushTestResult,
  PushPreferences,
  Ride,
  RideInput,
  RideMessage,
  RideRequest,
  RideRequestInput,
  ResetAsk,
  ResetAskStatus,
  Road,
  SeatNotice,
  Trip,
  TripInput,
  WaitingResetAsk,
} from './types'

const BASE = import.meta.env.VITE_API_URL ?? ''

/** A path the API serves, as the browser has to ask for it (an `<img src>`). */
export const apiUrl = (path: string) => `${BASE}${path}`

/** POST /api/auth/register */
export interface RegisterInput {
  username: string
  phone?: string
  first_name: string
  last_name: string
  password: string
  /** The code of the firm's join link (`/join/<code>`). */
  join_code?: string
}

/** GET /api/public/site: what this address is (backend: routers/site.py). */
export interface Site {
  kind: 'firm' | 'finder'
  slug: string
  name: string
  signup: SignupMode
  /** `https://<slug>.karpul.dev`; "" when firms have no address of their own. */
  firm_url: string
}

export type SignupMode = 'open' | 'link' | 'closed'

/** How people join, as the admin sees it. */
export interface SignupSettings {
  mode: SignupMode
  /** `/join/<code>` while sign-up is by link. */
  join_path: string | null
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/**
 * What a call fails with when no answer came back at all: offline, or a phone
 * whose radio is still waking up after the app was asleep. The browsers word it
 * each their own way ("Failed to fetch", "Load failed", "NetworkError when
 * attempting to fetch resource"), so it is replaced by this one sentence with
 * status 0, which `isNetworkError` recognises and `apiError` translates.
 */
export const NETWORK_ERROR = 'No connection to the server'

/**
 * How long a call may go unanswered before it counts as no connection. A phone
 * back from a long sleep can hand a request to a connection that died while it
 * slept, and the browser then waits a minute or more before giving up: every
 * tap looks ignored and the board never fills. Cut short, the call fails like
 * any network error, which the board retries and a tap toasts.
 */
const TIMEOUT_MS = 20_000

export function isNetworkError(e: unknown): boolean {
  return e instanceof ApiError && e.status === 0
}

export function extractDetail(body: unknown): string | null {
  if (!body || typeof body !== 'object' || !('detail' in body)) return null
  const detail = (body as { detail: unknown }).detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    // FastAPI validation errors
    return detail
      .map((d: { loc?: unknown[]; msg?: string }) => {
        const field = Array.isArray(d.loc) ? d.loc.filter((x) => x !== 'body').join('.') : ''
        const msg = (d.msg ?? '').replace(/^Value error, /, '')
        return field ? `${field}: ${msg}` : msg
      })
      .join('; ')
  }
  return null
}

/**
 * Every call carries the signed-in browser's token (lib/auth.ts); the server
 * shows nothing to a request without one. `anonymous` is for the door itself
 * (register, sign in, a reset link), which brings its own credentials.
 */
interface Opts {
  anonymous?: boolean
}

async function send(path: string, init: RequestInit = {}, opts: Opts = {}): Promise<Response> {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) }
  if (init.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json'
  const token = opts.anonymous ? '' : authToken()
  if (token) headers.Authorization = `Bearer ${token}`
  // The caller's own signal (a search typed over) still aborts as an AbortError;
  // only our timer turns into a network error.
  const controller = new AbortController()
  const outer = init.signal
  const abort = () => controller.abort()
  if (outer?.aborted) controller.abort()
  else outer?.addEventListener('abort', abort, { once: true })
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, TIMEOUT_MS)
  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, { ...init, headers, signal: controller.signal })
  } catch (e) {
    if (!timedOut && e instanceof DOMException && e.name === 'AbortError') throw e
    throw new ApiError(0, NETWORK_ERROR)
  } finally {
    clearTimeout(timer)
    outer?.removeEventListener('abort', abort)
  }
  if (!res.ok) {
    const text = await res.text()
    let body: unknown = null
    try {
      body = text ? JSON.parse(text) : null
    } catch {
      body = null
    }
    // The token we sent is dead (expired, or signed out elsewhere). Drop it so
    // the app falls back to the sign-in screen instead of failing every call.
    if (res.status === 401 && token) clearSession()
    throw new ApiError(res.status, extractDetail(body) ?? `${res.status} ${res.statusText}`)
  }
  return res
}

async function request<T>(path: string, init: RequestInit = {}, opts: Opts = {}): Promise<T> {
  const res = await send(path, init, opts)
  if (res.status === 204) return undefined as T
  const text = await res.text()
  return (text ? JSON.parse(text) : null) as T
}

/**
 * Fetch a file the API serves as an attachment (a ride's .ics, the usage
 * spreadsheet) and hand it to the browser as a download. A plain link cannot
 * do it any more: the request has to carry the token.
 */
async function download(path: string, fallbackName: string): Promise<void> {
  const res = await send(path)
  const blob = await res.blob()
  const disposition = res.headers.get('Content-Disposition') ?? ''
  const name = disposition.match(/filename="([^"]+)"/)?.[1] ?? fallbackName
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Give the browser a moment to start the download before the URL goes.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) })

export const api = {
  /** The account a donation goes to, if the server has one (backend: app/donate.py). */
  donate: () => request<DonateConfig>('/api/donate'),

  // --- places on the map (backend: app/geo.py, routers/places.py) ---

  /** Where the map's tiles come from; open, like the push config. */
  mapConfig: () => request<MapConfig>('/api/map/config', {}, { anonymous: true }),

  /** Suggestions for a place being typed, the known places first; `near` biases the search. */
  places: (q: string, lang: string, near: Point | null, signal?: AbortSignal) => {
    const params = new URLSearchParams({ q, lang })
    if (near) {
      params.set('lat', String(near.lat))
      params.set('lng', String(near.lng))
    }
    return request<PlaceSuggestion[]>(`/api/places?${params}`, { signal })
  },

  /** The places Karpul knows, for a picker's list before anything is typed. */
  savedPlaces: (signal?: AbortSignal) => request<PlaceSuggestion[]>('/api/places/saved', { signal }),

  /** A name for a pin dropped on the map. */
  placeName: (point: Point, lang: string) =>
    request<{ name: string | null }>(`/api/places/reverse?lat=${point.lat}&lng=${point.lng}&lang=${lang}`),

  /** The road through the pins, in order (404 when the server has no router). */
  road: (points: Point[], signal?: AbortSignal) =>
    request<Road>(`/api/places/road?via=${points.map((p) => `${p.lat},${p.lng}`).join(';')}`, { signal }),

  knownPlaces: () => request<KnownPlace[]>('/api/admin/places'),

  updateKnownPlace: (id: number, patch: { name?: string; point?: Point }) =>
    request<KnownPlace>(`/api/admin/places/${id}`, json('PATCH', patch)),

  deleteKnownPlace: (id: number) => request<void>(`/api/admin/places/${id}`, { method: 'DELETE' }),

  // --- accounts (backend: app/auth.py, routers/auth.py) ---

  register: (input: RegisterInput) => request<Session>('/api/auth/register', json('POST', input), { anonymous: true }),

  login: (login: string, password: string) =>
    request<Session>('/api/auth/login', json('POST', { login, password }), { anonymous: true }),

  // Passkeys (lib/passkeys.ts turns these into `navigator.credentials` calls).
  passkeys: () => request<Passkey[]>('/api/auth/passkeys'),
  passkeyOptions: <T>() => request<T>('/api/auth/passkeys/options', { method: 'POST' }),
  addPasskey: (made: { id: string; client_data: string; authenticator_data: string; public_key: string; name: string }) =>
    request<Passkey>('/api/auth/passkeys', json('POST', made)),
  removePasskey: (id: number) => request<void>(`/api/auth/passkeys/${id}`, { method: 'DELETE' }),
  passkeyLoginOptions: <T>() => request<T>('/api/auth/passkey-login/options', { method: 'POST' }, { anonymous: true }),
  passkeyLogin: (got: { id: string; client_data: string; authenticator_data: string; signature: string }) =>
    request<Session>('/api/auth/passkey-login', json('POST', got), { anonymous: true }),

  /** Tell the server to forget this browser's token. The caller clears it locally. */
  logout: () => request<void>('/api/auth/logout', { method: 'POST' }),

  /** Sign every other browser of this account out; says how many. */
  logoutOthers: () => request<{ ended: number }>('/api/auth/logout-others', { method: 'POST' }),

  me: () => request<AuthUser>('/api/auth/me'),

  /** Change your own name, phone or password; a new name follows you onto the board. */
  /** The ride you drove that was added last, or null: what a new ride's form starts from. */
  /** Your guest list, and whose lists you are on (backend: routers/guests.py). */
  guests: () => request<GuestList>('/api/guests'),
  addGuest: (id: number) => request<GuestList>(`/api/guests/${id}`, { method: 'PUT' }),
  removeGuest: (id: number) => request<GuestList>(`/api/guests/${id}`, { method: 'DELETE' }),
  addGroup: (name: string) => request<GuestList>('/api/guests/groups', json('POST', { name })),
  renameGroup: (id: number, name: string) => request<GuestList>(`/api/guests/groups/${id}`, json('PATCH', { name })),
  removeGroup: (id: number) => request<GuestList>(`/api/guests/groups/${id}`, { method: 'DELETE' }),
  addGroupMember: (group: number, id: number) => request<GuestList>(`/api/guests/groups/${group}/members/${id}`, { method: 'PUT' }),
  removeGroupMember: (group: number, id: number) => request<GuestList>(`/api/guests/groups/${group}/members/${id}`, { method: 'DELETE' }),
  lastRide: () => request<Ride | null>('/api/rides/last'),
  updateMe: (patch: ProfilePatch) => request<AuthUser>('/api/auth/me', json('PATCH', patch)),

  /** A new secret for your calendar feed; the old address stops working. */
  rotateCalendarToken: () => request<AuthUser>('/api/auth/me/calendar-token', { method: 'POST' }),

  /** Everyone who has a profile photo, by name (lib/photos.ts). */
  photos: () => request<Photo[]>('/api/avatars'),

  /** Your photo, already cropped and shrunk (lib/photos.ts `squarePhoto`); replaces any older one. */
  uploadPhoto: (image: Blob) =>
    request<Photo>('/api/auth/me/photo', { method: 'PUT', body: image, headers: { 'Content-Type': image.type || 'application/octet-stream' } }),

  removeMyPhoto: () => request<void>('/api/auth/me/photo', { method: 'DELETE' }),

  /** Whose reset link this is (404 when it has expired or was used). */
  resetInfo: (token: string) =>
    request<{ username: string; display_name: string }>(`/api/auth/reset/${encodeURIComponent(token)}`, {}, { anonymous: true }),

  /** Forgot the password: ask the admins for a new one (signed out). Keep `claim`; it is shown only now. */
  askReset: (username: string) =>
    request<ResetAsk>('/api/auth/reset-requests', json('POST', { username }), { anonymous: true }),
  /** Where that ask stands; "approved" brings the reset link's token, once. 404 once it is gone. */
  resetAskStatus: (claim: string) =>
    request<ResetAskStatus>('/api/auth/reset-requests/status', json('POST', { claim }), { anonymous: true }),
  withdrawResetAsk: (claim: string) =>
    request<void>('/api/auth/reset-requests/withdraw', json('POST', { claim }), { anonymous: true }),

  /** Set a new password with a reset link; signs this browser in. */
  resetPassword: (token: string, newPassword: string) =>
    request<Session>('/api/auth/reset', json('POST', { token, new_password: newPassword }), { anonymous: true }),

  // --- the board ---

  corporateCars: () => request<CorporateCar[]>('/api/cars/corporate'),

  /** The rides holding a shared car between two days (not the pending ones); `exclude` is the ride being edited. */
  carBusy: (carId: number, from: string, to: string, exclude: number | null, signal?: AbortSignal) =>
    request<CarBusy[]>(`/api/cars/corporate/${carId}/busy?from=${from}&to=${to}${exclude != null ? `&exclude=${exclude}` : ''}`, { signal }),

  /** Every shared car as it stands: odometer, battery, cleanliness, issues (backend: app/carstate.py). */
  carStates: () => request<CarState[]>('/api/cars/corporate/state'),

  /** Say how a shared car is, with or without a ride. */
  reportCar: (carId: number, report: CarReportInput) => request<CarReport>(`/api/cars/corporate/${carId}/reports`, json('POST', report)),

  /** Admin: put a report right (every field sent, null clears one) or take it out. */
  editCarReport: (id: number, report: CarReportInput) => request<CarReport>(`/api/cars/corporate/reports/${id}`, json('PATCH', report)),
  removeCarReport: (id: number) => request<void>(`/api/cars/corporate/reports/${id}`, { method: 'DELETE' }),

  rides: (from: string, to: string) => request<Ride[]>(`/api/rides?from=${from}&to=${to}`),

  ride: (id: number) => request<Ride>(`/api/rides/${id}`),

  createRide: (input: RideInput) => request<Ride>('/api/rides', json('POST', input)),

  updateRide: (id: number, patch: Partial<RideInput>) => request<Ride>(`/api/rides/${id}`, json('PATCH', patch)),
  /** Admin: a shared-car ride past the driver's share, let through or refused (refused: the ride goes). */
  approveRide: (id: number) => request<Ride>(`/api/rides/${id}/approve`, { method: 'POST' }),
  takeOver: (id: number) => request<Ride>(`/api/rides/${id}/takeover`, { method: 'POST' }),
  pickDriver: (id: number, driverId: number) =>
    request<Ride>(`/api/rides/${id}/driver`, json('POST', { driver_id: driverId })),
  /** The driver (or an admin) hands the ride to a passenger in it, who drives; the old driver
   *  takes that seat, or with `leave` gets out (a driver who is not going). */
  giveCar: (id: number, bookingId: number, leave = false) =>
    request<Ride>(`/api/rides/${id}/give`, json('POST', { booking_id: bookingId, leave })),
  confirmRide: (id: number) => request<Ride>(`/api/rides/${id}/confirm`, { method: 'POST' }),
  /** The mail to the office about this shared car went out; `series`: it covered the coming weeks too. */
  officeMailed: (id: number, series = false) =>
    request<Ride>(`/api/rides/${id}/office-mail`, json('POST', { series })),
  notices: () => request<SeatNotice[]>('/api/notices'),
  noticeSeen: (id: number) => request<void>(`/api/notices/${id}/seen`, { method: 'POST' }),
  /** "This is me": every ride under that account-less driver name, the one asked about first. */
  claimRide: (id: number) => request<Ride[]>(`/api/rides/${id}/claim`, { method: 'POST' }),
  declineRide: (id: number) => request<void>(`/api/rides/${id}/decline`, { method: 'POST' }),

  /** `following` also removes the later rides of the same weekly series. */
  deleteRide: (id: number, scope: 'one' | 'following' = 'one') =>
    request<void>(`/api/rides/${id}?scope=${scope}`, { method: 'DELETE' }),

  /**
   * Put `passengerName` in the car: yourself (a plain join), or someone else,
   * which the server allows the driver, and the passengers while the ride's
   * `passengers_manage` is on. Someone else is an account, by `passengerId`.
   */
  join: (rideId: number, passengerName: string, pickup = '', newStop: NewStop | null = null, passengerId: number | null = null) =>
    request<Ride>(
      `/api/rides/${rideId}/bookings`,
      json('POST', { passenger_name: passengerName, passenger_id: passengerId, pickup, new_stop: newStop }),
    ),
  /** Everyone with an account, to pick a colleague from (backend: routers/people.py). */
  /** Everyone with an account; with `q`, only those it finds (nobody under two letters). */
  people: (q?: string, signal?: AbortSignal) => request<Person[]>(q === undefined ? '/api/people' : `/api/people?q=${encodeURIComponent(q)}`, { signal }),

  /** Give a seat to a client: someone from outside the firm, by name (driver or admin). */
  addClient: (rideId: number, client: ClientSeat) => request<Ride>(`/api/rides/${rideId}/clients`, json('POST', client)),
  /** The clients' phone numbers, for whoever runs the ride; never on the board. */
  clientPhones: (rideId: number) => request<{ booking_id: number; phone: string }[]>(`/api/rides/${rideId}/clients`),

  leave: (rideId: number, bookingId: number) => request<Ride>(`/api/rides/${rideId}/bookings/${bookingId}`, { method: 'DELETE' }),
  /** Before taking someone out: does a push reach them at all (a browser with notifications on)? */
  reachable: (rideId: number, bookingId: number) =>
    request<{ push: boolean }>(`/api/rides/${rideId}/bookings/${bookingId}/reachable`),

  /** Move a passenger to another of the ride's pickup points ("" = the origin),
   * or to a new one put on the route at `newStop`. */
  movePickup: (rideId: number, bookingId: number, pickup: string, newStop: NewStop | null = null) =>
    request<Ride>(`/api/rides/${rideId}/bookings/${bookingId}`, json('PATCH', { pickup, new_stop: newStop })),

  /** Take the wheel of a shared car at `km`: the ride's driver (`bookingId` null) or a passenger; a handover while someone drives. */
  takeWheel: (rideId: number, km: number, bookingId: number | null) =>
    request<Ride>(`/api/rides/${rideId}/legs`, json('POST', { km, booking_id: bookingId })),

  /** The shared car is back, at `km`, and how it was left (its battery, whether it is clean, what is wrong). */
  bringBack: (rideId: number, km: number, report: CarReportInput = {}) =>
    request<Ride>(`/api/rides/${rideId}/legs/end`, json('POST', { km, ...report })),

  /** Take back the last odometer entry (driver or admin). */
  undoLeg: (rideId: number) => request<Ride>(`/api/rides/${rideId}/legs/last`, { method: 'DELETE' }),

  /** Queue for a seat in a full car; the first seat that frees up is yours. */
  joinWaitlist: (rideId: number, pickup = '', newStop: NewStop | null = null) =>
    request<Ride>(`/api/rides/${rideId}/waitlist`, json('POST', { pickup, new_stop: newStop })),

  leaveWaitlist: (rideId: number, entryId: number) =>
    request<Ride>(`/api/rides/${rideId}/waitlist/${entryId}`, { method: 'DELETE' }),

  messages: (rideId: number) => request<RideMessage[]>(`/api/rides/${rideId}/messages`),

  postMessage: (rideId: number, body: string) => request<RideMessage>(`/api/rides/${rideId}/messages`, json('POST', { body })),
  /** "I'm at the pickup point", and taking it back. */
  atPickup: (rideId: number, bookingId: number, here: boolean) =>
    request<Ride>(`/api/rides/${rideId}/bookings/${bookingId}/here`, { method: here ? 'POST' : 'DELETE' }),
  /** The driver's word, after the ride left, that a passenger did not turn up. */
  setNoShow: (rideId: number, bookingId: number, noShow: boolean) =>
    request<Ride>(`/api/rides/${rideId}/bookings/${bookingId}/no-show`, json('PUT', { no_show: noShow })),
  runningLate: (rideId: number, minutes: number) => request<RideMessage>(`/api/rides/${rideId}/late`, json('POST', { minutes })),

  deleteMessage: (rideId: number, messageId: number) =>
    request<void>(`/api/rides/${rideId}/messages/${messageId}`, { method: 'DELETE' }),

  /** The ride as an .ics file: downloaded, which on a phone opens the calendar. */
  downloadRideCalendar: (rideId: number) => download(`/api/rides/${rideId}/calendar.ics`, `karpul-ride-${rideId}.ics`),

  /** The subscribable calendar of everything you drive or ride in; the secret is the credential. */
  calendarFeedUrl: (token: string) => `${BASE}/api/calendar/${encodeURIComponent(token)}.ics`,

  myStats: () => request<PersonStats>('/api/stats/me'),

  // --- ride requests (backend: routers/requests.py) ---

  requests: (from: string, to: string) => request<RideRequest[]>(`/api/requests?from=${from}&to=${to}`),

  createRequest: (input: RideRequestInput) => request<RideRequest>('/api/requests', json('POST', input)),

  deleteRequest: (id: number) => request<void>(`/api/requests/${id}`, { method: 'DELETE' }),

  // --- push notifications (see backend/app/push.py) ---

  pushConfig: () => request<PushConfig>('/api/push/config'),
  /** The kinds of push this account switched off and its reminder lead (backend: app/push.py, app/reminders.py). */
  pushPreferences: () => request<PushPreferences>('/api/push/preferences'),
  setPushPreferences: (prefs: PushPreferences) => request<PushPreferences>('/api/push/preferences', json('PUT', prefs)),

  subscribePush: (subscription: PushSubscriptionJSON, locale: string) =>
    request<{ ok: boolean }>('/api/push/subscriptions', json('POST', { ...subscription, locale })),

  unsubscribePush: (endpoint: string) => request<void>('/api/push/subscriptions', json('DELETE', { endpoint })),
  /** Admins: a test notification to every browser of their own account, with each push service's answer. */
  testPush: (endpoint: string | null) => request<PushTestResult>('/api/push/test', json('POST', { endpoint })),

  // --- admin: the car pool and the people (backend: app/admin.py) ---

  /** Every car including retired ones. */
  allCorporateCars: () => request<CorporateCar[]>('/api/cars/corporate?include_inactive=true'),

  createCar: (input: CorporateCarInput) => request<CorporateCar>('/api/cars/corporate', json('POST', input)),

  updateCar: (id: number, patch: Partial<CorporateCarInput & { active: boolean }>) =>
    request<CorporateCar>(`/api/cars/corporate/${id}`, json('PATCH', patch)),

  deleteCar: (id: number) => request<void>(`/api/cars/corporate/${id}`, { method: 'DELETE' }),

  /** How the pool cars were used over the last `days` days, with the rides as history. */
  carUsage: (days: number) => request<CarUsage>(`/api/cars/corporate/usage?days=${days}`),
  screenUsage: (days: number) => request<ScreenUsage>(`/api/admin/usage?days=${days}`),

  /** The same window's company-car rides as a spreadsheet. */
  downloadCarUsage: (days: number) => download(`/api/cars/corporate/usage.csv?days=${days}`, 'karpul-company-cars.csv'),

  users: () => request<AdminUser[]>('/api/admin/users'),
  approvals: () => request<Ride[]>('/api/admin/approvals'),
  driverless: () => request<Ride[]>('/api/admin/driverless'),
  /** The "forgot password" asks waiting for an admin (Approvals). */
  resetAsks: () => request<WaitingResetAsk[]>('/api/admin/reset-requests'),
  decideResetAsk: (id: number, approve: boolean) =>
    request<void>(`/api/admin/reset-requests/${id}/${approve ? 'approve' : 'decline'}`, { method: 'POST' }),
  /** A passenger's answer to the driver's change (`Ride.proposal`). */
  answerChange: (rideId: number, agree: boolean) =>
    request<Ride>(`/api/rides/${rideId}/proposal/${agree ? 'agree' : 'decline'}`, { method: 'POST' }),
  /** A passenger suggests another departure or return time; it goes to the driver first. */
  suggestTime: (rideId: number, times: { departure_time?: string; return_time?: string }) =>
    request<Ride>(`/api/rides/${rideId}/proposal/suggest`, json('POST', times)),
  /** Whoever asked takes it back: the driver a change, a passenger a suggestion. */
  withdrawChange: (rideId: number) => request<Ride>(`/api/rides/${rideId}/proposal`, { method: 'DELETE' }),
  /** Own cars coming to the Beograd office whose plate the garage needs, waiting ones first. */
  garage: () => request<Ride[]>('/api/admin/garage'),
  /** `standing`: the garage lets the plate in for good, so its next rides are on the list already. */
  setPlateRegistered: (rideId: number, registered: boolean, standing = false) =>
    request<Ride>(`/api/admin/garage/${rideId}`, json('PUT', { registered, standing })),
  standingPlates: () => request<GaragePlate[]>('/api/admin/garage/plates'),
  removeStandingPlate: (id: number) => request<void>(`/api/admin/garage/plates/${id}`, { method: 'DELETE' }),
  activity: (filter: { kind?: string; person?: number; before?: number }) => {
    const q = new URLSearchParams()
    if (filter.kind) q.set('kind', filter.kind)
    if (filter.person) q.set('person', String(filter.person))
    if (filter.before) q.set('before', String(filter.before))
    const s = q.toString()
    return request<ActivityLine[]>(`/api/admin/activity${s ? `?${s}` : ''}`)
  },
  adminLog: (before?: number) => request<AdminAction[]>(`/api/admin/log${before ? `?before=${before}` : ''}`),

  setAdmin: (userId: number, isAdmin: boolean) => request<AdminUser>(`/api/admin/users/${userId}`, json('PATCH', { is_admin: isAdmin })),
  /** A department, someone's own share, or switching an account off (or back on). */
  updateUser: (userId: number, patch: AdminUserPatch) => request<AdminUser>(`/api/admin/users/${userId}`, json('PATCH', patch)),

  /** Who went how far in a month, with the own-car allowance (backend: fleet.month_summary). */
  monthSummary: (month: string) => request<MonthSummary>(`/api/admin/summary?month=${month}`),

  // --- the fleet (backend: routers/fleet.py) ---

  setPaperwork: (carId: number, paperwork: Partial<CarPaperwork>) =>
    request<CorporateCar>(`/api/cars/corporate/${carId}`, json('PATCH', paperwork)),
  setIssueStatus: (reportId: number, status: IssueStatus) =>
    request<CarReport>(`/api/cars/corporate/reports/${reportId}/status`, json('PUT', { status })),
  blocks: () => request<CarBlock[]>('/api/fleet/blocks'),
  addBlock: (input: { car_id: number; start_date: string; end_date: string | null; reason: string }) =>
    request<{ block: CarBlock; rides: Ride[] }>('/api/fleet/blocks', json('POST', input)),
  endBlock: (id: number, endDate: string | null) => request<CarBlock>(`/api/fleet/blocks/${id}`, json('PATCH', { end_date: endDate })),
  removeBlock: (id: number) => request<void>(`/api/fleet/blocks/${id}`, { method: 'DELETE' }),
  costs: (from: string, to: string) => request<CarCost[]>(`/api/fleet/costs?from=${from}&to=${to}`),
  addCost: (input: CarCostInput) => request<CarCost>('/api/fleet/costs', json('POST', input)),
  removeCost: (id: number) => request<void>(`/api/fleet/costs/${id}`, { method: 'DELETE' }),
  fleetOverview: (from: string, to: string) => request<FleetOverview>(`/api/fleet/overview?from=${from}&to=${to}`),
  fuelPrices: () => request<FuelPrice[]>('/api/fleet/fuel'),
  addFuelPrice: (input: { valid_from: string; diesel: number; petrol: number; source: string }) =>
    request<FuelPrice>('/api/fleet/fuel', json('POST', input)),
  removeFuelPrice: (id: number) => request<void>(`/api/fleet/fuel/${id}`, { method: 'DELETE' }),
  fleetSettings: () => request<FleetSettings>('/api/fleet/settings'),
  setFleetSettings: (settings: FleetSettings) => request<FleetSettings>('/api/fleet/settings', json('PUT', settings)),

  /** Delete an account: its coming rides, seats and requests go, its past stays. */
  deleteUser: (userId: number) => request<void>(`/api/admin/users/${userId}`, { method: 'DELETE' }),

  /** Admin: take someone's profile photo down. */
  removePhoto: (userId: number) => request<void>(`/api/admin/users/${userId}/photo`, { method: 'DELETE' }),

  /** Every ride from `from` to `to`, past ones included (the admin's table, components/RideLog.tsx). */
  rideLog: (from: string, to: string) => request<Ride[]>(`/api/admin/rides?from=${from}&to=${to}`),

  // --- the bus (backend: routers/buses.py) ---
  /** The timetable, who is on which bus from today on, and what the providers announced. */
  buses: () => request<BusBoard>('/api/buses'),
  takeBusSeat: (lineId: number, date: string) => request<BusDay>(`/api/buses/${lineId}/seats`, json('POST', { date })),
  leaveBusSeat: (lineId: number, date: string) => request<BusDay>(`/api/buses/${lineId}/seats?date=${date}`, { method: 'DELETE' }),
  // A colleague's own trip by train or bus (backend: routers/trips.py).
  addTrip: (input: TripInput) => request<Trip>('/api/buses/trips', json('POST', input)),
  updateTrip: (id: number, patch: Partial<TripInput>) => request<Trip>(`/api/buses/trips/${id}`, json('PATCH', patch)),
  deleteTrip: (id: number) => request<void>(`/api/buses/trips/${id}`, { method: 'DELETE' }),
  joinTrip: (id: number) => request<Trip>(`/api/buses/trips/${id}/mates`, { method: 'POST' }),
  leaveTrip: (id: number) => request<Trip>(`/api/buses/trips/${id}/mates`, { method: 'DELETE' }),
  /** Admins: every provider, and every line, retired ones too. */
  busAdmin: () => request<BusAdminDesk>('/api/buses/admin'),
  addBusProvider: (input: { name: string; phone: string | null }) => request<BusProvider>('/api/buses/providers', json('POST', input)),
  updateBusProvider: (id: number, patch: { name?: string; phone?: string | null }) =>
    request<BusProvider>(`/api/buses/providers/${id}`, json('PATCH', patch)),
  deleteBusProvider: (id: number) => request<void>(`/api/buses/providers/${id}`, { method: 'DELETE' }),
  /** The provider's own link, made anew; the one before stops working. */
  busProviderLink: (id: number) => request<{ path: string }>(`/api/buses/providers/${id}/link`, { method: 'POST' }),
  revokeBusProviderLink: (id: number) => request<void>(`/api/buses/providers/${id}/link`, { method: 'DELETE' }),
  addBusLine: (input: BusLineInput) => request<BusLine>('/api/buses/lines', json('POST', input)),
  updateBusLine: (id: number, patch: Partial<BusLineInput>) => request<BusLine>(`/api/buses/lines/${id}`, json('PATCH', patch)),
  deleteBusLine: (id: number) => request<void>(`/api/buses/lines/${id}`, { method: 'DELETE' }),
  /** An admin passing on what a provider said some other way. */
  announceBus: (providerId: number, input: BusAnnouncementInput) =>
    request<BusAnnouncement>('/api/buses/announcements', json('POST', { ...input, provider_id: providerId })),
  removeBusAnnouncement: (id: number) => request<void>(`/api/buses/announcements/${id}`, { method: 'DELETE' }),

  /** The provider's own page (`/bus#<key>`): no account, the link's key in a header. */
  providerDesk: (key: string) => request<BusProviderDesk>('/api/buses/provider', { headers: { 'X-Provider-Key': key } }, { anonymous: true }),
  providerAnnounce: (key: string, input: BusAnnouncementInput) =>
    request<BusAnnouncement>('/api/buses/provider/announcements', { ...json('POST', input), headers: { 'X-Provider-Key': key } }, { anonymous: true }),
  providerUnannounce: (key: string, id: number) =>
    request<void>(`/api/buses/provider/announcements/${id}`, { method: 'DELETE', headers: { 'X-Provider-Key': key } }, { anonymous: true }),

  /** A one-time link for someone who forgot their password; any older one stops working. */
  resetLink: (userId: number) =>
    request<{ path: string; expires_at: string }>(`/api/admin/users/${userId}/reset-link`, { method: 'POST' }),

  /** An account made by an admin, with the one-time link that sets its password. */
  addPerson: (input: { username: string; first_name: string; last_name: string; phone?: string }) =>
    request<{ user: AdminUser; reset: { path: string; expires_at: string } }>('/api/admin/users', json('POST', input)),

  // --- the firm's address and how people join (backend: routers/site.py, app/signup.py) ---

  site: () => request<Site>('/api/public/site', {}, { anonymous: true }),
  findFirm: (name: string) => request<{ name: string; url: string }>('/api/public/find', json('POST', { name }), { anonymous: true }),
  /** From www: a one-time code that signs this account in on its firm's own address. */
  handover: () => request<{ url: string }>('/api/auth/handover', { method: 'POST' }),
  redeemHandover: (code: string) => request<Session>('/api/auth/handover/redeem', json('POST', { code }), { anonymous: true }),
  signupSettings: () => request<SignupSettings>('/api/admin/signup'),
  setSignupMode: (mode: SignupMode) => request<SignupSettings>('/api/admin/signup', json('PUT', { mode })),
  newJoinLink: () => request<SignupSettings>('/api/admin/signup/new-link', { method: 'POST' }),
}
