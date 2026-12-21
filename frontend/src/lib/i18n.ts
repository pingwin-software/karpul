import { getLocale, useLocale, type Locale } from './locale'
import type { SupportTopic } from './support'
import type { BusKind, CostKind, DueKind, IssueStatus, PushCategory, TripMode } from './types'
import type { TourStep } from './tour'
import type { DemoKey } from './whatsNew'

/**
 * Every word the screen shows, in English and in Serbian (Latin script).
 *
 * `en` is the reference: its shape is the `Messages` type, so a key missing
 * from `sr` is a type error and nothing can ever fall back to English by
 * accident. Anything with a count or a name in it is a function, because the
 * two languages inflect differently: Serbian has three plural forms (1 vožnja,
 * 2 vožnje, 5 vožnji) and a name in a sentence would need a case ending, so
 * the Serbian sentences are built so the name can stay as typed.
 *
 * Components read it through `useT()`; non-component code (`lib/dates.ts`,
 * `lib/carModels.ts`) through `messages()`. Backend error texts are English
 * and are rendered through `apiError`, which knows the server's wordings.
 */

type PowertrainKind = 'electric' | 'hybrid' | 'diesel' | 'petrol'
type LiveStatus = 'connecting' | 'live' | 'offline'

/** One picture per guide entry; drawn by components/GuideArt.tsx. */
export type GuideArtKey =
  | 'park-flap'
  | 'card-reader'
  | 'plug-in'
  | 'card-then-unplug'
  | 'card-back'
  | 'no-start-button'
  | 'stalk'
  | 'switch-off'
  | 'regen'
  | 'touchscreen'
  | 'battery'
  | 'flap'
  | 'frunk'

/** One topic of the app's own how-to (components/HowTo.tsx); `**word**` marks a control's name. */
export interface HowToTopic {
  title: string
  steps: string[]
  /** Shown to admins only. */
  admin?: boolean
  /** Shown only to whoever has the maps (lib/places.ts `useMapsAllowed`). */
  maps?: boolean
}

export interface GuideEntry {
  art: GuideArtKey
  title: string
  body: string
}

const enPlural = (n: number, one: string, other: string) => `${n} ${n === 1 ? one : other}`

const en = {
  documentTitle: 'Karpul · community carpooling',

  common: {
    save: 'Save',
    cancel: 'Cancel',
    done: 'Done',
    delete: 'Delete',
    remove: 'Remove',
    add: 'Add',
    edit: 'Edit',
    continue: 'Continue',
    close: 'Close',
    loading: 'Loading…',
    saving: 'Saving…',
    checking: 'Checking…',
    removing: 'Removing…',
    today: 'Today',
    tomorrow: 'Tomorrow',
    open: 'Open',
    choose: 'Choose…',
    menu: 'Menu',
    language: 'Language',
    somethingWrong: 'Something went wrong',
    copy: 'Copy link',
    back: 'Back',
    clear: 'Clear',
  },

  theme: { label: 'Appearance', light: 'Light', dark: 'Dark', system: 'Auto' },

  live: {
    label: { connecting: 'Connecting', live: 'Live', offline: 'Offline' } as Record<LiveStatus, string>,
    title: {
      connecting: 'Connecting to the board…',
      live: 'Changes made by others show up here as they happen.',
      offline: 'Live updates are down; the board refreshes itself every 30 s until they are back.',
    } as Record<LiveStatus, string>,
  },

  /** The three places. `week` is a view that is gone: its name stays for the usage counts it left behind. */
  view: { label: 'View', upcoming: 'Rides', day: 'Cars', you: 'You', week: 'Week' },

  plan: {
    label: 'Day plan',
    prevDay: 'Previous day',
    nextDay: 'Next day',
    ownCars: 'Own cars on the road',
    freeAllDay: 'Free all day',
    booked: 'Taken all day',
    freeFrom: (time: string) => `Free from ${time}`,
    freeBetween: (from: string, to: string) => `Free ${from}–${to}`,
    from: (time: string) => `from ${time}`,
    /** A shared car that is out part of the day: when (and with whom, when it is one ride), then when it is free. */
    taken: (when: string) => `Taken ${when}`,
    takenBy: (when: string, who: string) => `Taken ${when} (${who})`,
    until: (time: string) => `until ${time}`,
    freeToo: (when: string) => `free ${when}`,
    you: 'You',
    pin: (time: string) => `Take it at ${time}`,
    /** On a shared car's row: the ride form on that car. */
    bookCar: 'Book',
    edit: (driver: string) => `Edit the ride of ${driver}`,
    barLabel: (driver: string, when: string, origin: string, destination: string, pax: number) =>
      `${driver}, ${when}, ${origin} to ${destination}, ${enPlural(pax, 'passenger', 'passengers')}`,
    book: (car: string, from: string, to: string) => `Book ${car}, free ${from} to ${to}`,
    pick: 'Tap a ride on the plan to open it here.',
    shape: 'Show the day as',
    clock: 'Clock',
    timeline: 'Timetable',
    map: 'Map',
    overview: 'The whole day',
  },

  /** The one way to add anything: a button, then who drives. */
  newRide: {
    button: 'New ride',
    title: 'New ride',
    shared: 'Shared car',
    sharedHint: 'You drive one of the shared cars',
    own: 'My car',
    ownHint: 'You drive, colleagues ride along',
    ask: 'I need a seat',
    askHint: 'Someone else drives',
    bus: 'Shared bus',
    busHint: 'A seat on the hired bus',
    trip: 'By train or bus',
    tripHint: 'Say when you go, colleagues come along',
  },

  /** The card on top of the list: the next ride you are part of. */
  next: {
    label: 'Next',
    youDrive: 'You drive.',
    inCar: (n: number) => (n === 0 ? 'Nobody is in yet.' : `${n} in the car.`),
    drives: (name: string) => `${name} drives.`,
    getIn: (place: string) => `You get in at ${place}.`,
    open: 'Open the ride',
  },

  sidebar: {
    cars: 'Shared cars',
    people: 'People',
    places: 'Places',
    guide: 'Shared car guide',
    closeMenu: 'Close menu',
    admin: 'Manage',
    settings: 'Settings',
    help: 'Help',
  },

  install: {
    title: 'Install Karpul',
    body: 'It opens from your home screen like any other app, full screen and offline.',
    go: 'Install',
    later: 'Not now',
    gotIt: 'Got it',
    iosShare: 'Tap Share in the browser bar',
    iosAdd: 'Choose Add to Home Screen',
    menu: 'Install the app',
    done: 'Karpul is on your home screen',
  },

  pushCard: {
    title: 'Turn on notifications',
    body: 'Hear when someone gets in your car, you lose a seat, a ride changes or it is time to leave.',
    go: 'Turn on',
    later: 'Not now',
    blocked: 'The browser blocked notifications. Allow them in the site settings.',
  },

  myRides: {
    title: 'Your rides',
    thisMonth: 'This month',
    allTime: 'All time',
    driven: 'Driven',
    ridden: 'Ridden along',
    carried: 'People carried',
    km: 'km shared',
    kmHint: 'One-way distances as the drivers entered them; a ride without one counts as 0.',
    period: 'Period',
    rank: {
      parked: 'Still in the garage',
      shotgun: 'Professional passenger',
      solo: 'Solo pilot',
      chauffeur: 'Team chauffeur',
      both: 'Part driver, part passenger',
      bus: 'A bus line of one',
    },
    quietMonth: 'A quiet month so far. The seats miss you.',
    quietAll: 'Nothing here yet. Your first ride starts the count.',
    impactNone: 'Nothing off the road yet. Every shared seat is a car left at home.',
    impactRuns: (n: number) => `Like ${n}× Belgrade to Novi Sad that nobody had to drive.`,
    impact: 'Off the road',
    carKm: 'car km saved',
    co2: 'kg CO₂ saved',
    fuel: 'litres of fuel saved',
    fuelRsd: (amount: string) => `about ${amount} at the official price`,
    impactHint: 'Each passenger is a car left at home, the trip split half and half between driver and passenger. About 0.17 kg CO₂ and 7 l per 100 km, an average car.',
    history: 'Past rides',
    noHistory: 'No past rides yet.',
    feed: 'Calendar feed',
    feedHint: 'Subscribe in your calendar app. Anyone with this address sees your rides.',
    feedNew: 'New address',
    feedNewHint: 'The old address stops working.',
    feedChanged: 'The calendar address changed. Subscribe to the new one.',
    asDriver: 'Driver',
    asPassenger: 'Passenger',
    pax: (n: number) => enPlural(n, 'passenger', 'passengers'),
    route: (origin: string, destination: string) => `${origin} to ${destination}`,
  },

  notif: {
    title: 'Notifications',
    stateOn: 'On',
    stateOff: 'Off',
    offHere: 'Notifications are off',
    enable: 'Turn on',
    disable: 'Turn off',
    push: 'Push notifications',
    on: 'On, for this browser.',
    off: 'Off.',
    kinds: 'What to tell you',
    kindsOff: 'Takes effect once notifications are on.',
    category: {
      seats: ['Seats', 'Someone gets in or out, comes along by train, or a seat frees up for you. Losing your seat always reaches you'],
      changes: ['Ride changes', 'A ride you are in moves, runs late or is removed, or you are put down to drive'],
      reminders: ['Reminders', 'Before you leave, and to note the odometer when a shared car is back'],
      messages: ['Messages', 'Someone writes in the thread of your ride'],
      requests: ['Ride requests', 'Someone asks for a ride on a road you drive, or a driver offers you the one you asked for'],
      bus: ['Shared bus', 'The company that runs it says something about a bus you take. A cancelled bus always reaches you'],
      approvals: ['Shared-car approvals', 'An ask past the share, and the answer to yours'],
      cars: ['Shared-car reports', "Someone reports a problem with a shared car, or a car's paperwork or service is due"],
    } as Record<PushCategory, [string, string]>,
    lead: 'Before you leave',
    leadChoice: (minutes: number) => `${minutes} min`,
    device: 'On this device',
    updates: 'New version notice',
    updatesHint: 'The card and the bolt when an update is ready. Off, the app updates itself the next time you open it.',
    unsupported: 'This browser cannot show push notifications. On an iPhone, install Karpul to the home screen first, then try again.',
    unavailable: 'Push is not set up on this server.',
    denied: 'The browser has blocked notifications for this site. Allow them in the site settings, then try again.',
    test: {
      title: 'Test',
      send: 'Send me a test',
      sending: 'Sending…',
      browser: 'This browser',
      permission: 'Permission',
      permissionValue: { granted: 'allowed', denied: 'blocked', default: 'not asked yet', 'n/a': 'no push here' } as Record<string, string>,
      worker: 'Service worker',
      subscribed: 'Subscribed',
      yes: 'yes',
      no: 'no',
      serverOff: 'The server has no push key, so nothing is sent.',
      none: 'No browser of yours is subscribed. Turn notifications on above, then test again.',
      thisDevice: 'this device',
      delivered: (ms: number) => `Handed over, ${ms} ms`,
      failed: (status: number) => `Refused (${status})`,
      gone: 'Gone from the push service, removed',
      error: (detail: string) => `Not reached: ${detail}`,
      notHere: 'This browser is not among them: turn notifications on above.',
      after: 'Handed over means the push service took it. Nothing on screen then means the phone held it back: check the system notification settings for Karpul or the browser.',
    },
  },

  support: {
    title: 'Contact support',
    call: 'Call',
    email: 'Email',
    stuck: 'Not working?',
    topics: {
      car: { title: 'Car issues', body: 'The car will not charge, start or open, a warning light, damage, the charging card.' },
      app: { title: 'App issues', body: 'Karpul shows something wrong, will not let you sign in or book, or crashes.' },
      org: { title: 'Organizational issues', body: 'Who may take a shared car, the rules, approvals and anything else about the arrangement.' },
    } as Record<SupportTopic, { title: string; body: string }>,
  },

  donate: {
    title: 'Support Karpul',
    hint: "Scan it with IPS skeniraj in your bank's app.",
    amount: 'Amount',
    dinars: (n: number) => `${n} RSD`,
    qrLabel: (n: number) => `IPS QR code for ${n} RSD`,
    payee: 'To',
    account: 'Account',
    copy: 'Copy the account number',
    copied: 'Copied',
  },

  carMail: {
    title: 'Let the office know',
    to: 'To',
    cc: 'Cc',
    open: 'Open in email',
    loading: 'Finding the admins…',
    alreadySent: 'I already sent it',
    sent: 'I sent it',
    notYet: 'Not yet',
    approved: (car: string, day: string) => `${car} on ${day} is approved. The office does not know yet:`,
    later: 'Until you say it went out, the ride reminds you.',
  },

  feedback: {
    title: 'Report a bug or send feedback',
    kind: 'What is it',
    bug: 'Bug',
    idea: 'Idea',
    bugLabel: 'What went wrong',
    ideaLabel: 'Your idea',
    bugPlaceholder: 'What you did, what you expected and what happened instead.',
    ideaPlaceholder: 'What would make Karpul better for you?',
    send: 'Send',
    hint: 'Opens your email app with the message ready. Your account name, the browser and the screen size go along to help find the problem.',
  },

  auth: {
    tagline: 'Rides your colleagues share, in one place.',
    signIn: 'Sign in',
    signUp: 'Create account',
    signInTab: 'Sign in',
    signUpTab: 'Register',
    login: 'Username',
    username: 'Username',
    usernameHint: 'Lowercase letters, digits, dot, dash or underscore.',
    phone: 'Mobile phone',
    phoneHint: 'Shown on the rides you drive, so your passengers can call you.',
    optional: 'optional',
    firstName: 'First name',
    lastName: 'Surname',
    password: 'Password',
    passwordHint: 'At least 8 characters.',
    repeatPassword: 'Repeat password',
    passwordMismatch: 'The two passwords are not the same.',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    submitSignIn: 'Sign in',
    submitSignUp: 'Create account',
    working: 'Just a moment…',
    switchToSignUp: 'No account yet? Register',
    switchToSignIn: 'Already registered? Sign in',
    fillIn: 'Fill in every field to continue.',
    forgot: 'Forgot your password?',
    passkey: 'Sign in with a passkey',
  },

  /** Passkeys: components/Passkeys.tsx in *Your account*, lib/passkeys.ts. */
  passkeys: {
    title: 'Passkeys',
    hint: 'Sign in with this device\'s fingerprint, face or screen lock instead of the password. The password keeps working.',
    add: 'Add a passkey on this device',
    adding: 'Waiting for the device…',
    added: 'Passkey added',
    remove: 'Remove',
    removeNamed: (name: string) => `Remove the passkey ${name}`,
    removed: 'Passkey removed',
    unnamed: 'Passkey',
    madeOn: (date: string) => `Added ${date}`,
    usedOn: (date: string) => `last used ${date}`,
    neverUsed: 'not used yet',
    exists: 'This device already has a passkey for your account.',
    unsupported: 'This browser or device cannot do passkeys.',
  },

  /** A password reset link from an admin: components/AuthGate.tsx, `reset` mode. */
  forgot: {
    title: 'Forgot your password',
    submit: 'Ask an admin for a new one',
    waiting: 'Asked. An admin will look at it soon; you can close Karpul meanwhile, this screen comes back.',
    codeLabel: (code: string) => `Your code: ${code}`,
    codeHint: 'If an admin asks, read them this code. Never give it to anyone else.',
    withdraw: 'I remembered it',
    approved: 'An admin approved it. Pick a new password.',
    declined: 'An admin declined it. Talk to them, or ask again.',
    gone: 'This ask has expired or was replaced by a newer one.',
    again: 'Ask again',
  },
  reset: {
    title: 'Set a new password',
    greeting: (name: string) => `Hi ${name}. Pick a new password; every browser signed in to your account is signed out.`,
    newPassword: 'New password',
    submit: 'Set password',
    expired: 'This link has expired or was already used. Ask an admin for a new one.',
    backToSignIn: 'Back to sign in',
  },

  /** Your coming rides with no signal: components/OfflineCard.tsx, lib/offline.ts. */
  offline: {
    title: 'No connection',
    asOf: (when: string) => `Your rides as Karpul last saw them, ${when}:`,
    none: (when: string) => `No rides of yours were coming up when Karpul last looked, ${when}.`,
    youDrive: 'You drive',
    drives: (name: string) => `${name} drives`,
    getIn: (place: string) => `You get in at ${place}`,
    withYou: (names: string) => `With you: ${names}`,
    nobodyYet: 'Nobody else in the car',
    call: (name: string) => `Call ${name}`,
    retry: 'Try again',
    more: (n: number) => `and ${n} more later`,
  },

  account: {
    title: 'Your account',
    handle: (handle: string) => `@${handle}`,
    nameSection: 'Your name',
    phoneSection: 'Mobile phone',
    passwordSection: 'Password',
    currentPassword: 'Current password',
    newPassword: 'New password',
    passwordHint: 'Changing it signs your other browsers out.',
    changePassword: 'Change password',
    saved: 'Account updated',
    signOut: 'Sign out',
    signingOut: 'Signing out…',
    memberSince: (date: string) => `With Karpul since ${date}`,
    otherBrowsers: 'Other browsers',
    signOutOthers: 'Sign out everywhere else',
    othersSignedOut: (n: number) => (n === 0 ? 'No other browser was signed in.' : `${enPlural(n, 'browser', 'browsers')} signed out.`),
    addPhoto: 'Add a photo',
    changePhoto: 'Change photo',
    removePhoto: 'Remove photo',
    photoHint: 'Everyone signed in to Karpul sees it next to your name.',
    photoUnreadable: 'That file could not be read as a picture.',
    photoSaving: 'Saving the photo…',
    usePhoto: 'Use this photo',
    cropArea: 'Photo crop. Drag or use the arrow keys to move it, + and − to zoom.',
    cropZoom: 'Zoom',
    cropHint: 'The square is what is saved; the circle is how it shows next to your name.',
  },


  detail: {
    editShort: 'Edit',
    duplicate: 'Duplicate ride',
    removeRide: 'Remove ride',
    duplicateMine: 'Duplicate as my ride',
    driver: 'Driver',
    callDriver: 'Call the driver',
    lateAsk: 'Running late?',
    lateChoice: (minutes: number) => `${minutes} min`,
    lateTell: (minutes: number) => `Tell the car you are ${minutes} min late`,
    imHere: "I'm at the pickup point",
    here: 'At the pickup point',
    notHere: 'Not there after all',
    didNotTurnUp: "Didn't turn up",
    noShow: "Didn't turn up",
    turnedUp: 'Turned up after all',
    you: 'You',
    rideOptions: 'Ride options',
    leaves: 'Leaves',
    returns: 'Returns',
    oneWay: 'One way',
    from: 'From:',
    to: 'To:',
    companyCar: 'Shared car',
    ownCar: 'Own car',
    howTo: 'How to charge and drive it',
    passengersTitle: 'Passengers in this car',
    openListTitle: 'The driver lets passengers add and remove each other',
    openList: 'Open list',
    /** A private ride's tag: only the driver's guests have it on their board at all. */
    privateRide: 'Private',
    privateTitle: "Only the driver's guests see this ride",
    nobodyRode: 'Nobody rode along.',
    noSeatsOffered: 'No passenger seats offered.',
    noPassengers: 'No passengers yet.',
    getIn: 'Get in this car',
    tapSeat: 'Tap to take a seat',
    switchTo: 'Switch to this car',
    switchHint: (first: string) => `You leave ${first}'s car for this day.`,
    share: 'Share ride',
    shareText: (driver: string, origin: string, destination: string, when: string) =>
      `${driver} drives ${origin} to ${destination}, ${when}.`,
    addToCalendar: 'Add to calendar',
    removeFollowing: 'Remove this and following rides',
    weekly: 'Weekly',
    /** A shared car past the driver's one a week: waiting for an admin, or let through. */
    awaiting: 'Awaiting approval',
    approved: 'Approved',
    approvalAsk: (driver: string) => `${driver} asks for a shared car past their one a week. Your call.`,
    needsDriver: 'Needs a driver',
    changeAsk: (driver: string) => `${driver} wants to change the ride:`,
    changeYours: 'You asked your passengers for this change:',
    changeWaiting: (names: string) => `Waiting for ${names}`,
    changeYouAgreed: 'You agreed.',
    agree: 'Agree',
    withdraw: 'Withdraw',
    noReturn: 'no return',
    suggestAsk: (name: string) => `${name} suggests another time:`,
    suggestYours: 'You suggested another time:',
    suggestWaiting: (driver: string) => `Waiting for ${driver}`,
    suggestFrom: (name: string) => `${name}'s suggestion`,
    accept: 'Accept',
    suggest: 'Suggest another time',
    suggestTitle: 'Suggest another time',
    suggestSend: 'Send to the driver',
    suggestHint: 'The driver decides; if they take it, the other passengers are asked too.',
    takeOverAsk: (driver: string) => `${driver} can't drive. Will you take the car?`,
    takeOverWait: (driver: string) => `${driver} can't drive. The passengers are asked whether one of them will.`,
    takeOver: "I'll drive",
    takeOverAdmin: (driver: string) => `${driver} can't drive and no passenger has taken the car yet.`,
    /** `day` is 'today', 'tomorrow' or a short date (lib/dates.ts fmtDeadline). */
    driverDeadline: (time: string, day: string) =>
      `If nobody takes the car by ${time} ${day === 'today' || day === 'tomorrow' ? day : `on ${day}`}, the ride is cancelled and the car is free again.`,
    pickDriver: 'Pick a driver',
    giveCar: 'Give the car to a passenger',
    giveCarAsk: 'Who takes the wheel?',
    handOverAsk: 'Not going? Give the car to a passenger, so the others still get there.',
    nobodyDrives: 'Nobody can drive: remove the ride',
    findDriver: 'Search for the driver',
    cancelDriverless: 'Cancel the ride',
    unconfirmed: 'Not confirmed',
    confirmAsk: "This ride comes from the shared car's paper log. Until you confirm it, nobody else can get in.",
    officeMailAsk: 'The office has not had the mail about this car yet.',
    officeMailAskFor: (driver: string) => `${driver} has not sent the office the mail about this car yet.`,
    officeMailWrite: 'Write the mail',
    officeMail: 'Office',
    officeMailed: (when: string) => `mailed ${when}`,
    confirmAskFor: (driver: string) => `${driver} has not confirmed this ride from the shared car's paper log. Until then nobody else can get in.`,
    unconfirmedWait: (driver: string) => `${driver} has not confirmed this ride yet. It comes from the shared car's paper log, so nobody can get in until then.`,
    confirm: 'Confirm the ride',
    coffee: 'Coffee',
    coffeePlease: (first: string) => `${first} would appreciate one`,
    coffeeYou: 'You would appreciate one',
    garage: 'Garage',
    plateOnList: 'on the list',
    addedBy: 'Added by',
    plateWaiting: 'not on the list yet',
    /** The driver is a name with no account behind it (the shared car's paper log). */
    noAccount: 'No account',
    claimAsk: (driver: string) => `Is this you? ${driver} has no account yet. Claiming it makes every ride under this name yours.`,
    claim: 'This is me',
    approve: 'Approve',
    decline: 'Decline',
    pickup: 'Pickup',
    start: 'Start',
    getsInAt: (place: string) => `Gets in at ${place}`,
    seatsFree: (n: number) => `${enPlural(n, 'seat', 'seats')} free`,
    getInHere: (names: string[]) => `Getting in here: ${names.join(', ')}`,
    whereGetIn: 'Where do you get in?',
    changePickup: 'Change pickup',
    elsewhere: 'Somewhere else…',
    newPlace: 'new pickup point',
    newPickup: 'New pickup point',
    newPickupPlaceholder: 'e.g. Futog, the bus stop',
    whereOnRoute: 'Where on the way',
    slotFirst: (place: string) => `Before ${place}`,
    slotBetween: (from: string, to: string) => `${from} → ${to}`,
    beforeStart: 'Before the start',
    backAt: (time: string) => `Back ${time}`,
    addStop: 'Add a pickup point',
    routeTitle: 'Route',
    editRoute: 'Edit the route',
    routeStart: 'Start',
    routeStop: 'Pickup point',
    routeEnd: 'Destination',
    gettingInHere: (names: string[]) => `Getting in here: ${names.join(', ')}`,
    removeNamed: (place: string) => `Remove ${place}`,
    toStart: (names: string[]) => `${names.join(', ')} will get in at the start instead.`,
    saveRoute: 'Save route',
    routeFull: 'The route has as many pickup points as it can take.',
    alreadyOnRoute: (place: string) => `${place} is already on the route.`,
    chipIn: (amount: string) => `${amount} per seat`,
    distance: (km: number) => `${km} km one way`,
    removeName: (name: string) => `Remove ${name}`,
    leave: 'Leave',
    addColleague: 'Add a colleague',
    findColleague: 'Search colleagues',
    moreColleagues: (n: number) => (n === 1 ? '1 more, type to narrow it down' : `${n} more, type to narrow it down`),
    full: 'This car is full.',
    waitFor: 'Wait for a seat',
    waitHint: 'The first seat that frees up is yours, with a notification.',
    inLine: (n: number) => (n === 1 ? "You're first in line for a seat." : `You're number ${n} in line for a seat.`),
    stopWaiting: 'Stop waiting',
    waitingTitle: 'Waiting for a seat',
    removeFromLine: (name: string) => `Take ${name} off the waiting list`,
  },

  /** A ride's thread: components/RideThread.tsx. */
  thread: {
    title: 'Messages',
    show: (n: number) => (n === 0 ? 'Write to the car' : `Messages (${n})`),
    hide: 'Hide messages',
    empty: 'A late start, a detour, a question before getting in: write it here.',
    placeholder: 'Write a message',
    send: 'Send',
    remove: 'Remove message',
    late: (minutes: number) => `Running ${minutes} min late`,
    removed: (name: string) => `Took ${name} out of the car`,
  },

  /** Asking for a ride nobody offers yet: components/RequestForm.tsx and RequestList.tsx. */
  requests: {
    title: 'Looking for a ride',
    ask: 'Ask for a ride',
    formTitle: 'Ask for a ride',
    day: 'Day',
    around: 'Around',
    from: 'From',
    to: 'To',
    note: 'Note',
    notePlaceholder: 'e.g. any time before 9',
    submit: 'Ask',
    offer: 'Offer a ride',
    withdraw: 'Withdraw',
    aroundTime: (time: string) => `around ${time}`,
    yours: 'Your request',
    answering: (name: string) => `Offering a ride to ${name}`,
    answeringHint: 'They get a seat in this ride and a notification.',
  },

  form: {
    returnAfter: 'Return time must be after departure time',
    editTitle: 'Edit ride',
    addTitle: 'Add ride',
    saveChanges: 'Save changes',
    driver: 'Driver',
    drivenBy: 'Drives it',
    pickDriver: (name: string) => `Driver: ${name}. Choose someone else`,
    pickDriverTitle: 'Who drives',
    searchPeople: 'Search people',
    noPeople: 'Nobody by that name.',
    /** The two depths of the form: the short one and the one with everything. */
    detailLevel: 'Level of detail',
    simple: 'Simple',
    advanced: 'Advanced',
    /** The foot of the simple form, naming what it is carrying out of sight. */
    alsoSet: (what: string) => `Also set: ${what}`,
    sumRepeat: 'repeats weekly',
    sumStops: (n: number) => enPlural(n, 'pickup point', 'pickup points'),
    sumManage: 'passengers manage the list',
    sumNoNewStops: 'no new pickup points',
    sumDistance: 'distance',
    sumChipIn: 'chip in',
    sumCoffee: 'coffee',
    sumNotes: 'a note',
    sumName: 'a name',
    sumPrivate: 'private',
    /** What the driver calls the ride: its title, and the name of its link. */
    name: 'Name',
    namePlaceholder: 'e.g. Team offsite',
    private: 'Private ride',
    privateHint: (guests: number) =>
      guests === 0
        ? 'Your guest list is empty, so nobody sees this ride but the people you put in yourself.'
        : `Only the ${enPlural(guests, 'person', 'people')} on your guest list see it and can get in.`,
    privateHintFor: (driver: string) => `Only people on the guest list of ${driver} see it and can get in.`,
    car: 'Car',
    companyCar: 'Shared car',
    myOwnCar: 'My own car',
    whichCar: 'Which shared car',
    carHint: (plate: string, seats: number) => `${plate} · ${enPlural(seats, 'seat', 'seats')}`,
    yourCar: 'Your car',
    carPlaceholder: 'e.g. grey Octavia',
    plate: 'Licence plate',
    platePlaceholder: 'e.g. NS 123-AB',
    plateHint: 'For the Beograd office garage: an admin puts it on the list of cars let in.',
    seats: 'Passenger seats',
    fewer: 'Fewer seats',
    more: 'More seats',
    alreadyBooked: (n: number) => `${n} already booked, so it can't go lower.`,
    passengersMay: 'Passengers',
    canManage: 'Can add and remove each other',
    canAddStops: 'Can add their own pickup points',
    manageOn: 'Anyone in the car can put a colleague in or take one out. You can still do both.',
    manageOff: 'Only you can put others in or take them out. Anyone can still get in or leave on their own.',
    /** The same two, for an admin on someone else's ride: it is the driver's list, not theirs. */
    manageOnFor: (driver: string) => `Anyone in the car can put a colleague in or take one out. ${driver} can still do both.`,
    manageOffFor: (driver: string) => `Only ${driver} (and an admin) can put others in or take them out. Anyone can still get in or leave on their own.`,
    when: 'When',
    departs: 'Departs',
    day: 'Day',
    departureTime: 'Departure time',
    returns: 'Returns',
    oneWay: 'One way',
    returnDay: 'Return day (same day)',
    returnTime: 'Return time',
    route: 'Route',
    from: 'From',
    to: 'To',
    stopTag: 'Stop',
    pickup: 'Pickup location',
    pickupPlaceholder: 'e.g. Main St. Parking',
    dropoff: 'Drop-off location',
    dropoffPlaceholder: 'e.g. Office',
    notes: 'Notes',
    optional: '(optional)',
    notesPlaceholder: 'Meeting point, detours, luggage…',
    repeatWeekly: 'Repeat every week',
    /** Under the "one a week" refusal: add it anyway, for an admin to approve. */
    askApproval: 'Ask an admin to approve it',
    askApprovalHint: 'The ride is added as waiting. The admins are told and can let it through.',
    repeatUntil: 'Until',
    repeatCount: (n: number) => `${enPlural(n, 'ride', 'rides')}, one a week, same weekday.`,
    repeatMax: 'Up to 26 weeks ahead.',
    stops: 'Extra pickup points',
    addStop: 'Add a pickup point',
    addStopBefore: 'Add a pickup point before the start',
    beforeTag: 'First',
    stopPlaceholder: 'e.g. Liman bus stop',
    removeStop: 'Remove this pickup point',
    distance: 'Distance',
    distanceHint: 'One way, for the "km shared" figures.',
    chipIn: 'Chip in',
    chipInPlaceholder: 'e.g. 300 din',
    chipInHint: 'Per seat, and only the agreement: nothing is charged here. Both optional.',
    coffee: "I'd appreciate a coffee",
    coffeeOn: 'Your passengers will get the hint.',
    /** Pre-filled destination on the very first ride in this browser. */
    defaultDestination: 'Office',
    /** The road between the offices is a known length (lib/offices.ts). */
    knownRoad: (km: number) => `${km} km, the road between the offices. Filled in for you.`,
    consentHint: 'Changing the day, the times, the start or the destination waits for your passengers to agree.',
    roadKm: (km: string) => `${km} km by road between the pins. Filled in for you.`,
    /** A one-way ride: offer its mirror image. */
    wayBack: 'Add the way back too',
    wayBackHint: 'A second one-way ride with the route reversed.',
    fromLast: 'Start from my last ride',
    fromLastHint: (from: string, to: string, time: string) => `${from} to ${to} at ${time}. Remembered for your next rides too.`,
    wayBackDay: 'Day back',
    wayBackLeaves: 'Leaves at',
  },

  admin: {
    title: 'Shared cars',
    seats: (n: number) => enPlural(n, 'seat', 'seats'),
    retired: 'Retired',
    optionsFor: (name: string) => `Options for ${name}`,
    retire: 'Retire',
    restore: 'Restore',
    addCar: 'Add car',
    addCompanyCar: 'Add shared car',
    name: 'Name',
    namePlaceholder: 'e.g. Skoda Octavia',
    plate: 'Plate',
    platePlaceholder: 'FIRM-004',
    home: 'Departs from',
    homePlaceholder: 'e.g. Novi Sad office',
  },

  usage: {
    tab: 'Usage',
    carsTab: 'Cars',
    window: (days: number) => (days === 365 ? 'Last year' : `Last ${days} days`),
    ridesLabel: 'Rides',
    daysOut: 'Days out',
    useRate: 'Use rate',
    useRateHint: (days: number) => `Days the car went out, over the ${days} working days in this window and any weekend day it went out.`,
    poolRate: 'Pool use',
    hoursOut: 'Hours out',
    km: 'km',
    team: 'The team, all cars',
    screens: 'What gets opened',
    screenView: (name: string) => `${name} view`,
    screenPlan: (name: string) => `Day plan as ${name.toLowerCase()}`,
    screensHint: 'Counted with no names on them: only the day, the screen and how often.',
    noScreens: 'Nothing counted in this window yet.',
    opened: (n: number, days: number) => `${n}× on ${enPlural(days, 'day', 'days')}`,
    seatsFilled: 'Seats filled',
    carKm: 'Car km saved',
    co2: 'kg CO₂ saved',
    fuel: 'Litres saved',
    heatmap: 'Heatmap',
    byDay: 'By day',
    byHour: 'By hour',
    less: 'Less',
    more: 'More',
    dayCell: (day: string, hours: string) => (hours === '0' ? `${day}: not out` : `${day}: ${hours} h out`),
    hourCell: (weekday: string, hour: string, n: number, of: number) => `${weekday} ${hour}:00: out on ${n} of ${of}`,
    dayHeatLabel: (car: string, n: number) => `${car}: out on ${enPlural(n, 'day', 'days')}`,
    hourHeatLabel: (car: string) => `${car}: when in the week it is out`,
    summary: (rides: number, daysOut: number, drivers: number, km: number, ahead: number) =>
      [enPlural(rides, 'ride', 'rides'), `${enPlural(daysOut, 'day', 'days')} out`, enPlural(drivers, 'driver', 'drivers'), `${km} km`, ahead ? `${ahead} booked ahead` : null]
        .filter(Boolean)
        .join(' · '),
    noUsage: 'No shared-car rides in this window.',
    retired: 'Retired',
    download: 'Download as a spreadsheet',
  },

  /** The fleet manager's tabs of Shared cars: components/FleetUpkeep.tsx, FleetCosts.tsx, ShareRules.tsx. */
  fleet: {
    upkeepTab: 'Upkeep',
    costsTab: 'Costs',
    noCars: 'No shared cars in the pool.',
    paperwork: 'Dates',
    nothingDue: 'Nothing due in the next 30 days.',
    dueKind: { registration: 'Registration', insurance: 'Insurance', service: 'Service', tyres: 'Tyres' } as Record<DueKind, string>,
    tyres: { summer: 'Summer', winter: 'Winter', all_season: 'All-season' } as Record<'summer' | 'winter' | 'all_season', string>,
    notSaid: 'Not said',
    tyresNow: 'Summer tyres in the winter season',
    tyresSoon: (days: number) => `Winter tyres from 1 November, in ${enPlural(days, 'day', 'days')}`,
    overdueDays: (n: number) => `${enPlural(n, 'day', 'days')} overdue`,
    today: 'today',
    inDays: (n: number) => `in ${enPlural(n, 'day', 'days')}`,
    overdueKm: (km: number) => `${km.toLocaleString('en')} km overdue`,
    inKm: (km: number) => `in ${km.toLocaleString('en')} km`,
    fromOn: (date: string) => `from ${date}, until further notice`,
    outOfService: 'Out of service',
    inService: 'In service.',
    backInService: (car: string) => `${car} is back in service`,
    backToday: 'Back in service',
    cancelBlock: 'Cancel',
    blocked: (car: string) => `${car} is out of service on those days`,
    blockedWithRides: (car: string, n: number) => `${car} is out of service. ${enPlural(n, 'ride is', 'rides are')} booked in it then; the drivers were told`,
    takeOut: 'Take out of service',
    setDate: 'Set a day',
    clear: (label: string) => `Clear ${label.toLowerCase()}`,
    registrationUntil: 'Registered until',
    insuranceUntil: 'Insured until',
    serviceOn: 'Next service by',
    serviceKm: 'Next service at (km)',
    saved: 'Saved',
    firstDay: 'First day',
    lastDay: 'Last day',
    untilNotice: 'No last day: until you put it back in service.',
    reason: 'Why',
    reasonPlaceholder: 'e.g. Service at the dealer',
    fuelPrice: 'Official fuel price',
    diesel: 'Evrodizel',
    petrol: 'BMB 95',
    perLitre: 'dinars a litre',
    validFrom: (date: string) => `From ${date}`,
    noPrice: 'No price yet.',
    newPrice: "Add this week's price",
    window: 'Window',
    perCar: 'Per car',
    col: { car: 'Car', total: 'Spent', km: 'Driven (km)', perKm: 'A km', unlogged: 'Not logged (km)' },
    costAdded: 'Cost added',
    addCost: 'Add a cost',
    noCosts: 'No costs in this window.',
    kind: { fuel: 'Fuel', charging: 'Charging', toll: 'Toll', parking: 'Parking', wash: 'Wash', service: 'Service', other: 'Other' } as Record<CostKind, string>,
    removeCost: 'Remove the cost',
    from: 'From',
    source: 'Source',
    day: 'Day',
    what: 'What',
    litres: 'Litres',
    amount: 'Amount (din)',
    atOfficial: (fuel: string, price: string) => `At the official price of ${fuel}, ${price} a litre. Type the receipt's amount if it differs.`,
    note: 'Note',
    rules: 'The shared-car share',
    perWeek: 'Rides a week',
    perDay: 'Rides a day',
    maxHours: 'Hours in a row',
    rulesHint: 'Past these, a ride needs an approval. Someone can have their own week under People.',
    rulesSaved: 'The share is changed',
  },

  /** All rides → Month: components/MonthSummary.tsx, backend fleet.month_summary. */
  summary: {
    tab: 'Month',
    month: 'Month',
    prev: 'Previous month',
    next: 'Next month',
    fuel: 'Allowance fuel',
    cap: 'Tax-free a month (din)',
    rule: (pct: number, fuel: string, price: string) => `Own car allowance: ${pct} % of a litre of ${fuel} (${price} din) for every km, at each day's official price.`,
    noPrice: 'No fuel price is known, so there is no allowance.',
    empty: 'No rides this month.',
    col: {
      name: 'Name',
      department: 'Department',
      sharedRides: 'Shared-car rides',
      sharedKm: 'Shared car km',
      ownRides: 'Own-car rides',
      ownKm: 'Own car km',
      passengerRides: 'Rides along',
      passengerKm: 'km along',
      allowance: 'Allowance',
    },
    noDepartment: 'No department',
    overCap: (cap: string) => `over ${cap}`,
  },

  /** The admin's list of accounts: components/PeopleAdmin.tsx. */
  site: {
    findTitle: 'Which Karpul?',
    firm: 'Your firm',
    firmPlaceholder: 'Its name or address',
    open: 'Open',
    opening: 'Opening your Karpul…',
    newHereClosed: 'New here? Ask an admin to add you.',
    newHereLink: 'New here? Ask an admin for the join link.',
  },
  people: {
    joining: 'Who can join',
    joinOpen: 'Anyone with the address',
    joinLink: 'Anyone with the join link',
    joinClosed: 'Only people an admin adds',
    joinLinkLabel: 'Join link',
    newJoinLink: 'New link',
    newJoinLinkHint: 'A new link stops the old one at once.',
    addPerson: 'Add a person',
    added: (name: string) => `${name} added`,
    passwordLinkFor: (name: string) => `Link for ${name} to set a password`,
    title: 'People',
    count: (n: number) => enPlural(n, 'account', 'accounts'),
    search: 'Search people',
    admin: 'Admin',
    adminByConfigHint: 'Set on the server (KARPUL_ADMINS); it can only be changed there.',
    makeAdmin: 'Make admin',
    removeAdmin: 'Remove admin',
    resetLink: 'Password reset link',
    resetLinkFor: (name: string) => `Reset link for ${name}`,
    resetLinkHint: (date: string) => `One use, until ${date}. Send it to them yourself; it is shown only now, and any older link stops working.`,
    optionsFor: (name: string) => `Options for ${name}`,
    you: 'You',
    deleteAccount: 'Delete account',
    removePhoto: 'Remove photo',
    deleteTitle: (name: string) => `Delete ${name}'s account?`,
    deleteBody:
      'Their coming rides are cancelled (the passengers are told), their seats go to whoever is waiting, and their requests are withdrawn. Past rides keep their name. This cannot be undone.',
    details: 'Department and share',
    department: 'Department',
    departmentPlaceholder: 'e.g. Sales',
    share: 'Shared-car rides a week',
    officeShare: "The office's share",
    ownShare: (n: number) => (n === 0 ? 'No shared cars without approval' : `${enPlural(n, 'shared-car ride', 'shared-car rides')} a week`),
    saved: (name: string) => `${name}: saved`,
    switchOff: 'Switch off',
    switchOn: 'Switch back on',
    switchedOff: 'Switched off',
    switchOffTitle: (name: string) => `Switch ${name}'s account off?`,
    switchOffBody:
      'For someone who left. They are signed out everywhere and cannot sign in, and nobody can add them to a car. Their coming rides are cancelled (the passengers are told) and their seats go to whoever is waiting. Past rides stay theirs. You can switch it back on.',
    switchedOffDone: (name: string) => `${name} is switched off`,
    switchedOn: (name: string) => `${name} is switched back on`,
  },

  /** The shared-car rides waiting for an admin: components/Approvals.tsx. */
  approvals: {
    title: 'Approvals',
    empty: 'Nothing waiting.',
    count: (n: number) => `${n} waiting`,
    open: 'Open the ride',
    resetsTitle: 'Forgotten passwords',
    ridesTitle: 'Shared cars',
    driverlessTitle: 'Needs a driver',
    driverlessUntil: (time: string, day: string) =>
      `Off at ${time} ${day === 'today' || day === 'tomorrow' ? day : `on ${day}`} unless someone drives`,
    resetCode: (code: string) => `Code ${code}`,
    resetHint: 'Call them and check the code on their screen first: approving lets whoever asked set a new password.',
  },

  /** Own cars coming to the Beograd office whose plate the garage needs: components/GarageList.tsx. */
  garage: {
    title: 'Garage list',
    empty: 'No plates to add.',
    count: (n: number) => `${n} to add`,
    open: 'Open the ride',
    markDone: 'Mark as added',
    undo: 'Not added after all',
    onList: 'On the list',
    forGood: 'Let in for good',
    standing: 'Let in for good',
    forgetPlate: (plate: string) => `${plate} is no longer let in for good`,
  },

  /** The admin's log: components/AdminLog.tsx, backend app/audit.py. */
  adminLog: {
    title: 'Admin log',
    empty: 'Nothing yet.',
    older: 'Show older',
    openRide: 'Open the ride',
    yes: 'yes',
    no: 'no',
    none: 'nothing',
    line: (action: string, admin: string, subject: string): string => {
      switch (action) {
        case 'ride_added':
          return `${admin} added a ride for ${subject}`
        case 'ride_edited':
          return `${admin} edited a ride of ${subject}`
        case 'ride_removed':
          return `${admin} removed a ride of ${subject}`
        case 'ride_approved':
          return `${admin} approved a shared-car ride of ${subject}`
        case 'ride_declined':
          return `${admin} declined a shared-car ride of ${subject}`
        case 'ride_confirmed':
          return `${admin} confirmed a ride from the paper log for ${subject}`
        case 'driver_picked':
          return `${admin} picked ${subject} to drive a shared car whose driver cancelled`
        case 'car_given':
          return `${admin} gave a ride's car to ${subject}, a passenger in it`
        case 'seat_added':
          return `${admin} put someone in the car of ${subject}`
        case 'seat_removed':
          return `${admin} took someone out of the car of ${subject}`
        case 'seat_no_show':
          return `${admin} changed who turned up in the car of ${subject}`
        case 'car_added':
          return `${admin} added the shared car ${subject}`
        case 'car_edited':
          return `${admin} changed the shared car ${subject}`
        case 'car_removed':
          return `${admin} deleted the shared car ${subject}`
        case 'car_report_edited':
          return `${admin} put right a report on ${subject}`
        case 'car_report_removed':
          return `${admin} removed a report on ${subject}`
        case 'admin_granted':
          return `${admin} made ${subject} an admin`
        case 'admin_revoked':
          return `${admin} took the admin role from ${subject}`
        case 'reset_link':
          return `${admin} made a password reset link for ${subject}`
        case 'add_person':
          return `${admin} added ${subject}`
        case 'signup_mode':
          return `${admin} set sign-up to ${subject === 'open' ? 'open' : subject === 'link' ? 'by link' : 'closed'}`
        case 'join_link':
          return `${admin} made a new join link`
        case 'reset_approved':
          return `${admin} approved a new password for ${subject}`
        case 'reset_declined':
          return `${admin} declined a new password for ${subject}`
        case 'account_deleted':
          return `${admin} deleted the account of ${subject}`
        case 'photo_removed':
          return `${admin} removed the photo of ${subject}`
        case 'place_moved':
          return `${admin} changed the place ${subject}`
        case 'place_removed':
          return `${admin} forgot the place ${subject}`
        case 'plate_registered':
          return `${admin} put the car of ${subject} on the garage list`
        case 'plate_unregistered':
          return `${admin} took the car of ${subject} off the garage list`
        case 'account_edited':
          return `${admin} changed the account of ${subject}`
        case 'account_disabled':
          return `${admin} switched off the account of ${subject}`
        case 'account_enabled':
          return `${admin} switched the account of ${subject} back on`
        case 'plate_standing':
          return `${admin} let the car of ${subject} into the garage for good`
        case 'plate_standing_removed':
          return `${admin} no longer lets the car of ${subject} into the garage for good`
        case 'issue_status':
          return `${admin} updated a problem with ${subject}`
        case 'car_blocked':
          return `${admin} took ${subject} out of service`
        case 'car_block_changed':
          return `${admin} changed when ${subject} is out of service`
        case 'car_unblocked':
          return `${admin} put ${subject} back in service`
        case 'cost_added':
          return `${admin} added a cost for ${subject}`
        case 'cost_removed':
          return `${admin} removed a cost for ${subject}`
        case 'fuel_price_added':
          return `${admin} added the fuel price from ${subject}`
        case 'fuel_price_removed':
          return `${admin} removed the fuel price from ${subject}`
        case 'bus_provider_added':
          return `${admin} added the bus provider ${subject}`
        case 'bus_provider_edited':
          return `${admin} edited the bus provider ${subject}`
        case 'bus_provider_removed':
          return `${admin} removed the bus provider ${subject}`
        case 'bus_link_issued':
          return `${admin} made a new link for the bus provider ${subject}`
        case 'bus_link_revoked':
          return `${admin} turned off the link of the bus provider ${subject}`
        case 'bus_line_added':
          return `${admin} added the bus line ${subject}`
        case 'bus_line_edited':
          return `${admin} edited the bus line ${subject}`
        case 'bus_line_removed':
          return `${admin} removed the bus line ${subject}`
        case 'bus_announced':
          return `${admin} posted a bus announcement for ${subject}`
        case 'bus_announcement_removed':
          return `${admin} took back a bus announcement of ${subject}`
        case 'settings_changed':
          return `${admin} changed the shared-car share or the allowance`
        default:
          return `${admin}: ${action} ${subject}`
      }
    },
    fields: {
      ride_date: 'Day',
      departure_time: 'Leaves',
      return_time: 'Back',
      origin: 'From',
      destination: 'To',
      stops: 'Stops',
      stops_before: 'Stops before the start',
      seats: 'Seats',
      car_type: 'Car',
      car_name: 'Car',
      notes: 'Note',
      passengers_manage: 'Passengers manage seats',
      passengers_add_stops: 'Passengers add pickup points',
      coffee_please: 'Coffee welcome',
      is_private: 'Private',
      distance_km: 'Distance (km)',
      chip_in: 'Chip in',
      passenger: 'Passenger',
      weeks: 'Weeks',
      name: 'Name',
      plate: 'Plate',
      passenger_seats: 'Passenger seats',
      active: 'In the pool',
      home: 'Departs from',
      pins: 'Pins moved',
      home_pin: 'Pin of where it departs from',
      pin: 'Pin moved',
      rides: 'Coming rides moved with it',
      odometer_km: 'Odometer (km)',
      soc: 'Battery (%)',
      clean: 'Clean',
      issues: 'Wrong with it',
      department: 'Department',
      shared_per_week: 'Own shared-car rides a week',
      registration_until: 'Registered until',
      insurance_until: 'Insured until',
      service_due_on: 'Next service by',
      service_due_km: 'Next service at (km)',
      tyres: 'Tyres',
      issue_status: 'Problem',
      days: 'Days',
      reason: 'Why',
      kind: 'What',
      amount: 'Amount (din)',
      day: 'Day',
      diesel: 'Evrodizel',
      petrol: 'BMB 95',
      share_per_week: 'Shared-car rides a week',
      share_per_day: 'Shared-car rides a day',
      share_max_hours: 'Hours in a row',
      allowance_fuel: 'Allowance fuel',
      allowance_cap: 'Tax-free a month',
      arrival_time: 'Arrives',
      phone: 'Phone',
      note: 'Note',
      provider_id: 'Provider',
    } as Record<string, string>,
  },

  /** The admin's table of every ride: components/RideLog.tsx. */
  rideLog: {
    title: 'All rides',
    upcoming: 'Upcoming',
    past: 'Past',
    from: 'From',
    to: 'To',
    kind: 'Cars',
    kindAll: 'All cars',
    kindCorporate: 'Shared cars',
    kindOwn: 'Own cars',
    search: 'Search driver, passenger, place or car',
    col: {
      date: 'Date',
      departs: 'Leaves',
      back: 'Back',
      driver: 'Driver',
      phone: 'Driver phone',
      car: 'Car',
      type: 'Type',
      from: 'From',
      stops: 'Stops',
      to: 'To',
      seats: 'Seats',
      taken: 'Taken',
      passengers: 'Passengers',
      waiting: 'Waiting',
      km: 'km',
      chipIn: 'Chip in',
      note: 'Note',
      odometer: 'Odometer',
      odoStart: 'Odometer out',
      odoEnd: 'Odometer back',
      driven: 'Driven (km)',
      gap: 'Not logged before (km)',
      atWheel: 'At the wheel',
      addedBy: 'Added by',
      officeMail: 'Office mailed',
    },
    company: 'Company',
    own: 'Own',
    oneWay: 'one way',
    booked: 'as booked',
    addedBy: (admin: string) => `added by ${admin}`,
    mailed: (when: string) => `office mailed ${when}`,
    notMailed: 'office not mailed',
    none: 'No rides between these dates.',
    noMatch: 'No ride matches the filters.',
    totals: (rides: number, pax: number, km: number, driven: number) =>
      `${enPlural(rides, 'ride', 'rides')} · ${enPlural(pax, 'passenger', 'passengers')} · ${km.toLocaleString('en')} km` +
      (driven > 0 ? ` · ${driven.toLocaleString('en')} km driven in shared cars` : ''),
    sortBy: (column: string) => `Sort by ${column}`,
    download: 'Download as a spreadsheet',
    ridesTab: 'Rides',
    gapHint: "Between the car's last return and this pickup reading",
    gapMore: (km: string) => `${km} km not logged before`,
    gapBack: (km: string) => `reading ${km} km lower than the last return`,
  },

  odo: {
    title: 'Kilometres',
    reading: 'Odometer (km)',
    atWheel: 'At the wheel',
    handOverTo: 'Who takes the wheel',
    noteStart: 'Note the start',
    handOver: 'Hand over',
    back: 'Car is back',
    undo: 'Undo the last entry',
    driving: 'driving',
    total: (km: string) => `${km} km driven`,
    hint: 'Note the odometer when you take the car, at every change of driver and when it is back.',
    notNoted: 'Not noted yet.',
    tooLow: (km: string) => `The odometer read ${km} km before this.`,
    /** Bringing the car back: how it was left. */
    howLeft: 'How you leave it',
    soc: 'Battery (%)',
    cleanness: 'Clean?',
    clean: 'Clean',
    dirty: 'Needs a wash',
    notChecked: 'Not checked',
    issues: 'Anything wrong?',
    issuesPlaceholder: 'e.g. warning light, scratch on the left door',
  },

  /** The state of each shared car: components/CarStatus.tsx (backend: app/carstate.py). */
  carState: {
    issueStatus: { '': 'Open', seen: 'Seen by an admin', garage: 'Being repaired' } as Record<IssueStatus, string>,
    statusLabel: 'Status',
    statusSaved: 'Status saved',
    takeOut: 'Take out of service',
    outNow: 'Out of service',
    outSoon: 'Out of service soon:',
    whereOut: (place: string, driver: string, until: string | null) => `On the road to ${place} with ${driver}` + (until ? `, back by ${until}` : ''),
    whereParked: (place: string) => `In ${place}`,
    whereHome: (place: string) => `In ${place}, where it is kept`,
    whereUnknown: 'Where it is is not known yet',
    whereSince: (when: string, driver: string) => `Since ${when}, after ${driver}'s ride; worked out from the rides`,
    whereGuess: 'Worked out from the rides',
    odometer: 'Odometer',
    battery: 'Battery',
    cleanTitle: 'Clean',
    unknown: 'Not known',
    km: (km: string) => `${km} km`,
    pct: (n: number) => `${n} %`,
    about: (text: string) => `about ${text}`,
    estimated: 'Guessed from the rides since the last reading.',
    cleanYes: 'Clean',
    cleanNo: 'Needs a wash',
    issues: 'Reported',
    noIssues: 'Nothing wrong reported.',
    noted: (name: string, when: string) => `${name}, ${when}`,
    report: 'Report on this car',
    reportTitle: (car: string) => `Report on ${car}`,
    reportSent: 'Noted. Thanks.',
    odometerField: 'Odometer (km)',
    noCars: 'No shared cars.',
    recent: 'Recent reports',
    fromRide: 'with the return',
    nothingSaid: 'Say at least one thing.',
    fixed: 'Mark as fixed',
    fixedSent: 'Marked as fixed.',
    editReport: 'Edit',
    removeReport: 'Remove',
    reportOptions: (name: string) => `Options for the report of ${name}`,
    reportSaved: 'Report updated.',
    removeTitle: 'Remove this report?',
    removeBody: (name: string, when: string) => `The report of ${name} from ${when} goes. The car's status falls back on the one before it.`,
    reportRemoved: 'Report removed.',
    /** The report sheet (components/CarReportSheet.tsx). */
    editTitle: 'Edit the report',
    send: 'Send report',
    lastRead: (km: string) => `Last read: ${km}`,
    addKm: (n: number) => `Add ${n} km`,
    addTrip: (km: string, from: string, to: string) => `Add ${km} km, ${from} to ${to}`,
    drivenSince: (km: string) => `${km} km driven since`,
    thereAndBack: 'there and back',
    typeSoc: 'Type the battery %',
    thisRide: (km: string) => `${km} km, this ride`,
    clearField: (field: string) => `Clear ${field.toLowerCase()}`,
    notRead: 'Not read',
    range: (km: number) => `about ${km} km of range`,
    lastSoc: (n: number) => `last ${n} %`,
    quickIssues: ['Warning light', 'Scratch or dent', 'Low tyre', 'Charging cable missing', 'Something left inside'],
    readingsHint: 'A changed reading is saved as a report in your name.',
  },

  upcoming: {
    label: 'Next sessions',
    meta: (rides: number, free: number) => `${enPlural(rides, 'ride', 'rides')} · ${free} free ${free === 1 ? 'seat' : 'seats'}`,
    back: (time: string) => `back ${time}`,
    oneWay: 'one way',
    route: (driver: string, origin: string, destination: string) => `${driver} · ${origin} to ${destination}`,
    driving: 'Driving',
    youreIn: "You're in",
    full: 'Full',
    awaiting: 'Awaiting approval',
    needsDriver: 'Needs a driver',
    unconfirmed: 'Not confirmed',
    changeAsked: 'Change asked',
    seats: (n: number) => enPlural(n, 'seat', 'seats'),
    stops: (n: number) => enPlural(n, 'stop', 'stops'),
    /** Whoever drives, when it is you. */
    you: 'You',
    /** A row read aloud: when, the way, who drives what. */
    row: (time: string, origin: string, destination: string, driver: string, car: string) => `${time}, ${origin} to ${destination}, ${driver} · ${car}`,
  },

  filters: {
    label: 'Show',
    all: 'All',
    free: 'Free seats',
    mine: 'My rides',
    joined: "I'm in",
    search: 'Search by place or driver',
    /** The button that opens the filters. */
    filter: 'Filter',
    noMatch: 'No rides match.',
    clear: 'Clear filters',
  },

  dates: {
    pickDay: 'Pick a day',
    week: 'Week',
    prevWeek: 'Previous week',
    nextWeek: 'Next week',
    jumpToDate: 'Jump to date',
    jumpTo: 'Jump to…',
    prevMonth: 'Previous month',
    nextMonth: 'Next month',
  },

  time: { hour: 'Hour', minute: 'Minute' },

  confirm: {
    removeRideTitle: 'Remove this ride?',
    removeRidePax: (n: number) => `${n} passenger${n === 1 ? ' is' : 's are'} in this car. They will lose their seat.`,
    removeRideBody: (driver: string, car: string, date: string) =>
      `${driver}'s ride in the ${car} will be removed from ${date}.`,
    declineTitle: 'Decline this ride?',
    declineBody: (driver: string) => `The ride is removed and ${driver} is told it was declined. Any passengers are told too.`,
    removeFollowingTitle: 'Remove this and the following rides?',
    removeFollowingBody: 'This ride and every later ride of this weekly series will be removed, except shared cars with passengers in them. Their passengers lose their seats.',
    giveCarTitle: (name: string) => `Hand the car to ${name}?`,
    giveCarBody: (name: string) => `${name} drives from now on and you take their seat. Not coming along? Just get out afterwards.`,
    giveCarLeave: (name: string) => `${name} drives from now on and you are out of the car. ${name} and the others are told.`,
    giveCarLeaveLabel: 'Hand it over and get out',
    giveCarBodyFor: (name: string, driver: string) => `${name} drives from now on and ${driver} takes their seat. Both are told.`,
    giveCarLabel: 'Hand it over',
    takeOutTitle: 'Take them out of the car?',
    takeOutBody: (name: string) => `${name} loses the seat and is told who took it away. The thread keeps a line about it.`,
    takeOutUnreachable: (name: string) =>
      `${name} loses the seat, but has notifications off on every device, so Karpul cannot tell them in time. Let them know yourself, with a call or a message.`,
    deleteCarTitle: 'Delete this car?',
    deleteCarBody: (name: string, plate: string) =>
      `${name} (${plate}) will be deleted from the pool. Retiring it instead keeps it on past rides.`,
  },

  toasts: {
    couldNotLoad: (msg: string) => `Could not load rides: ${msg}`,
    youreIn: (driver: string) => `You're in with ${driver}.`,
    nameIn: (name: string, driver: string) => `${name} is in with ${driver}.`,
    rideRemoved: 'Ride removed.',
    tookOver: "You're driving now.",
    driverPicked: (name: string) => `${name} drives now.`,
    rideConfirmed: 'Ride confirmed. Colleagues can get in now.',
    officeMailed: 'Noted: the office has the mail.',
    takenOut: (name: string) => `${name} is out of the car and has been told.`,
    rideUpdated: 'Ride updated.',
    rideAdded: 'Ride added.',
    rideAddedFor: (name: string) => `Ride added for ${name}.`,
    rideAwaiting: 'Added. The admins are asked to approve it.',
    rideApproved: (driver: string) => `Approved. ${driver} has the car.`,
    changeAsked: 'Your passengers are asked to agree to the change.',
    changeMade: 'The change is made.',
    changeAgreed: 'Agreed. The driver is told once everyone has.',
    changeDropped: 'Change declined, the ride stays as it was.',
    changeWithdrawn: 'Change withdrawn.',
    suggestionSent: 'Sent to the driver.',
    claimed: (n: number) => (n === 1 ? 'The ride is yours now.' : `${n} rides are yours now.`),
    lateSaid: (minutes: number) => `The car knows you're ${minutes} min late.`,
    hereSaid: (driver: string) => `${driver} knows you're there.`,
    noShowSaid: (name: string) => `Noted: ${name} didn't turn up.`,
    noShowUndone: (name: string) => `Noted: ${name} rode along after all.`,
    rideDeclined: 'Declined. The ride is removed.',
    resetApproved: (name: string) => `Approved. ${name} can pick a new password on the screen they asked from.`,
    resetDeclined: 'Declined.',
    ridesAdded: (n: number) => `${n} rides added, one a week.`,
    ridesRemoved: 'Rides removed.',
    ridesRemovedKept: 'Removed. The shared cars with passengers in them stay: give each to a passenger or remove it on its own.',
    linkCopied: 'Link copied.',
    pickupChanged: (place: string) => `You get in at ${place}.`,
    routeSaved: 'Route saved.',
    notifOn: 'Notifications are on.',
    notifOff: 'Notifications are off.',
    rideNotFound: 'That ride is gone.',
    carAdded: (name: string) => `${name} added to the pool.`,
    carDeleted: (name: string) => `${name} deleted.`,
    waiting: (n: number) => (n === 1 ? "You're first in line for a seat." : `You're number ${n} in line for a seat.`),
    stoppedWaiting: 'You left the waiting list.',
    requestAdded: 'Asked. Drivers see it on the board.',
    requestWithdrawn: 'Request withdrawn.',
    requestAnswered: (name: string) => `Ride added, and ${name} is in.`,
    madeAdmin: (name: string) => `${name} is an admin now.`,
    removedAdmin: (name: string) => `${name} is no longer an admin.`,
    deletedAccount: (name: string) => `${name}'s account is deleted.`,
    photoRemoved: (name: string) => `${name}'s photo is removed.`,
    updateReady: 'A new version is ready',
    updateHint: 'Trace the bolt to take it.',
    updateAction: 'Update',
    bothAdded: 'Both rides added, there and back.',
    wayBackFailed: (msg: string) => `The ride is added, but not the way back: ${msg}`,
  },

  /** Taking a waiting build: components/UpdateScreen.tsx and the bolt you trace. */
  update: {
    title: 'A new version is ready',
    lead: 'Trace the bolt to charge it up.',
    slip: 'Start at the top and stay on the line.',
    charged: 'Charged. Refreshing.',
    plain: 'Update without the trace',
  },

  empty: {
    noRidesDay: 'No rides on this day yet',
    noUpcoming: 'No upcoming sessions yet',
    noRidesWent: 'No rides went on this day',
  },

  carousel: { label: 'Rides', scrollLeft: 'Scroll rides left', scrollRight: 'Scroll rides right' },

  share: {
    title: (driver: string, origin: string, destination: string) => `${driver} drives ${origin} to ${destination}`,
    /** A named ride: the name leads, the way follows. */
    named: (name: string, rest: string) => `${name}: ${rest}`,
  },

  /** Your guest list: who gets into your private rides (components/GuestList.tsx). */
  guests: {
    title: 'Guest list',
    lead: 'Your private rides are for them: nobody else sees one.',
    empty: 'Nobody yet.',
    add: 'Add a person',
    remove: (name: string) => `Take ${name} off the list`,
  },

  powertrain: { electric: 'Electric', hybrid: 'Hybrid', diesel: 'Diesel', petrol: 'Petrol' } as Record<PowertrainKind, string>,

  guide: {
    title: 'Shared car guide',
    chargingTab: 'Charging',
    mazdaTab: 'Mazda 6e',
    charging: [
      {
        art: 'park-flap',
        title: 'Park at the charger and open the flap',
        body: 'Back in close enough for the cable to reach. Press the charging flap on the rear quarter panel and it pops open; the socket behind it takes the standard CCS plug on every company charger.',
      },
      {
        art: 'card-reader',
        title: 'Hold the company card against the reader',
        body: "The charging card lives in the car (glovebox). Hold it flat against the reader on the charger for a second until the charger beeps or its light turns green. A quick swipe past it usually isn't read.",
      },
      {
        art: 'plug-in',
        title: 'Plug in within a minute',
        body: 'Push the plug in until it clicks and locks. The charger starts on its own; the car shows a charging light by the socket and the battery percentage on the driver display.',
      },
      {
        art: 'card-then-unplug',
        title: 'Stopping: card first, then unplug',
        body: "Hold the card against the reader again to end the session; only then does the plug unlock. Unlocking the car also releases it. Don't tug at a locked plug.",
      },
      {
        art: 'card-back',
        title: 'Put the card back',
        body: 'The card is the only way the next driver can charge. Back in the glovebox, and note on the ride if the charger was out of order.',
      },
    ] as GuideEntry[],
    mazda: [
      {
        art: 'no-start-button',
        title: 'There is no start button',
        body: 'Get in with the key on you, press the brake and the car is ready. There is no key to turn and nothing to press. It is silent, so watch the driver display for "READY" instead of listening for an engine.',
      },
      {
        art: 'stalk',
        title: 'Gears are on a stalk, not a lever',
        body: 'The selector is the stalk on the right of the steering column. Hold the brake, push the stalk down for Drive, up for Reverse; the P button on its tip parks the car. There is no clutch and no gear lever between the seats.',
      },
      {
        art: 'switch-off',
        title: 'Switching it off',
        body: 'Press P, get out and lock it. The car shuts itself down; you never "turn it off". The screen stays lit for a moment, which is normal.',
      },
      {
        art: 'regen',
        title: 'It slows down by itself',
        body: 'Lifting off the accelerator brakes noticeably: the motor recovers energy. That is regenerative braking, and its strength is set in the Vehicle menu on the touchscreen. Use the brake pedal exactly as you would in any car.',
      },
      {
        art: 'touchscreen',
        title: 'Most switches are on the screen',
        body: 'Climate, drive modes, mirror adjustment and regen strength live in the central touchscreen rather than on physical buttons. Wipers and lights stay on the stalks; there is a physical hazard button.',
      },
      {
        art: 'battery',
        title: 'Battery, not fuel',
        body: 'The gauge shows the battery percentage and the remaining range; the range drops faster on the motorway and in the cold. For a day trip you do not need a full charge: 80% is plenty, and the charger slows down above it anyway.',
      },
      {
        art: 'flap',
        title: 'Where the plug goes',
        body: 'The charging flap is on the rear quarter panel: press it and it opens. If the car is locked the flap stays shut, so unlock first.',
      },
      {
        art: 'frunk',
        title: 'There is a boot under the bonnet',
        body: 'With no engine up front, the space under the bonnet is a small second boot, the frunk. It is where the charging cable lives, so the cable never rolls around the back. It opens from the Vehicle menu on the touchscreen, not from a lever under the dash. Close it with a firm push on the bonnet and check it is latched.',
      },
    ] as GuideEntry[],
  },

  howTo: {
    title: 'How to use Karpul',
    menu: 'How to use Karpul',
    topics: [
      {
        title: 'Find your way around',
        steps: [
          '**Rides** lists every ride for the next 90 days, a heading per day, with your next one on top. **Cars** shows who has which shared car when. **You** holds your account, **Your rides**, help and settings.',
          '**New ride** adds one. It asks who drives first: a **Shared car**, **My car**, or **I need a seat** when someone else drives.',
          'The lamp beside the title is lit while the board is live: what colleagues do shows up as it happens.',
        ],
      },
      {
        title: 'Get a seat in a car',
        steps: [
          'In **Rides**, the filter beside the search box shows only **Free seats**; or search for a place or a driver.',
          'Tap a ride to open it, then **Get in this car**.',
          'Choose where you get in. **Somewhere else…** adds a new place to the route. The driver is told.',
          '**Leave** takes you out. Already in a car that day? Another car offers **Switch to this car**.',
        ],
      },
      {
        title: 'The car is full',
        steps: [
          'Tap **Wait for a seat**. The first seat that frees up is yours, with a notification.',
          'A seat in another car that day takes you off the queue. **Stop waiting** does it by hand.',
        ],
      },
      {
        title: 'Offer a ride',
        steps: [
          'Tap **New ride**, then **Shared car** or **My car**. Pick the passenger seats, the day, the times and the route, then **Add ride**.',
          '**One way** removes the return time and offers **Add the way back too** for another day.',
          '**Advanced** adds a weekly repeat (up to 26 weeks), pickup points, distance, chip-in, coffee and a note. Chip-in is only the agreement: nothing is charged here.',
          'Your ride\'s ⋯ menu edits, duplicates, shares or removes it. Your passengers are told when it moves or is removed.',
          'On the card you can add a colleague (search for them by name), take one out and add a pickup point.',
        ],
      },
      {
        title: 'Places on the map',
        maps: true,
        steps: [
          'Type a place and pick it from the suggestions: the offices, the shared cars\' homes and places colleagues used before. A suggestion puts the place on the map too.',
          'The **Map** button beside a place opens the place picker: tap one of the **Saved places**, or search for an address. An address or **Pick on the map** opens a big map: move it until the ring is on the spot and tap **Use this point**. **Use my location** starts where you are.',
          'A pin is optional. Everyone in Karpul can see it, so a corner or a landmark is better than your front door.',
          'On a ride, the map button beside each place opens it in your maps app. **Show on map** draws the whole route; **Open the route in Maps** in the ⋯ menu starts the navigation.',
          'Asked for a ride with a pinned start? A car passing close by offers to pick you up there.',
        ],
      },
      {
        title: 'Shared cars',
        steps: [
          'A shared car cannot be double-booked. **Cars** shows when each one is free: tap a free stretch, or **Book**, to take it.',
          'Each person gets one shared-car ride a day and one a week, and no more than 24 hours in a row, unless the admins set it otherwise. Past that, **Ask an admin to approve it**. A ride awaiting approval does not hold the car. A car out of service cannot be booked on those days.',
          'Before your first drive, read the **Shared car guide**: charging with the company card and the Mazda 6e.',
          'In the car, note the odometer: **Note the start**, **Hand over** when someone else drives, **Car is back** with the battery and anything wrong.',
          '**Shared cars** shows each car\'s odometer, battery and reported problems. **Report on this car** tells the admins.',
          'Can\'t drive after all? Remove the ride: if colleagues are in it, it keeps the car and asks them. The first to tap **I\'ll drive** takes it over.',
        ],
      },
      {
        title: 'No car going your way',
        steps: [
          'Tap **New ride**, then **I need a seat**: the day, roughly when, from and to.',
          'Drivers who drive that way are notified, and anyone can **Offer a ride** from the board. You get the seat and a notification.',
        ],
      },
      {
        title: 'Bus and train',
        steps: [
          'Tap **New ride**, then **Shared bus**: pick the day and **Take a seat**, so the driver knows how many to wait for. **Give up seat** hands it back.',
          'Your seat shows among that day\'s rides, and a bus that runs once shows there for everyone. When the bus company says the bus is late or off, you get a notification and a card on top of **Rides**.',
          'Going by train, or by a bus of your own? **New ride**, then **By train or bus**, tells everyone. On a colleague\'s trip, **I\'m coming too** is all it takes; nothing is booked, it says who goes together.',
        ],
      },
      {
        title: 'Messages',
        steps: [
          'Every ride has **Messages**. Everyone in the car is told when you write: a late start, a detour, a big suitcase.',
          'Driving and late? On the day, **Running late?** on your ride takes one tap: **5 min**, **10 min** or **15 min**. The passengers are told and it goes in the messages.',
        ],
      },
      {
        title: 'Notifications and calendar',
        steps: [
          'Settings, **Notifications**: **Turn on**, then choose what to hear about and how long before you leave to be reminded.',
          'On an iPhone, add Karpul to the home screen first (Share, **Add to Home Screen**).',
          '**Add to calendar** in a ride\'s ⋯ menu saves that ride. **Your rides** has a calendar feed address with all of your rides; keep it to yourself.',
          '**Share ride** sends a link that opens the ride for a colleague.',
        ],
      },
      {
        title: 'Your account',
        steps: [
          'Tap your name on **You** (on a computer, at the top of the sidebar) to add a photo, change your name, phone or password, or sign out.',
          'Your phone number is shown on the rides you drive, so passengers can call you.',
          'Forgot your password? Ask an admin for a reset link.',
          'When a new version is ready, a card says so: trace the bolt, or use the plain button.',
        ],
      },
      {
        title: 'For admins',
        admin: true,
        steps: [
          '**Approvals** lists shared-car rides waiting for an answer. **Approve** books the car; **Decline** removes the ride.',
          'An admin can edit or remove any ride and manage its seats. In the ride form, tap the driver line to add a ride in someone else\'s name.',
          'In **Shared cars**, ⋯ on a car edits, retires or deletes it and **Add shared car** is at the foot. **Mark as fixed** clears a reported problem, ⋯ on a report puts it right or removes it, and **Usage** shows how the cars are used.',
          '**People** makes admins, issues a password reset link (pass it on yourself) and deletes accounts.',
          '**All rides** is every ride in a date range, with a spreadsheet download. **Admin log** lists every change made to someone else\'s ride, a car or an account.',
          '**Shared buses** keeps the bus companies and their departures, each **Once** for a day or **Every week**. **Make a link** gives a company its own page for announcements, no account needed; **Announce** passes on what it told you some other way.',
        ],
      },
    ] as HowToTopic[],
    more: 'Still stuck?',
  },

  /** Server error texts are English; this is the identity for English. */
  /** Places on the map: components/MapView.tsx, MapPicker, PlaceInput, RouteMap, PlacesAdmin. */
  map: {
    loading: 'Loading the map…',
    failed: 'The map did not load.',
    noLocation: 'Your location is not available.',
    locating: 'Finding you…',
    myLocation: 'Use my location',
    usePoint: 'Use this point',
    moveHint: 'Move the map to put the pin on the exact spot. Everyone in Karpul can see it.',
    mapButton: 'Map',
    pinnedShort: 'Pinned',
    searchAddress: 'Search for an address',
    searchPlaceholder: 'Street and number, or a place',
    privacy: 'Everyone in Karpul can see this point. A corner or a landmark near your home is enough.',
    sourceOffice: 'Office',
    sourceCar: 'Shared car',
    sourceLearned: 'Used before',
    pickOnMap: 'Pick on the map',
    pinned: 'On the map',
    unpinned: 'Not on the map',
    useWords: (words: string) => `Use “${words}”`,
    movePin: (place: string) => `Move the pin of ${place}`,
    pinFor: (place: string) => `Pin ${place}`,
    routeOf: (from: string, to: string) => `${from} to ${to}`,
    roadIs: (km: number, minutes: number) => `${km} km by road, about ${minutes} min.`,
    notPinned: 'Not on the map:',
    navigate: 'Open the route in Maps',
    toMyPickup: 'Directions to my pickup',
    openPlace: (place: string) => `Open ${place} in Maps`,
    showMap: 'Show on map',
    hint: (place: string, nearBy: string) => `Your request starts at ${place}, near ${nearBy} on this route.`,
    hintGetIn: (place: string) => `Get in at ${place}`,
    places: 'Places',
    kindOffice: 'Office',
    kindCarHome: 'Shared car home',
    kindLearned: 'Pinned on a ride',
    uses: (n: number) => enPlural(n, 'ride', 'rides'),
    move: 'Move',
    rename: 'Rename',
    forget: 'Forget',
    forgetHint: 'It is no longer suggested. Rides keep their pins.',
    noPlaces: 'No places yet.',
    placeName: 'Name',
    homePin: 'On the map',
    noPin: 'Not on the map',
    dayEmpty: 'No pinned places this day.',
    dayLabel: (day: string) => `Pickup points on ${day}`,
    saved: (place: string) => `${place} saved.`,
    searchPlaces: 'Search places and addresses',
    searchPlacesPlaceholder: 'A saved place, a street and number',
    savedPlaces: 'Saved places',
    addresses: 'Addresses',
    noSaved: 'No saved places yet. Search for an address or pick a spot on the map.',
    nothingFound: 'Nothing found. Try another spelling, or pick the spot on the map.',
    movePinShort: 'Move the pin on the map',
    namePlaceholder: 'e.g. Petrol station on Zemunska',
    nameNeeded: 'Give this place a name.',
  },

  /** "You lost a seat", on top of the board until seen: components/SeatNotices.tsx. */
  /** The bus (components/BusSheet.tsx, BusAdmin.tsx, ProviderDesk.tsx; lib/buses.ts). */
  bus: {
    title: 'Shared bus',
    /** The admins' screen. */
    manage: 'Shared buses',
    takeSeat: 'Take a seat',
    giveUp: 'Give up seat',
    youreIn: "You're in",
    full: 'Full',
    gone: 'Left',
    cancelled: 'Cancelled',
    late: (min: number) => `${min} min late`,
    seatsLeft: (n: number) => `${enPlural(n, 'seat', 'seats')} left`,
    arrives: (time: string) => `arrives ${time}`,
    via: (stops: string) => `via ${stops}`,
    onBoard: (n: number) => `${enPlural(n, 'person', 'people')} on the bus`,
    noBusDay: 'No bus on this day',
    nextBus: (day: string) => `Next bus: ${day}`,
    none: 'No bus yet',
    setUp: 'Set up the bus',
    call: (name: string) => `Call ${name}`,
    /** A seat of yours in the Rides list: under the way, where a ride names its driver. */
    seat: (provider: string) => `Bus · ${provider}`,
    row: (time: string, origin: string, destination: string, provider: string) => `Bus, ${time}, ${origin} to ${destination}, ${provider}`,
    /** Monday first, as `BusLine.days` counts them. */
    days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    everyDay: 'Every day',
    news: {
      label: 'From the bus company',
      cancelled: 'The bus is cancelled',
      delayed: (min: number) => `The bus is running ${min} min late`,
      info: (provider: string) => `${provider}: about the bus`,
      allLines: (provider: string) => `Every bus by ${provider}`,
      /** An admin passing on what the provider said. */
      via: (provider: string, author: string) => `${provider}, passed on by ${author}`,
      see: 'See the bus',
      more: (n: number) => `${n} more`,
    },
    announce: {
      title: 'New announcement',
      kind: 'What happened',
      kinds: { delay: 'Late', cancelled: 'Cancelled', info: 'Notice' } as Record<BusKind, string>,
      line: 'Which bus',
      allLines: 'Every bus',
      day: 'Day',
      oneDay: 'About one day',
      minutes: 'How late',
      minutesChoice: (min: number) => `${min} min`,
      text: 'Message',
      post: 'Post',
      posting: 'Posting…',
      posted: 'Posted',
      list: 'Announced',
      none: 'Nothing announced.',
      takeBack: 'Take back',
      shownUntil: (day: string) => `shown until ${day}`,
    },
    admin: {
      providers: 'Providers',
      lines: 'Departures',
      addProvider: 'Add a provider',
      addLine: 'Add a departure',
      newProvider: 'New provider',
      editProvider: 'Edit provider',
      company: 'Company',
      phone: 'Dispatcher phone',
      noProviders: 'Start with the company that runs the bus.',
      noLines: 'No departures yet.',
      linkOn: (day: string) => `Link made ${day}`,
      linkOff: 'No link',
      makeLink: 'Make a link',
      newLink: 'Make a new link',
      revokeLink: 'Turn the link off',
      linkTitle: (name: string) => `Link for ${name}`,
      linkHint: 'Whoever opens this link posts announcements as the provider and sees how many people are coming, never who. It is shown only now, and a new link stops the old one.',
      linkCopied: 'Link copied',
      linkOffDone: 'Link turned off',
      announce: 'Announce',
      removeProvider: (name: string) => `Remove ${name}?`,
      removeProviderBody: 'Its announcements go with it.',
      newLine: 'New departure',
      editLine: 'Edit departure',
      provider: 'Provider',
      from: 'From',
      to: 'To',
      stops: 'Stops on the way',
      stopsHint: 'One per line.',
      departs: 'Leaves',
      arrives: 'Arrives',
      noArrival: 'Not said',
      setArrival: 'Add an arrival time',
      /** Once (the bus hired for one day) or every week on its weekdays. */
      runs: 'Runs',
      once: 'Once',
      weekly: 'Every week',
      day: 'Day',
      runsOn: 'Runs on',
      seats: 'Seats',
      name: 'Name',
      note: 'Note',
      noteHint: 'Shown with the bus: where it stops, what to bring.',
      retire: 'Retire',
      bringBack: 'Bring back',
      retired: 'Retired',
      removeLine: (label: string) => `Remove ${label}?`,
      removeLineBody: 'Everyone with a seat on it loses it and is told.',
      retireBody: 'Everyone with a seat on it loses it and is told. It can be brought back.',
      saved: 'Saved',
    },
    desk: {
      tagline: 'What you post here reaches the people with a seat on your bus.',
      coming: 'Who is coming',
      count: (taken: number, seats: number) => `${taken} of ${seats}`,
      nobody: 'Nobody has taken a seat yet.',
      deadLink: 'This link does not work any more. Ask the office for a new one.',
      noLines: 'The office has not added your buses yet.',
    },
  },

  /** A colleague's own trip by train or bus (components/TripForm.tsx, TripSheet.tsx; lib/buses.ts). */
  trip: {
    newTitle: 'Going by train or bus',
    editTitle: 'Edit trip',
    mode: 'How',
    modes: { train: 'Train', bus: 'Bus' } as Record<TripMode, string>,
    day: 'Day',
    leaves: 'Leaves',
    from: 'From',
    to: 'To',
    note: 'Note',
    notePlaceholder: 'Which train, where to meet',
    post: 'Post',
    posted: 'Posted. Colleagues can come along',
    saved: 'Saved',
    /** A row in the Rides list: under the way, where a ride names its driver. */
    by: (mode: TripMode, name: string) => `${mode === 'train' ? 'Train' : 'Bus'} · ${name}`,
    row: (mode: TripMode, time: string, origin: string, destination: string, name: string) =>
      `${mode === 'train' ? 'Train' : 'Bus'}, ${time}, ${origin} to ${destination}, ${name}`,
    going: (n: number) => `${n} going`,
    /** The row's state when you are one of them (a seat is a car's or a bus's word). */
    mine: "You're in",
    people: (n: number) => `${enPlural(n, 'person', 'people')} going`,
    join: "I'm coming too",
    leave: 'Not coming after all',
    callOff: 'Call it off',
    callOffTitle: 'Call the trip off?',
    callOffBody: (n: number) => (n === 0 ? 'Nobody is coming along yet.' : n === 1 ? 'The colleague coming along is told.' : `The ${n} colleagues coming along are told.`),
    calledOff: 'Trip called off',
    left: 'Left',
    missing: 'That trip is no longer there',
  },

  notices: {
    label: 'Lost seats',
    takenOut: (by: string) => `${by} took you out of the car`,
    guestTakenOut: (by: string, name: string) => `${by} took ${name} out of the car`,
    rideRemoved: (by: string) => `${by} removed the ride you were in`,
    guestRideRemoved: (by: string, name: string) => `${by} removed the ride ${name} was in`,
    seeDay: 'See that day',
    gotIt: 'Got it',
  },

  tour: {
    count: (n: number, of: number) => `${n} of ${of}`,
    next: 'Next',
    back: 'Back',
    done: 'Finish',
    skip: 'Skip the tour',
    menu: 'Take the tour',
    steps: {
      find: ['Three places', 'Rides lists every ride from today on, your next one on top. Cars is the shared cars by the hour. You is your account, your rides and the settings.'],
      offer: ['Driving somewhere?', 'New ride asks who drives first: a shared car, your own, or you need a seat. Then the day and the route. Colleagues going your way get in, and you are told when they do.'],
      cars: ['The shared cars', 'Each car has its day as a timetable here: tap a free stretch, or Book, to take it. Tap a car to see how it stands (kilometres, battery, anything wrong).'],
    } as Record<TourStep, [string, string]>,
    /** Where a step reads differently beside the dock on a wide screen. */
    wide: {
    } as Partial<Record<TourStep, string>>,
  },

  whatsNew: {
    title: "What's new",
    menu: "What's new",
    next: 'Next',
    back: 'Back',
    done: 'Got it',
    step: (n: number, of: number) => `${n} of ${of}`,
    entries: {
      handOver: {
        title: 'Hand over the keys, not the passengers',
        body: "A shared car with people in it can no longer just vanish. Not going after all? **Remove ride** now asks who takes the wheel: tap a passenger and they drive, you are out, and everyone is told. Only when nobody in the car can drive does the ride go, for everyone, and then that car is off your list for the day, so no swapping a full Mazda for an empty one. Taking someone else out of a shared car is now an admin's job; getting out yourself is still one tap. Carpooling, not car-dropping.",
      },
      joinLink: {
        title: 'You hold the door now',
        body: "Karpul is getting ready to welcome other firms, each on its own address. Under **People**, **Who can join** says who may make an account here: **anyone with the address** (as it always was), **anyone with the join link** you pass around, or **only people an admin adds**. **Add a person** makes an account for someone and hands you a one-time link that sets their password. A bouncer with a clipboard, minus the clipboard.",
      },
      donate: {
        title: 'Buy the app a coffee',
        body: "Karpul runs on a server, some electricity and an unreasonable amount of coffee. If it has saved you a wait at the bus stop or two, **Support Karpul** under **Help** (the **You** tab) shows an IPS QR code: pick an amount, open your bank's app, **IPS skeniraj**, done. Entirely optional: the seats stay free either way, and nobody is told who gave.",
      },
      train: {
        title: 'The train has room for colleagues',
        body: "Taking the train? Say so. **New ride**, then **By train or bus**: the day, the time, the way and a word on which one. It shows on everyone's **Rides** beside the cars, and one tap on **I'm coming too** puts a colleague in the seat next to you. Nobody drives and nothing is booked, it only says who goes together. Pretending you did not see each other on the platform is officially over.",
      },
      bus: {
        title: 'The bus has joined the carpool',
        body: "When the office hires a bus, for the team day or for every Monday, it now lives in Karpul. A bus that runs once shows on **Rides** on its day; any bus is under **New ride**, **Shared bus** (and under **You**). **Take a seat**, so the driver knows how many to wait for. When the bus company says it is late or off, you hear it straight from them: a notification and a card on top of **Rides**. No more keeping a bus stop company for a bus that stayed in bed.",
      },
      busAdmin: {
        title: 'You run a bus company now (sort of)',
        body: "**Shared buses** under **Manage** keeps the departures: add the company, then each bus, **Once** for a day or **Every week** (the way back is a departure of its own). **Make a link** gives the company a page of its own, no account needed: there it posts delays and cancellations straight to the people with a seat, and sees how many are coming each day, never who. The link went to the wrong inbox? Make a new one and the old one stops. Heard it over the phone instead? **Announce** passes it on in their name.",
      },
      privateRide: {
        title: 'Guest list only',
        body: "Some rides are not for the whole office. Drive your own car, switch **Private ride** on in the ride form (under **Advanced**), and the ride is only for the people on your **Guest list**, plus anyone you put in yourself. Nobody else sees it: not on the board, not through its link. The list lives under **You**, holds for every private ride you drive, and takes your friend's mechanic as gladly as a colleague, so long as they have an account. The shared cars stay everyone's, so they have no such switch. Velvet rope not included.",
      },
      rideName: {
        title: 'Call it something',
        body: "\"Belgrade Office to NS Office\" describes half the board. Give a ride a **Name** in the ride form (under **Advanced**) and it goes by that everywhere: in the list, on its own screen, in your calendar and in the preview when you share its link. About that link: it now always shows the ride it was copied from, even when a chat app would rather show last week's.",
      },
      newLook: {
        title: 'Karpul got a haircut',
        body: "Same app, a lot less on screen. Three tabs now: **Rides** (your next one sits on top), **Cars** (each shared car's day as a timetable, with **Book** on its row) and **You** (your rides, settings and help, which used to hide behind the menu). One button adds anything: **New ride** asks who drives first, so nobody books a seat when they meant a car. Opening a ride shows the people before the paperwork, and the button you came for stays put at the bottom. The cars finally look like themselves, too.",
      },
      giveCar: {
        title: 'Pass the keys, not the buck',
        body: "Driving, but someone in the car would rather take the wheel? Open the ride's **⋯** and tap **Give the car to a passenger**, then pick who. They drive from now on and you take their seat, so nobody loses a place. Not coming along after all? Just get out afterwards. The new driver and the rest of the car are told, and nobody has to cancel anything.",
      },
      noDriver: {
        title: 'Nobody at the wheel? Not for long',
        body: "When a driver cancels a shared car with people in it, the passengers no longer have until the minute it leaves to sort it out. The card now shows a **deadline**: the evening before at 18:00, or an hour before it leaves when it's short notice. A few hours before, everyone in the car gets one more nudge, and admins can **Pick a driver** or **Cancel the ride** right on the card, or find it under **Approvals**. Nobody by the deadline, the ride is off and the car is free for someone who still needs it. No more finding out at 08:00 sharp.",
      },
      passkey: {
        title: 'Your thumb is the password now',
        body: "Tired of passwords? **Your account** now has **Passkeys**: tap **Add a passkey on this device**, show your phone your finger or your face, and from then on **Sign in with a passkey** on the sign-in screen lets you in without typing a thing. Your password keeps working, for the days your thumb is busy holding a coffee.",
      },
      imHere: {
        title: "Here! (And the ones who weren't)",
        body: "On the day of a ride, half an hour before it leaves, your seat grows a button: **I'm at the pickup point**. One tap, the driver gets a notification and the whole car sees it, so nobody circles the block wondering. Drivers: once the ride has left, **Didn't turn up** next to a passenger notes the empty seat. They are told, and that trip stops counting in the figures. No hard feelings, only honest kilometres.",
      },
      offlineRides: {
        title: 'No signal? No drama',
        body: "Garages and lifts eat signal for breakfast. Karpul now keeps a copy of **your coming rides** on your phone: with no connection, the board shows a **No connection** card with when you leave, where you get in, who drives and their number to call, and says how old the copy is. The moment the signal is back, so is the live board.",
      },
      forgotPassword: {
        title: 'Forgot your password? Happens to the best of us',
        body: "The sign-in screen now has **Forgot your password?**. Type your username and the admins are asked for you, with a four-digit code on your screen they may ask you to read out (it proves you are you, not your prankster deskmate). Once an admin approves under **Approvals**, the same screen shows **Set a new password**. Close the app meanwhile if you like; it remembers you asked.",
      },
      officeMail: {
        title: 'Did the mail go out? Say so',
        body: "The mail to the office after taking a shared car now leaves a record. Sent it? **I sent it**. Wrote it from your own inbox before the app asked? **I already sent it**. Got distracted? The ride card keeps a polite little nag until you do. A ride that waited for approval asks the moment an admin says yes, with a notification naming the car and the day, because nobody remembers what they booked last Tuesday.",
      },
      carMail: {
        title: 'The paperwork writes itself',
        body: "Taking a shared car now ends with one more step: a ready mail to the office, with every admin in copy, saying who has which car from when until when. It is not optional: tap **Open in email**, glance, send. The app even signs it, so nobody thinks you suddenly enjoy writing forms.",
      },
      tourSpotlight: {
        title: 'The tour turns the lights down',
        body: "The tour now dims the screen and shines a green ring on the very button it is talking about, with its card right beside it, and the buttons stay put from step to step. Missed it as a newcomer? **Take the tour** in the menu's **Help** runs it again. Popcorn not included.",
      },
      noYou: {
        title: 'Less of you, in a good way',
        body: "The **You** card under the day's cars is gone. It told you whether you were in a car, which the car itself already says, and it was the place to drop your name when dragging, which is also gone. What it was good for stays: **Ask for a ride** sits right under the cars when you have none that day.",
      },
      pickAfter: {
        title: 'Tap first, ask questions later',
        body: "**Get in this car** now asks **where do you get in?** after the tap, as a list of the route's places with whoever already gets in at each. One tap and you are in. No more little pickup pill to set beforehand (and forget). We also retired dragging your name onto a car: everyone just tapped anyway.",
      },
      whoWhere: {
        title: 'Faces on the map, so to speak',
        body: "The route on a ride card now shows **who gets in where**: each passenger's face sits beside their pickup point, yours with a green ring. No more scrolling down the list to find out whether Marko is waiting at the office or at the bus stop, and no more driving past him.",
      },
      outOfService: {
        title: 'Cars take sick days too',
        body: "Even a shared car needs a day off now and then. When one is at the service, the admins put it **out of service**: its card says so, the calendar turns those days red and nobody can book it, however hard they tap. Had it booked already? You hear about it before you are standing next to an empty parking spot. Bonus: **Your rides** now shows what the fuel you saved is worth in dinars, at the official price, so you know exactly how generous you have been.",
      },
      fleetUpkeep: {
        title: "The fleet manager's new best friend",
        body: "**Shared cars** grew two tabs. **Upkeep** remembers each car's registration, insurance, service and tyres so you don't have to, and nags you 30, 7 and 1 days ahead (louder about summer tyres in November). It is also where a car goes **out of service**. **Costs** eats receipts: fuel, tolls, parking, washes. It works out dinars a km and catches the kilometres that drove themselves between rides. The official fuel price changes every Friday, and so should yours, under **Costs**. Problems now have a status, **Usage** decides how much shared car everyone gets, and **Your rides** shows the fuel saved in dinars.",
      },
      monthSummary: {
        title: 'Month end without spreadsheet tears',
        body: "**All rides** has a **Month** tab: everyone's shared-car and own-car km, rides along and the own-car allowance (30 % of a litre a km, at the official price), by department, with a polite flag on anyone past the tax-free amount. One click and accounting has its spreadsheet. **People** now take a department, a personal shared-car allowance and a **Switch off** for those who left for greener pastures. And the **Garage list** can let a plate in for good, so the regulars stop being news.",
      },
      pickColleague: {
        title: 'Colleagues are picked, not typed',
        body: '**Add a colleague** on a ride card now searches the people with an account: type a few letters and tap the name. A typed name nobody has an account under can no longer take a seat, so every seat belongs to someone who sees it, gets the reminders and can give it up.',
      },
      impact: {
        title: 'What your seats took off the road',
        body: '**Your rides** now adds up the car kilometres your rides saved, and roughly the CO₂ and fuel with them: every passenger is a car left at home, split half and half between driver and passenger. Admins see the whole team\'s under **Usage**. New in the **Help** group: **Take the tour**.',
      },
      addedBy: {
        title: 'Who added a ride',
        body: 'A ride an admin added in your name now says so on the card: **Added by** and the admin\'s name, on every week of a repeat. **All rides** shows it under the driver and carries it in the spreadsheet, and the **Admin log** keeps the line as before.',
      },
      seatNotice: {
        title: 'Losing a seat is never silent',
        body: 'If someone takes you, or a colleague you put in, out of a car, or removes the ride, you are told: by a push that cannot be switched off, and by a card on top of the board until you tap **Got it**. The ride\'s messages keep a line saying who did it. Rides from the shared Mazda\'s paper log take nobody until their driver taps **Confirm the ride**.',
      },
      carWhere: {
        title: 'Where each shared car is',
        body: '**Shared cars** now says where each car is: on the road and with whom, or where its last ride left it. It is worked out from the rides every time you open it. A ride you run also has its own **Edit** button on the card.',
      },
      carBusy: {
        title: 'Taken days are red',
        body: 'When you book a shared car, the calendar paints red the days it is already taken in the hours you chose, and they cannot be picked. A new ride starts on the first day the car is free, and a taken slot cannot be saved, weekly repeats included.',
      },
      prefill: {
        title: 'A new ride starts from your last one',
        body: 'Adding a ride fills in the car, seats, times and route of the last ride you drove, on the day you picked. Switch **Start from my last ride** off at the top of the form for a blank one; Karpul remembers your choice on every device.',
      },
      consent: {
        title: 'Passengers agree to a change first',
        body: 'When a driver moves the day, a time or the route of a ride with passengers, the passengers are asked before it changes. A passenger can also suggest another time from the ride card.',
      },
    } satisfies Record<DemoKey, { title: string; body: string }>,
  },

  apiError: (message: string) => message,
}

export type Messages = typeof en

/**
 * Serbian plural: 1 (but not 11) takes the first form, 2 to 4 (but not 12 to 14)
 * the second, everything else the third. "1 vožnja, 2 vožnje, 5 vožnji".
 */
function srForm(n: number, one: string, few: string, other: string): string {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return other
}
const srPlural = (n: number, one: string, few: string, other: string) => `${n} ${srForm(n, one, few, other)}`
const srSeats = (n: number) => srPlural(n, 'mesto', 'mesta', 'mesta')
const srPassengers = (n: number) => srPlural(n, 'putnik', 'putnika', 'putnika')

/** The server's wordings (routers/rides.py, routers/cars.py, services.py, schemas.py), in Serbian. */
const SR_API_ERRORS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^Ride not found$/, () => 'Vožnja nije pronađena'],
  // Not the server's: lib/api.ts says this when no answer came back at all.
  [/^No connection to the server$/, () => 'Nema veze sa serverom'],
  [/^Booking not found$/, () => 'Rezervacija nije pronađena'],
  [/^Corporate car not found$/, () => 'Zajednički auto nije pronađen'],
  [/^Report not found$/, () => 'Prijava nije pronađena'],
  [/^This point is outside the area Karpul covers$/, () => 'Ova tačka je van područja koje Karpul pokriva'],
  [/^Place not found$/, () => 'Mesto nije pronađeno'],
  [/^Maps are not switched on for you yet$/, () => 'Mape ti još nisu uključene'],
  [/^(.+) is already a known place$/, (m) => `${m[1]} je već poznato mesto`],
  [/^No road finder is set up$/, () => 'Pretraga puta nije podešena'],
  [/^No road found between these points$/, () => 'Nema puta između ovih tačaka'],
  [/^A road needs (\d+) to (\d+) points$/, (m) => `Za put je potrebno od ${m[1]} do ${m[2]} tačaka`],
  [/^`via` is lat,lng pairs separated by semicolons$/, () => '`via` su parovi lat,lng odvojeni tačkom i zarezom'],
  [/^You already have a shared car this week\. An admin can approve another$/, () => 'Već imaš zajednički auto ove sedmice. Administrator može da odobri još jedan'],
  [/^You already have a shared car that day\. An admin can approve another$/, () => 'Već imaš zajednički auto tog dana. Administrator može da odobri još jedan'],
  [/^That keeps a shared car with you for more than (\d+) hours in a row\. An admin can approve it$/, (m) => `Tako bi zajednički auto bio kod tebe duže od ${srPlural(Number(m[1]), 'sat', 'sata', 'sati')} zaredom. Administrator može da to odobri`],
  [/^That car is out of service that day$/, () => 'Taj auto je van upotrebe tog dana'],
  [/^That car is already out of service on some of those days$/, () => 'Taj auto je već van upotrebe nekih od tih dana'],
  [/^The last day cannot be before the first$/, () => 'Poslednji dan ne može biti pre prvog'],
  [/^That report names no problem$/, () => 'Ta prijava ne navodi nikakav problem'],
  [/^There is a price from that day already$/, () => 'Već postoji cena od tog dana'],
  [/^Keep at least one fuel price$/, () => 'Mora ostati bar jedna cena goriva'],
  [/^Price not found$/, () => 'Cena nije pronađena'],
  [/^Plate not found$/, () => 'Tablica nije pronađena'],
  [/^Not found$/, () => 'Nije pronađeno'],
  [/^(.+) has costs on record; retire it instead of deleting it$/, (m) => `${m[1]} ima upisane troškove; povuci ga umesto brisanja`],
  [/^This account is switched off\. Ask an admin$/, () => 'Ovaj nalog je isključen. Obrati se administratoru'],
  [/^You cannot switch your own account off$/, () => 'Ne možeš da isključiš svoj nalog'],
  [/^This ride is not waiting for approval$/, () => 'Ova vožnja ne čeka odobrenje'],
  [/^This ride is not approved yet$/, () => 'Ova vožnja još nije odobrena'],
  [/^Only a shared car's ride goes to the office$/, () => 'Kancelariji se javlja samo za vožnju zajedničkim autom'],
  [/^Only the driver or an admin can say the office was told$/, () => 'Samo vozač ili administrator može da potvrdi da je kancelarija obaveštena'],
  [/^This ride already has a driver$/, () => 'Ova vožnja već ima vozača'],
  [/^Only a shared car can be given to a passenger$/, () => 'Putniku se može predati samo zajednički auto'],
  [/^This ride is waiting for a driver to take it over$/, () => 'Ova vožnja čeka da je neko preuzme kao vozač'],
  [/^This ride has no plate for the garage$/, () => 'Ova vožnja nema tablice za garažu'],
  [/^The driver is not asking for a change$/, () => 'Vozač ne traži izmenu'],
  [/^A change is already asked on this ride$/, () => 'Za ovu vožnju se već traži izmena'],
  [/^Suggest a departure or return time other than the ride's$/, () => 'Predloži vreme polaska ili povratka drugačije od trenutnog'],
  [/^Only the driver or an admin can answer a suggestion$/, () => 'Samo vozač ili administrator može da odgovori na predlog'],
  [/^Only a passenger in this car can answer the driver$/, () => 'Samo putnik u ovom autu može da odgovori vozaču'],
  [/^Only a passenger in this car can take it over$/, () => 'Samo putnik u ovom autu može da je preuzme'],
  [/^This ride's driver already has an account$/, () => 'Vozač ove vožnje već ima nalog'],
  [/^(.+) is not a name like yours$/, (m) => `Ime ${m[1]} ne liči na tvoje`],
  [/^An admin has to approve this ride first$/, () => 'Administrator prvo mora da odobri ovu vožnju'],
  [/^(.+) is already at the wheel$/, (m) => `${m[1]} je već za volanom`],
  [/^Kilometres are only kept for the shared cars$/, () => 'Kilometraža se vodi samo za zajedničke automobile'],
  [/^Nobody is at the wheel of this car$/, () => 'Niko nije za volanom ovog auta'],
  [/^Nothing has been noted on the odometer$/, () => 'Kilometraža još nije upisana'],
  [/^Say at least one thing about the car$/, () => 'Napiši bar nešto o autu'],
  [/^Not a screen name$/, () => 'Nije naziv ekrana'],
  [/^That car is retired$/, () => 'Taj auto je povučen'],
  [/^Only the driver or an admin can note the odometer at the start$/, () => 'Početnu kilometražu može da upiše samo vozač ili administrator'],
  [/^Only the driver or an admin can undo the odometer$/, () => 'Unos kilometraže može da poništi samo vozač ili administrator'],
  [/^Only the driver, whoever is at the wheel or an admin can note the odometer$/, () => 'Kilometražu može da upiše samo vozač, onaj ko je za volanom ili administrator'],
  [/^The car is already back; undo that to carry on$/, () => 'Auto je već vraćen; poništi taj unos za nastavak'],
  [/^The odometer cannot read less than (.+) km here$/, (m) => `Kilometraža ovde ne može biti manja od ${m[1]} km`],
  [/^The odometer is noted from the day of the ride$/, () => 'Kilometraža se upisuje od dana vožnje'],
  [/^No free seats left$/, () => 'Nema više slobodnih mesta'],
  [/^The driver has not confirmed this ride yet$/, () => 'Vozač još nije potvrdio ovu vožnju'],
  [/^Only the driver or an admin can confirm this ride$/, () => 'Samo vozač ili administrator može da potvrdi ovu vožnju'],
  [/^Only the driver or an admin can give the car to someone else$/, () => 'Samo vozač ili administrator može da preda auto nekom drugom'],
  [/^This ride is already confirmed$/, () => 'Ova vožnja je već potvrđena'],
  [/^Notice not found$/, () => 'Obaveštenje nije pronađeno'],
  [/^A line about someone taken out of the car stays$/, () => 'Zapis o tome ko je uklonjen iz auta ostaje'],
  [/^Only the driver or an admin can cancel this ride$/, () => 'Samo vozač ili administrator može da ukloni ovu vožnju'],
  [/^Only the driver or an admin can edit this ride$/, () => 'Samo vozač ili administrator može da izmeni ovu vožnju'],
  [/^Only an admin can add a ride for someone else$/, () => 'Samo administrator može da doda vožnju za nekog drugog'],
  [/^Only the passenger, the driver or another passenger/, () => 'Ovu rezervaciju može da ukloni samo taj putnik, vozač ili drugi putnik iz ovog auta'],
  [/^Only the passenger or the driver can remove this booking$/, () => 'Ovu rezervaciju može da ukloni samo taj putnik ili vozač'],
  [/^In a shared car only an admin can take someone else out$/, () => 'Iz zajedničkog auta nekog drugog može da ukloni samo administrator'],
  [
    /^You removed a ride with passengers in this car that day; only an admin can book it for you again$/,
    () => 'Tog dana si uklonio/la vožnju sa putnicima u ovom autu; ponovo ti ga može rezervisati samo administrator',
  ],
  [/^Only the driver or a passenger in this car can add someone$/, () => 'Nekoga može da doda samo vozač ili putnik iz ovog auta'],
  [/^Only the driver can add other passengers to this car$/, () => 'Druge putnike u ovaj auto može da doda samo vozač'],
  [/^Only colleagues with an account can be added$/, () => 'Mogu se dodati samo kolege koje imaju nalog'],
  [/^This ride is private: only people on the driver's guest list can get in$/, () => 'Ova vožnja je privatna: ulaze samo ljudi sa vozačeve liste gostiju'],
  [/^This ride is private: only the driver can add someone who is not on their guest list$/, () => 'Ova vožnja je privatna: nekoga ko nije na listi gostiju može da doda samo vozač'],
  [/^A guest list holds at most (\d+) people$/, (m) => `Na listi gostiju može biti najviše ${m[1]} ljudi`],
  [/^You are always welcome in your own car$/, () => 'U svoj auto ulaziš i bez liste'],
  [/^A ride in a shared car cannot be private$/, () => 'Vožnja zajedničkim autom ne može biti privatna'],
  [/^Range may not exceed (\d+) days$/, (m) => `Opseg ne može biti duži od ${m[1]} dana`],
  [/^`to` must not be before `from`$/, () => 'Krajnji datum ne može biti pre početnog'],
  [/^(.+) already joined this ride$/, (m) => `${m[1]} već ima mesto u ovoj vožnji`],
  [/^(.+) is the driver of this ride$/, (m) => `${m[1]} je vozač ove vožnje`],
  [/^(.+) only has (\d+) passenger seats$/, (m) => `${m[1]} ima samo ${srSeats(Number(m[2]))} za putnike`],
  [/^(\d+) passengers already joined; seats cannot go below that$/, (m) => `Već upisanih: ${srPassengers(Number(m[1]))}; broj mesta ne može biti manji od toga`],
  [/^(.+) is already in the pool \((.+)\)$/, (m) => `${m[1]} je već u voznom parku (${m[2]})`],
  [/^(.+) is used by (\d+) ride\(s\); retire it instead of deleting it$/, (m) => `${m[1]} se koristi u ${srPlural(Number(m[2]), 'vožnji', 'vožnje', 'vožnji')}; povuci ga umesto brisanja`],
  [
    /^(.+)'s ride on (\S+) already offers (\d+) seats in this car; lower that ride first$/,
    (m) => `Vožnja za ${m[2]} (${m[1]}) već nudi ${srSeats(Number(m[3]))} u ovom autu; prvo smanji tu vožnju`,
  ],
  [
    /^That corporate car is already booked by (.+) from (\d\d:\d\d)(?: to (\d\d:\d\d))? that day(?: \((\S+)\))?$/,
    (m) => `Taj zajednički auto je ${m[4] ? `${m[4]} ` : 'tog dana '}već zauzet: ${m[1]}, od ${m[2]}${m[3] ? ` do ${m[3]}` : ''}`,
  ],
  [/^Pickup must be the ride's origin or one of its stops$/, () => 'Mesto ulaska mora biti polazak ili jedno od mesta ulaska ove vožnje'],
  [/^A pickup point cannot be the destination$/, () => 'Mesto ulaska ne može biti odredište'],
  [/^The driver does not take new pickup points on this ride$/, () => 'Vozač na ovoj vožnji ne prima nova mesta ulaska'],
  [/^(.+) is already on this ride's route$/, (m) => `${m[1]} je već na putu ove vožnje`],
  [/^This ride already has (\d+) pickup points$/, (m) => `Ova vožnja već ima ${m[1]} mesta ulaska`],
  [/^Only the passenger or the driver can change this booking$/, () => 'Ovu rezervaciju može da izmeni samo taj putnik ili vozač'],
  [/^Push notifications are not configured on this server$/, () => 'Obaveštenja nisu podešena na ovom serveru'],
  // Accounts (app/auth.py, app/routers/auth.py).
  [/^Wrong username or password$/, () => 'Pogrešno korisničko ime ili lozinka'],
  [/^That username is taken$/, () => 'To korisničko ime je zauzeto'],
  [/^Joining needs the link from your admin$/, () => 'Za pridruživanje treba link od administratora'],
  [/^No Karpul goes by that name$/, () => 'Nijedan Karpul se ne zove tako'],
  [/^Not ours$/, () => 'Nije naše'],
  [/^Sign-up is closed here\. Ask an admin to add you$/, () => 'Prijava je ovde zatvorena. Zamoli administratora da te doda'],
  [/^Sign-up is open, link or closed$/, () => 'Prijava je otvorena, preko linka ili zatvorena'],
  [/^That sign-in link has expired\. Sign in again$/, () => 'Link za prijavu je istekao. Prijavi se ponovo'],
  [/^This Karpul has no address of its own$/, () => 'Ovaj Karpul nema svoju adresu'],
  [/^Another account already goes by (.+)$/, (m) => `Drugi nalog se već zove ${m[1]}`],
  [/^Your session has expired; sign in again$/, () => 'Prijava je istekla, prijavi se ponovo'],
  [/^Sign in first$/, () => 'Prvo se prijavi'],
  [/^Too many attempts; try again in (\d+) min$/, (m) => `Previše pokušaja; pokušaj ponovo za ${m[1]} min`],
  [/^This reset link has expired or was already used$/, () => 'Ovaj link je istekao ili je već iskorišćen'],
  [/^No account has that username$/, () => 'Nijedan nalog nema to korisničko ime'],
  [/^This request has expired or was withdrawn; ask again$/, () => 'Ovaj zahtev je istekao ili je povučen; zatraži ponovo'],
  [/^That request was withdrawn or has expired$/, () => 'Taj zahtev je povučen ili je istekao'],
  // Admins (app/admin.py, routers/admin.py).
  [/^Only an admin can do that$/, () => 'To može samo administrator'],
  [/^Account not found$/, () => 'Nalog nije pronađen'],
  [/^(.+) is an admin by the server's configuration \(KARPUL_ADMINS\)$/, (m) => `${m[1]} je administrator po podešavanju servera (KARPUL_ADMINS)`],
  [/^There has to be at least one admin$/, () => 'Mora postojati bar jedan administrator'],
  [/^You cannot delete your own account$/, () => 'Ne možeš obrisati sopstveni nalog'],
  // Profile photos (routers/photos.py).
  [/^A photo has to be a JPEG, PNG or WebP image$/, () => 'Fotografija mora biti slika u formatu JPEG, PNG ili WebP'],
  [/^The photo is too big$/, () => 'Fotografija je prevelika'],
  [/^Photo not found$/, () => 'Fotografija nije pronađena'],
  // The waiting list, the thread and the requests (routers/rides.py, routers/requests.py).
  [/^You drive this ride$/, () => 'Ti voziš ovu vožnju'],
  [/^You are already in this car$/, () => 'Već si u ovom autu'],
  [/^You are already waiting for this car$/, () => 'Već čekaš mesto u ovom autu'],
  [/^There are free seats; get in instead$/, () => 'Ima slobodnih mesta; uđi umesto da čekaš'],
  [/^Not on the waiting list$/, () => 'Nije na listi čekanja'],
  [/^Only the person waiting or the driver can do that$/, () => 'To može samo onaj ko čeka ili vozač'],
  [/^Message not found$/, () => 'Poruka nije pronađena'],
  [/^Only the author or the driver can remove this message$/, () => 'Poruku može da ukloni samo onaj ko ju je napisao ili vozač'],
  [/^Only the driver can say the ride is running late$/, () => 'Samo vozač može da javi da vožnja kasni'],
  [/^A ride can only run late on its own day$/, () => 'Kašnjenje se javlja samo na dan vožnje'],
  [/^Only the passenger can say they are at the pickup point$/, () => 'Samo putnik može da javi da je na mestu ulaska'],
  [/^You can only be at the pickup point on the day of the ride$/, () => 'Na mestu ulaska možeš biti samo na dan vožnje'],
  [/^Only the driver or an admin can say who did not turn up$/, () => 'Samo vozač ili administrator može da upiše ko se nije pojavio'],
  [/^This ride has not left yet$/, () => 'Ova vožnja još nije krenula'],
  [/^Passkey not found$/, () => 'Pristupni ključ nije pronađen'],
  [/^That passkey could not be added; try again$/, () => 'Pristupni ključ nije dodat; pokušaj ponovo'],
  [/^That passkey is already added$/, () => 'Taj pristupni ključ je već dodat'],
  [/^That passkey did not work here; sign in with your password$/, () => 'Taj pristupni ključ ovde ne radi; prijavi se lozinkom'],
  [/^An account holds (\d+) passkeys at most; remove one first$/, (m) => `Nalog može imati najviše ${m[1]} pristupnih ključeva; prvo ukloni jedan`],
  [/^Ride request not found$/, () => 'Zahtev za prevoz nije pronađen'],
  [/^Someone already answered that request$/, () => 'Neko je već odgovorio na taj zahtev'],
  [/^That is your own request$/, () => 'To je tvoj zahtev'],
  [/^The ride has to be on the requested day$/, () => 'Vožnja mora biti na traženi dan'],
  [/^Offer at least one seat to take the person who asked$/, () => 'Ponudi bar jedno mesto da povezeš onog ko je tražio'],
  [/^That day is already over$/, () => 'Taj dan je već prošao'],
  [/^Ask for a ride at most three months ahead$/, () => 'Prevoz možeš tražiti najviše tri meseca unapred'],
  [/^You already have (\d+) open requests$/, (m) => `Već imaš ${srPlural(Number(m[1]), 'otvoren zahtev', 'otvorena zahteva', 'otvorenih zahteva')}`],
  [/^Only the person who asked can withdraw a request$/, () => 'Zahtev može da povuče samo onaj ko ga je postavio'],
  [/^Calendar not found$/, () => 'Kalendar nije pronađen'],
  [/^endpoint must be an https URL$/, () => 'Adresa za obaveštenja mora biti https'],
  [/^Wrong current password$/, () => 'Trenutna lozinka nije tačna'],
  [/^must be at least (\d+) characters$/, (m) => `mora imati najmanje ${m[1]} znakova`],
  [/^must be a phone number$/, () => 'mora biti broj telefona'],
  [/^current_password is required to set a new password$/, () => 'Za novu lozinku upiši i trenutnu'],
  [
    /^3 to 32 characters: lowercase letters, digits, dot, dash or underscore, starting and ending with a letter or digit$/,
    () => 'Od 3 do 32 znaka: mala slova, cifre, tačka, crtica ili donja crta; počinje i završava se slovom ili cifrom',
  ],
  [/^repeat_until must not be before ride_date$/, () => 'Kraj ponavljanja ne može biti pre dana vožnje'],
  [/^repeat_until may be at most (\d+) weeks after ride_date$/, (m) => `Ponavljanje može trajati najviše ${srPlural(Number(m[1]), 'sedmicu', 'sedmice', 'sedmica')}`],
  [/^at most (\d+) extra pickup points$/, (m) => `Najviše ${m[1]} dodatna mesta ulaska`],
  [/^a pickup point may have at most (\d+) characters$/, (m) => `Mesto ulaska može imati najviše ${m[1]} znakova`],
  // The bus (routers/buses.py, schemas.py).
  [/^Bus line not found$/, () => 'Autobuska linija nije pronađena'],
  [/^Bus provider not found$/, () => 'Prevoznik nije pronađen'],
  [/^Announcement not found$/, () => 'Obaveštenje nije pronađeno'],
  [/^Take a seat at most three months ahead$/, () => 'Mesto možeš zauzeti najviše tri meseca unapred'],
  // A colleague's trip by train or bus (routers/trips.py).
  [/^Trip not found$/, () => 'Put nije pronađen'],
  [/^Only whoever posted the trip can change it$/, () => 'Put može da menja samo onaj ko ga je objavio'],
  [/^Post a trip at most three months ahead$/, () => 'Put možeš da objaviš najviše tri meseca unapred'],
  [/^That time has already passed$/, () => 'To vreme je već prošlo'],
  [/^That trip has already left$/, () => 'Taj polazak je već prošao'],
  [/^It is your own trip$/, () => 'To je tvoj put'],
  [/^You are already coming along$/, () => 'Već ideš'],
  [/^You are not on that trip$/, () => 'Ne ideš na taj put'],
  [/^That bus does not run that day$/, () => 'Taj autobus ne vozi tog dana'],
  [/^That bus has already left$/, () => 'Taj autobus je već otišao'],
  [/^That bus is cancelled that day$/, () => 'Taj autobus je otkazan tog dana'],
  [/^You already have a seat on that bus$/, () => 'Već imaš mesto u tom autobusu'],
  [/^The bus is full$/, () => 'Autobus je pun'],
  [/^You have no seat on that bus$/, () => 'Nemaš mesto u tom autobusu'],
  [/^Another bus provider already goes by (.+)$/, (m) => `Već postoji prevoznik pod nazivom ${m[1]}`],
  [/^(.+) still has bus lines; remove them first$/, (m) => `Prevoznik ${m[1]} još ima linije; prvo njih ukloni`],
  [
    /^(\d+) people already have a seat on (\S+); the bus cannot have fewer seats$/,
    (m) => `Dana ${m[2]} mesto već ima ${srPlural(Number(m[1]), 'osoba', 'osobe', 'osoba')}; autobus ne može imati manje mesta`,
  ],
  [/^This link does not work any more; ask the office for a new one$/, () => 'Ovaj link više ne radi; zatraži novi od kancelarije'],
  [/^Pick at least one day of the week$/, () => 'Izaberi bar jedan dan u sedmici'],
  [/^at most (\d+) stops on a bus line$/, (m) => `Autobuska linija može imati najviše ${m[1]} usputne stanice`],
  [/^arrival_time must be after departure_time$/, () => 'Vreme dolaska mora biti posle polaska'],
  [/^Pick the day this is about$/, () => 'Izaberi dan na koji se odnosi'],
  [/^Say how many minutes late the bus is$/, () => 'Upiši koliko minuta autobus kasni'],
  [/^Write what the announcement says$/, () => 'Napiši šta obaveštenje kaže'],
  // Pydantic (schemas.py), possibly prefixed with the field by api.ts: "origin: must not be empty".
  [/^return_time must be after departure_time$/, () => 'Vreme povratka mora biti posle polaska'],
  [/^corporate_car_id is required for a corporate car$/, () => 'Izaberi zajednički auto'],
  [/^car_name is required for an own car$/, () => 'Upiši koji je auto'],
]

const SR_FIELDS: Record<string, string> = {
  origin: 'Mesto polaska',
  destination: 'Odredište',
  car_name: 'Auto',
  driver_name: 'Vozač',
  passenger_name: 'Ime putnika',
  notes: 'Napomene',
  name: 'Naziv',
  plate: 'Tablice',
  passenger_seats: 'Mesta za putnike',
  seats: 'Mesta za putnike',
  ride_date: 'Dan',
  departure_time: 'Vreme polaska',
  return_time: 'Vreme povratka',
  stops: 'Mesta ulaska',
  distance_km: 'Razdaljina',
  chip_in: 'Doprinos',
  repeat_until: 'Ponavljanje do',
  pickup: 'Mesto ulaska',
  username: 'Korisničko ime',
  phone: 'Mobilni telefon',
  first_name: 'Ime',
  last_name: 'Prezime',
  password: 'Lozinka',
  new_password: 'Nova lozinka',
  current_password: 'Trenutna lozinka',
  login: 'Korisničko ime ili mejl',
  request_date: 'Dan',
  body: 'Poruka',
  note: 'Napomena',
  token: 'Link',
  arrival_time: 'Vreme dolaska',
  days: 'Dani',
  day: 'Dan',
  delay_minutes: 'Kašnjenje',
  provider_id: 'Prevoznik',
}

const SR_FIELD_MSGS: [RegExp, string][] = [
  [/^must not be empty$/, 'ne sme biti prazno'],
  [/^Field required$/, 'je obavezno'],
  [/^Input should be greater than or equal to (\d+)$/, 'mora biti najmanje $1'],
  [/^Input should be less than or equal to (\d+)$/, 'može biti najviše $1'],
  [/^String should have at most (\d+) characters$/, 'može imati najviše $1 znakova'],
  [/^String should have at least (\d+) characters$/, 'mora imati najmanje $1 znakova'],
]

function srWhole(message: string): string | null {
  for (const [re, fn] of SR_API_ERRORS) {
    const m = message.match(re)
    if (m) return fn(m)
  }
  for (const [re, sr] of SR_FIELD_MSGS) {
    if (re.test(message)) return message.replace(re, sr)
  }
  return null
}

function srApiError(message: string): string {
  // Several server texts have a "; " of their own ("Your session has expired;
  // sign in again"), so the message is tried whole before it is split.
  const whole = srWhole(message)
  if (whole !== null) return whole
  // A weekly series names the day that failed at the end: "<text> (2026-12-12)".
  const day = message.match(/^(.+) \((\d{4}-\d{2}-\d{2})\)$/)
  if (day) {
    const head = srWhole(day[1])
    if (head !== null) return `${head} (${day[2]})`
  }
  // api.ts joins several validation errors with "; ", each "field: text".
  return message
    .split('; ')
    .map((part) => {
      const known = srWhole(part)
      if (known !== null) return known
      const field = part.match(/^([a-z_]+): (.+)$/)
      if (field) {
        const label = SR_FIELDS[field[1]] ?? field[1]
        for (const [re, sr] of SR_FIELD_MSGS) {
          if (re.test(field[2])) return `${label} ${field[2].replace(re, sr)}`
        }
        return `${label}: ${srApiError(field[2])}`
      }
      return part
    })
    .join('; ')
}

const sr: Messages = {
  documentTitle: 'Karpul · zajednička vožnja',

  common: {
    save: 'Sačuvaj',
    cancel: 'Otkaži',
    done: 'Gotovo',
    delete: 'Obriši',
    remove: 'Ukloni',
    add: 'Dodaj',
    edit: 'Izmeni',
    continue: 'Nastavi',
    close: 'Zatvori',
    loading: 'Učitavanje…',
    saving: 'Čuvanje…',
    checking: 'Provera…',
    removing: 'Uklanjanje…',
    today: 'Danas',
    tomorrow: 'Sutra',
    open: 'Otvori',
    choose: 'Izaberi…',
    menu: 'Meni',
    language: 'Jezik',
    somethingWrong: 'Nešto nije u redu',
    copy: 'Kopiraj link',
    back: 'Nazad',
    clear: 'Obriši',
  },

  theme: { label: 'Izgled', light: 'Svetlo', dark: 'Tamno', system: 'Automatski' },

  live: {
    label: { connecting: 'Povezivanje', live: 'Uživo', offline: 'Van mreže' },
    title: {
      connecting: 'Povezivanje sa tablom…',
      live: 'Izmene koje naprave drugi pojavljuju se ovde odmah.',
      offline: 'Ažuriranje uživo ne radi; tabla se sama osvežava na svakih 30 s dok se ne vrati.',
    },
  },

  view: { label: 'Prikaz', upcoming: 'Vožnje', day: 'Automobili', you: 'Ti', week: 'Sedmica' },

  plan: {
    label: 'Plan dana',
    prevDay: 'Prethodni dan',
    nextDay: 'Sledeći dan',
    ownCars: 'Sopstveni automobili na putu',
    freeAllDay: 'Slobodan ceo dan',
    booked: 'Zauzet ceo dan',
    freeFrom: (time) => `Slobodan od ${time}`,
    freeBetween: (from, to) => `Slobodan ${from}–${to}`,
    from: (time) => `od ${time}`,
    taken: (when) => `Zauzet ${when}`,
    takenBy: (when, who) => `Zauzet ${when} (${who})`,
    until: (time) => `do ${time}`,
    freeToo: (when) => `slobodan ${when}`,
    you: 'Ti',
    pin: (time) => `Uzmi ga u ${time}`,
    bookCar: 'Rezerviši',
    edit: (driver) => `Izmeni vožnju (vozi ${driver})`,
    barLabel: (driver, when, origin, destination, pax) => `${driver}, ${when}, ${origin} do ${destination}, ${srPassengers(pax)}`,
    book: (car, from, to) => `Rezerviši ${car}, slobodno od ${from} do ${to}`,
    pick: 'Dodirni vožnju na planu da je otvoriš ovde.',
    shape: 'Prikaz dana',
    clock: 'Časovnik',
    timeline: 'Raspored',
    map: 'Mapa',
    overview: 'Ceo dan',
  },

  newRide: {
    button: 'Nova vožnja',
    title: 'Nova vožnja',
    shared: 'Zajednički auto',
    sharedHint: 'Voziš jedan od zajedničkih automobila',
    own: 'Moj auto',
    ownHint: 'Voziš ti, kolege idu s tobom',
    ask: 'Treba mi mesto',
    askHint: 'Vozi neko drugi',
    bus: 'Zajednički autobus',
    busHint: 'Mesto u naručenom autobusu',
    trip: 'Vozom ili autobusom',
    tripHint: 'Javi kad ideš, kolege ti se pridruže',
  },

  next: {
    label: 'Sledeća',
    youDrive: 'Voziš ti.',
    inCar: (n) => (n === 0 ? 'Još niko nije ušao.' : `${srPassengers(n)} u autu.`),
    drives: (name) => `Vozi ${name}.`,
    getIn: (place) => `Ulaziš: ${place}.`,
    open: 'Otvori vožnju',
  },

  sidebar: {
    cars: 'Zajednički automobili',
    people: 'Ljudi',
    places: 'Mesta',
    guide: 'Vodič za zajednički auto',
    closeMenu: 'Zatvori meni',
    admin: 'Upravljanje',
    settings: 'Podešavanja',
    help: 'Pomoć',
  },

  install: {
    title: 'Instaliraj Karpul',
    body: 'Otvara se sa početnog ekrana kao svaka druga aplikacija, preko celog ekrana i bez interneta.',
    go: 'Instaliraj',
    later: 'Ne sada',
    gotIt: 'U redu',
    iosShare: 'Dodirnite Deli u traci pregledača',
    iosAdd: 'Izaberite Dodaj na početni ekran',
    menu: 'Instaliraj aplikaciju',
    done: 'Karpul je na početnom ekranu',
  },

  pushCard: {
    title: 'Uključi obaveštenja',
    body: 'Saznaj kad neko uđe u tvoj auto, kad ostaneš bez mesta, kad se vožnja promeni ili kad je vreme za polazak.',
    go: 'Uključi',
    later: 'Ne sada',
    blocked: 'Pregledač je blokirao obaveštenja. Dozvoli ih u podešavanjima sajta.',
  },

  myRides: {
    title: 'Tvoje vožnje',
    thisMonth: 'Ovog meseca',
    allTime: 'Ukupno',
    driven: 'Vozio/la',
    ridden: 'Vozio/la se',
    carried: 'Prevezenih ljudi',
    km: 'km zajedno',
    kmHint: 'Razdaljine u jednom smeru kako su ih vozači upisali; vožnja bez razdaljine računa se kao 0.',
    period: 'Period',
    rank: {
      parked: 'Još u garaži',
      shotgun: 'Profesionalni suvozač',
      solo: 'Solo vozač',
      chauffeur: 'Šofer ekipe',
      both: 'Malo vozač, malo putnik',
      bus: 'Jednočlani gradski prevoz',
    },
    quietMonth: 'Miran mesec za sada. Sedišta te čekaju.',
    quietAll: 'Ovde još nema ničega. Brojanje kreće od prve vožnje.',
    impactNone: 'Još ništa nije skinuto s puta. Svako podeljeno mesto je jedan auto koji ostaje kod kuće.',
    impactRuns: (n) => `Kao da ${n}× niko nije morao da vozi od Beograda do Novog Sada.`,
    impact: 'Manje na putu',
    carKm: 'ušteđenih km autom',
    co2: 'kg CO₂ manje',
    fuel: 'litara goriva manje',
    fuelRsd: (amount) => `oko ${amount} po zvaničnoj ceni`,
    impactHint: 'Svaki putnik je jedan auto koji je ostao kod kuće, a vožnja se deli pola-pola između vozača i putnika. Oko 0,17 kg CO₂ i 7 l na 100 km, prosečan auto.',
    history: 'Prošle vožnje',
    noHistory: 'Još nema prošlih vožnji.',
    feed: 'Kalendar',
    feedHint: 'Pretplati se u aplikaciji za kalendar. Ko ima ovu adresu, vidi tvoje vožnje.',
    feedNew: 'Nova adresa',
    feedNewHint: 'Stara adresa prestaje da radi.',
    feedChanged: 'Adresa kalendara je promenjena. Pretplati se na novu.',
    asDriver: 'Vozač',
    asPassenger: 'Putnik',
    pax: srPassengers,
    route: (origin, destination) => `${origin} do ${destination}`,
  },

  notif: {
    title: 'Obaveštenja',
    stateOn: 'Uključena',
    stateOff: 'Isključena',
    offHere: 'Obaveštenja su isključena',
    enable: 'Uključi',
    disable: 'Isključi',
    push: 'Push obaveštenja',
    on: 'Uključeno, za ovaj pregledač.',
    off: 'Isključeno.',
    kinds: 'O čemu da te obaveštavamo',
    kindsOff: 'Važi kada uključiš obaveštenja.',
    category: {
      seats: ['Mesta', 'Neko uđe ili izađe, pridruži ti se u vozu, ili se oslobodi mesto za tebe. Kad ostaneš bez mesta, obaveštenje stiže uvek'],
      changes: ['Izmene vožnji', 'Vožnja u kojoj si se pomeri, kasni ili ukloni, ili te upišu kao vozača'],
      reminders: ['Podsetnici', 'Pre polaska, i da upišeš kilometražu kad se zajednički auto vrati'],
      messages: ['Poruke', 'Neko napiše nešto u razgovoru tvoje vožnje'],
      requests: ['Zahtevi za prevoz', 'Neko traži prevoz na putu koji voziš, ili ti vozač ponudi prevoz koji si tražio/la'],
      bus: ['Zajednički autobus', 'Prevoznik javi nešto o autobusu kojim ideš. Kad je autobus otkazan, obaveštenje stiže uvek'],
      approvals: ['Odobrenja zajedničkog auta', 'Zahtev preko dozvoljenog i odgovor na tvoj'],
      cars: ['Prijave o zajedničkom autu', 'Neko prijavi problem sa zajedničkim autom, ili autu ističe registracija ili dolazi servis'],
    },
    lead: 'Pre polaska',
    leadChoice: (minutes) => `${minutes} min`,
    device: 'Na ovom uređaju',
    updates: 'Obaveštenje o novoj verziji',
    updatesHint: 'Kartica i munja kada je spremno ažuriranje. Kad je isključeno, aplikacija se ažurira sama sledeći put kada je otvoriš.',
    unsupported: 'Ovaj pregledač ne može da prikazuje obaveštenja. Na iPhone-u prvo dodaj Karpul na početni ekran, pa pokušaj ponovo.',
    unavailable: 'Obaveštenja nisu podešena na ovom serveru.',
    denied: 'Pregledač je blokirao obaveštenja za ovaj sajt. Dozvoli ih u podešavanjima sajta, pa pokušaj ponovo.',
    test: {
      title: 'Proba',
      send: 'Pošalji mi probno',
      sending: 'Šaljem…',
      browser: 'Ovaj pregledač',
      permission: 'Dozvola',
      permissionValue: { granted: 'dozvoljeno', denied: 'blokirano', default: 'još nije traženo', 'n/a': 'ovde nema push obaveštenja' },
      worker: 'Service worker',
      subscribed: 'Prijavljen',
      yes: 'da',
      no: 'ne',
      serverOff: 'Server nema push ključ, pa se ništa ne šalje.',
      none: 'Nijedan tvoj pregledač nije prijavljen. Uključi obaveštenja iznad, pa probaj ponovo.',
      thisDevice: 'ovaj uređaj',
      delivered: (ms) => `Predato, ${ms} ms`,
      failed: (status) => `Odbijeno (${status})`,
      gone: 'Push servis ga više ne zna, uklonjen',
      error: (detail) => `Nije stiglo: ${detail}`,
      notHere: 'Ovaj pregledač nije među njima: uključi obaveštenja iznad.',
      after: 'Predato znači da ga je push servis primio. Ako se onda ništa ne pojavi, telefon ga je zadržao: proveri sistemska podešavanja obaveštenja za Karpul ili pregledač.',
    },
  },

  support: {
    title: 'Kontakt za podršku',
    call: 'Pozovi',
    email: 'Pošalji mejl',
    stuck: 'Nešto ne radi?',
    topics: {
      car: { title: 'Problemi sa autom', body: 'Auto neće da se puni, upali ili otključa, lampica upozorenja, oštećenje, kartica za punjenje.' },
      app: { title: 'Problemi sa aplikacijom', body: 'Karpul prikazuje nešto pogrešno, ne da prijavu ili rezervaciju, ili se ruši.' },
      org: { title: 'Organizaciona pitanja', body: 'Ko sme da uzme zajednički auto, pravila, odobrenja i sve ostalo oko dogovora.' },
    },
  },

  donate: {
    title: 'Podrži Karpul',
    hint: 'Skeniraj ga opcijom IPS skeniraj u aplikaciji svoje banke.',
    amount: 'Iznos',
    dinars: (n) => `${n} RSD`,
    qrLabel: (n) => `IPS QR kod za ${n} RSD`,
    payee: 'Primalac',
    account: 'Račun',
    copy: 'Kopiraj broj računa',
    copied: 'Kopirano',
  },

  carMail: {
    title: 'Javite kancelariji',
    to: 'Za',
    cc: 'Cc',
    open: 'Otvori u mejlu',
    loading: 'Tražimo administratore…',
    alreadySent: 'Već sam poslao/la',
    sent: 'Poslao/la sam',
    notYet: 'Još nisam',
    approved: (car: string, day: string) => `Odobren je ${car} za ${day}. Kancelarija još ne zna:`,
    later: 'Dok ne potvrdiš da je otišao, vožnja će te podsećati.',
  },

  feedback: {
    title: 'Prijavi grešku ili pošalji predlog',
    kind: 'Šta je u pitanju',
    bug: 'Greška',
    idea: 'Predlog',
    bugLabel: 'Šta nije u redu',
    ideaLabel: 'Tvoj predlog',
    bugPlaceholder: 'Šta si uradio/la, šta si očekivao/la i šta se desilo umesto toga.',
    ideaPlaceholder: 'Šta bi Karpul učinilo boljim za tebe?',
    send: 'Pošalji',
    hint: 'Otvara tvoju aplikaciju za mejl sa spremnom porukom. Ime naloga, pregledač i veličina ekrana idu uz nju, da bi se problem lakše našao.',
  },

  auth: {
    tagline: 'Vožnje koje kolege dele, na jednom mestu.',
    signIn: 'Prijava',
    signUp: 'Otvori nalog',
    signInTab: 'Prijava',
    signUpTab: 'Registracija',
    login: 'Korisničko ime',
    username: 'Korisničko ime',
    usernameHint: 'Mala slova, cifre, tačka, crtica ili donja crta.',
    phone: 'Mobilni telefon',
    phoneHint: 'Vidi se na vožnjama koje voziš, da te putnici mogu pozvati.',
    optional: 'nije obavezno',
    firstName: 'Ime',
    lastName: 'Prezime',
    password: 'Lozinka',
    passwordHint: 'Najmanje 8 znakova.',
    repeatPassword: 'Ponovi lozinku',
    passwordMismatch: 'Lozinke se ne poklapaju.',
    showPassword: 'Prikaži lozinku',
    hidePassword: 'Sakrij lozinku',
    submitSignIn: 'Prijavi me',
    submitSignUp: 'Otvori nalog',
    working: 'Samo trenutak…',
    switchToSignUp: 'Nemaš nalog? Registruj se',
    switchToSignIn: 'Već imaš nalog? Prijavi se',
    fillIn: 'Popuni sva polja da nastaviš.',
    forgot: 'Zaboravio/la si lozinku?',
    passkey: 'Prijavi me pristupnim ključem',
  },

  passkeys: {
    title: 'Pristupni ključevi',
    hint: 'Prijavi se otiskom prsta, licem ili zaključavanjem ekrana ovog uređaja umesto lozinkom. Lozinka i dalje važi.',
    add: 'Dodaj pristupni ključ na ovom uređaju',
    adding: 'Čekam uređaj…',
    added: 'Pristupni ključ je dodat',
    remove: 'Ukloni',
    removeNamed: (name) => `Ukloni pristupni ključ ${name}`,
    removed: 'Pristupni ključ je uklonjen',
    unnamed: 'Pristupni ključ',
    madeOn: (date) => `Dodat ${date}`,
    usedOn: (date) => `poslednji put korišćen ${date}`,
    neverUsed: 'još nije korišćen',
    exists: 'Ovaj uređaj već ima pristupni ključ za tvoj nalog.',
    unsupported: 'Ovaj pregledač ili uređaj ne podržava pristupne ključeve.',
  },

  forgot: {
    title: 'Zaboravljena lozinka',
    submit: 'Zatraži novu od administratora',
    waiting: 'Zatraženo. Administrator će to uskoro pogledati; Karpul možeš zatvoriti, ovaj ekran se vraća.',
    codeLabel: (code) => `Tvoj kod: ${code}`,
    codeHint: 'Ako te administrator pita, pročitaj mu ovaj kod. Nikome drugom ga ne daj.',
    withdraw: 'Setio/la sam se',
    approved: 'Administrator je odobrio. Izaberi novu lozinku.',
    declined: 'Administrator je odbio. Razgovaraj sa njim ili zatraži ponovo.',
    gone: 'Ovaj zahtev je istekao ili ga je zamenio noviji.',
    again: 'Zatraži ponovo',
  },
  reset: {
    title: 'Nova lozinka',
    greeting: (name) => `Zdravo, ${name}. Izaberi novu lozinku; svi pregledači prijavljeni na tvoj nalog biće odjavljeni.`,
    newPassword: 'Nova lozinka',
    submit: 'Postavi lozinku',
    expired: 'Ovaj link je istekao ili je već iskorišćen. Zatraži novi od administratora.',
    backToSignIn: 'Nazad na prijavu',
  },

  offline: {
    title: 'Nema veze',
    asOf: (when) => `Tvoje vožnje kako ih je Karpul poslednji put video, ${when}:`,
    none: (when) => `Kad je Karpul poslednji put gledao, ${when}, nisi imao/la predstojećih vožnji.`,
    youDrive: 'Ti voziš',
    drives: (name) => `Vozi ${name}`,
    getIn: (place) => `Ulaziš: ${place}`,
    withYou: (names) => `Sa tobom: ${names}`,
    nobodyYet: 'Niko drugi u autu',
    call: (name) => `Pozovi: ${name}`,
    retry: 'Pokušaj ponovo',
    more: (n) => `i još ${n} kasnije`,
  },

  account: {
    title: 'Tvoj nalog',
    handle: (handle: string) => `@${handle}`,
    nameSection: 'Tvoje ime',
    phoneSection: 'Mobilni telefon',
    passwordSection: 'Lozinka',
    currentPassword: 'Trenutna lozinka',
    newPassword: 'Nova lozinka',
    passwordHint: 'Promena lozinke odjavljuje tvoje ostale pregledače.',
    changePassword: 'Promeni lozinku',
    saved: 'Nalog je izmenjen',
    signOut: 'Odjavi se',
    signingOut: 'Odjava…',
    memberSince: (date: string) => `Na Karpulu od ${date}`,
    otherBrowsers: 'Ostali pregledači',
    signOutOthers: 'Odjavi me svuda drugde',
    othersSignedOut: (n) =>
      n === 0 ? 'Nijedan drugi pregledač nije bio prijavljen.' : `Odjavljeno: ${srPlural(n, 'pregledač', 'pregledača', 'pregledača')}.`,
    addPhoto: 'Dodaj fotografiju',
    changePhoto: 'Promeni fotografiju',
    removePhoto: 'Ukloni fotografiju',
    photoHint: 'Svi prijavljeni na Karpul je vide pored tvog imena.',
    photoUnreadable: 'Ta datoteka ne može da se pročita kao slika.',
    photoSaving: 'Čuvam fotografiju…',
    usePhoto: 'Koristi ovu fotografiju',
    cropArea: 'Isecanje fotografije. Pomeri je prevlačenjem ili strelicama, uvećaj sa + i −.',
    cropZoom: 'Uvećanje',
    cropHint: 'Kvadrat je ono što se čuva; krug je ono što se vidi pored tvog imena.',
  },


  detail: {
    editShort: 'Izmeni',
    duplicate: 'Dupliraj vožnju',
    removeRide: 'Ukloni vožnju',
    duplicateMine: 'Dupliraj kao moju vožnju',
    driver: 'Vozač',
    callDriver: 'Pozovi vozača',
    lateAsk: 'Kasniš?',
    lateChoice: (minutes) => `${minutes} min`,
    lateTell: (minutes) => `Javi putnicima da kasniš ${minutes} min`,
    imHere: 'Na mestu sam ulaska',
    here: 'Na mestu ulaska',
    notHere: 'Ipak nisam tu',
    didNotTurnUp: 'Nije se pojavio/la',
    noShow: 'Nije se pojavio/la',
    turnedUp: 'Ipak se pojavio/la',
    you: 'Ti',
    rideOptions: 'Opcije vožnje',
    leaves: 'Polazi',
    returns: 'Vraća se',
    oneWay: 'U jednom smeru',
    from: 'Od:',
    to: 'Do:',
    companyCar: 'Zajednički auto',
    ownCar: 'Sopstveni auto',
    howTo: 'Kako se puni i vozi',
    passengersTitle: 'Putnici u ovom autu',
    openListTitle: 'Vozač dozvoljava putnicima da dodaju i uklanjaju jedni druge',
    openList: 'Otvorena lista',
    privateRide: 'Privatna',
    privateTitle: 'Ovu vožnju vide samo vozačevi gosti',
    nobodyRode: 'Niko se nije vozio.',
    noSeatsOffered: 'Nema ponuđenih mesta za putnike.',
    noPassengers: 'Još nema putnika.',
    getIn: 'Uđi u ovaj auto',
    tapSeat: 'Dodirni da zauzmeš mesto',
    switchTo: 'Pređi u ovaj auto',
    switchHint: (first) => `Za ovaj dan izlaziš iz auta koji vozi ${first}.`,
    share: 'Podeli vožnju',
    shareText: (driver, origin, destination, when) => `${driver} vozi ${origin} do ${destination}, ${when}.`,
    addToCalendar: 'Dodaj u kalendar',
    removeFollowing: 'Ukloni ovu i sledeće vožnje',
    weekly: 'Nedeljno',
    awaiting: 'Čeka odobrenje',
    approved: 'Odobreno',
    approvalAsk: (driver) => `${driver} traži zajednički auto preko svog jednog nedeljno. Ti odlučuješ.`,
    needsDriver: 'Traži se vozač',
    changeAsk: (driver) => `${driver} želi da izmeni vožnju:`,
    changeYours: 'Pitao/la si putnike za ovu izmenu:',
    changeWaiting: (names) => `Čeka se: ${names}`,
    changeYouAgreed: 'Složio/la si se.',
    agree: 'Slažem se',
    withdraw: 'Povuci',
    noReturn: 'bez povratka',
    suggestAsk: (name) => `${name} predlaže drugo vreme:`,
    suggestYours: 'Predložio/la si drugo vreme:',
    suggestWaiting: (driver) => `Čeka se odgovor: ${driver}`,
    suggestFrom: (name) => `Predlog: ${name}`,
    accept: 'Prihvati',
    suggest: 'Predloži drugo vreme',
    suggestTitle: 'Predloži drugo vreme',
    suggestSend: 'Pošalji vozaču',
    suggestHint: 'Vozač odlučuje; ako prihvati, pitaju se i ostali putnici.',
    takeOverAsk: (driver) => `${driver} ne može da vozi. Hoćeš li ti da preuzmeš auto?`,
    takeOverWait: (driver) => `${driver} ne može da vozi. Putnici su pitani da li će neko od njih.`,
    takeOver: 'Ja ću voziti',
    takeOverAdmin: (driver) => `${driver} ne može da vozi, a nijedan putnik još nije preuzeo auto.`,
    driverDeadline: (time, day) =>
      `Ako niko ne preuzme auto do ${day === 'today' ? 'danas' : day === 'tomorrow' ? 'sutra' : day} u ${time}, vožnja se otkazuje i auto je ponovo slobodan.`,
    pickDriver: 'Izaberi vozača',
    giveCar: 'Predaj auto putniku',
    giveCarAsk: 'Ko preuzima volan?',
    handOverAsk: 'Ne ideš? Predaj auto nekom putniku, da ostali ipak stignu.',
    nobodyDrives: 'Niko ne može da vozi: ukloni vožnju',
    findDriver: 'Pronađi vozača',
    cancelDriverless: 'Otkaži vožnju',
    unconfirmed: 'Nije potvrđena',
    confirmAsk: 'Ova vožnja je upisana iz papirnog dnevnika zajedničkog auta. Dok je ne potvrdiš, niko drugi ne može da uđe.',
    officeMailAsk: 'Kancelarija još nije dobila mejl za ovaj auto.',
    officeMailAskFor: (driver: string) => `${driver} još nije poslao/la kancelariji mejl za ovaj auto.`,
    officeMailWrite: 'Napiši mejl',
    officeMail: 'Kancelarija',
    officeMailed: (when: string) => `mejl poslat ${when}`,
    confirmAskFor: (driver) => `${driver} još nije potvrdio/la ovu vožnju iz papirnog dnevnika zajedničkog auta. Do tada niko drugi ne može da uđe.`,
    unconfirmedWait: (driver) => `${driver} još nije potvrdio/la ovu vožnju. Upisana je iz papirnog dnevnika zajedničkog auta, pa do tada niko ne može da uđe.`,
    confirm: 'Potvrdi vožnju',
    coffee: 'Kafa',
    coffeePlease: (first) => `${first} bi se obradovao/la kafi`,
    coffeeYou: 'Obradovao/la bi se kafi',
    garage: 'Garaža',
    plateOnList: 'na spisku',
    addedBy: 'Dodao/la',
    plateWaiting: 'još nije na spisku',
    noAccount: 'Bez naloga',
    claimAsk: (driver) => `Da li si ovo ti? ${driver} još nema nalog. Ako potvrdiš, sve vožnje pod ovim imenom postaju tvoje.`,
    claim: 'Ovo sam ja',
    approve: 'Odobri',
    decline: 'Odbij',
    pickup: 'Ulazak',
    start: 'Polazak',
    getsInAt: (place) => `Ulazi: ${place}`,
    seatsFree: (n) => srPlural(n, 'slobodno mesto', 'slobodna mesta', 'slobodnih mesta'),
    getInHere: (names) => `Ovde ulaze: ${names.join(', ')}`,
    whereGetIn: 'Gde ulaziš?',
    changePickup: 'Promeni mesto ulaska',
    elsewhere: 'Negde drugde…',
    newPlace: 'novo mesto ulaska',
    newPickup: 'Novo mesto ulaska',
    newPickupPlaceholder: 'npr. Futog, autobuska stanica',
    whereOnRoute: 'Gde na putu',
    slotFirst: (place) => `Pre: ${place}`,
    slotBetween: (from, to) => `${from} → ${to}`,
    beforeStart: 'Pre polaska',
    backAt: (time: string) => `Povratak ${time}`,
    addStop: 'Dodaj mesto ulaska',
    routeTitle: 'Ruta',
    editRoute: 'Izmeni rutu',
    routeStart: 'Polazak',
    routeStop: 'Mesto ulaska',
    routeEnd: 'Odredište',
    gettingInHere: (names) => (names.length === 1 ? `Ovde ulazi ${names[0]}` : `Ovde ulaze: ${names.join(', ')}`),
    removeNamed: (place) => `Ukloni ${place}`,
    toStart: (names) => `${names.join(', ')} će ući na polasku.`,
    saveRoute: 'Sačuvaj rutu',
    routeFull: 'Ruta ima najviše mesta ulaska koliko može.',
    alreadyOnRoute: (place) => `${place} je već na ruti.`,
    chipIn: (amount) => `${amount} po mestu`,
    distance: (km) => `${km} km u jednom smeru`,
    removeName: (name) => `Ukloni (${name})`,
    leave: 'Izađi',
    addColleague: 'Dodaj kolegu',
    findColleague: 'Pretraži kolege',
    moreColleagues: (n: number) => `Još ${n}, kucaj da suziš izbor`,
    full: 'Ovaj auto je pun.',
    waitFor: 'Čekaj mesto',
    waitHint: 'Prvo mesto koje se oslobodi je tvoje, uz obaveštenje.',
    inLine: (n) => (n === 1 ? 'Prvi/a si na redu za mesto.' : `Na redu za mesto si ${n}.`),
    stopWaiting: 'Prestani da čekaš',
    waitingTitle: 'Čekaju mesto',
    removeFromLine: (name) => `Skloni sa liste čekanja (${name})`,
  },

  thread: {
    title: 'Poruke',
    show: (n) => (n === 0 ? 'Piši autu' : `Poruke (${n})`),
    hide: 'Sakrij poruke',
    empty: 'Kasniš, praviš krug, imaš pitanje pre ulaska: napiši ovde.',
    placeholder: 'Napiši poruku',
    send: 'Pošalji',
    remove: 'Ukloni poruku',
    late: (minutes) => `Kasnim ${minutes} min`,
    removed: (name) => `Uklonio/la sam iz auta: ${name}`,
  },

  requests: {
    title: 'Traže prevoz',
    ask: 'Zatraži prevoz',
    formTitle: 'Zatraži prevoz',
    day: 'Dan',
    around: 'Oko',
    from: 'Od',
    to: 'Do',
    note: 'Napomena',
    notePlaceholder: 'npr. bilo kad pre 9',
    submit: 'Zatraži',
    offer: 'Ponudi prevoz',
    withdraw: 'Povuci',
    aroundTime: (time) => `oko ${time}`,
    yours: 'Tvoj zahtev',
    answering: (name) => `Nudiš prevoz (${name})`,
    answeringHint: 'Dobija mesto u ovoj vožnji i obaveštenje.',
  },

  form: {
    returnAfter: 'Vreme povratka mora biti posle polaska',
    editTitle: 'Izmeni vožnju',
    addTitle: 'Dodaj vožnju',
    saveChanges: 'Sačuvaj izmene',
    driver: 'Vozač',
    drivenBy: 'Vozi',
    pickDriver: (name) => `Vozač: ${name}. Izaberi nekog drugog`,
    pickDriverTitle: 'Ko vozi',
    searchPeople: 'Pretraži ljude',
    noPeople: 'Niko se tako ne zove.',
    detailLevel: 'Nivo detalja',
    simple: 'Osnovno',
    advanced: 'Napredno',
    alsoSet: (what) => `Podešeno i: ${what}`,
    sumRepeat: 'ponavlja se sedmično',
    sumStops: (n) => srPlural(n, 'mesto ulaska', 'mesta ulaska', 'mesta ulaska'),
    sumManage: 'putnici uređuju listu',
    sumNoNewStops: 'bez novih mesta ulaska',
    sumDistance: 'razdaljina',
    sumChipIn: 'doprinos',
    sumCoffee: 'kafa',
    sumNotes: 'napomena',
    sumName: 'naziv',
    sumPrivate: 'privatna',
    name: 'Naziv',
    namePlaceholder: 'npr. Timski izlet',
    private: 'Privatna vožnja',
    privateHint: (guests) =>
      guests === 0
        ? 'Lista gostiju ti je prazna, pa vožnju vide samo oni koje ti dodaš u auto.'
        : `Vožnju vide i u nju ulaze samo ljudi sa tvoje liste gostiju (${guests}).`,
    privateHintFor: (driver) => `Vožnju vide i u nju ulaze samo ljudi sa liste gostiju koju vodi ${driver}.`,
    car: 'Auto',
    companyCar: 'Zajednički auto',
    myOwnCar: 'Moj auto',
    whichCar: 'Koji zajednički auto',
    carHint: (plate, seats) => `${plate} · ${srSeats(seats)}`,
    yourCar: 'Tvoj auto',
    carPlaceholder: 'npr. siva Octavia',
    plate: 'Registarske tablice',
    platePlaceholder: 'npr. NS 123-AB',
    plateHint: 'Za garažu kancelarije u Beogradu: administrator ih dodaje na spisak vozila koja smeju da uđu.',
    seats: 'Mesta za putnike',
    fewer: 'Manje mesta',
    more: 'Više mesta',
    alreadyBooked: (n) => `Već upisanih: ${n}, pa ne može manje.`,
    passengersMay: 'Putnici',
    canManage: 'Mogu da dodaju i uklanjaju jedni druge',
    canAddStops: 'Mogu da dodaju svoja mesta ulaska',
    manageOn: 'Svako u autu može da doda kolegu ili ga ukloni. Ti i dalje možeš oboje.',
    manageOff: 'Samo ti možeš da dodaš druge ili ih ukloniš. Svako i dalje može sam da uđe ili izađe.',
    manageOnFor: (driver) => `Svako u autu može da doda kolegu ili ga ukloni. ${driver} i dalje može oboje.`,
    manageOffFor: (driver) => `Samo ${driver} (i administrator) može da doda druge ili ih ukloni. Svako i dalje može sam da uđe ili izađe.`,
    when: 'Kada',
    departs: 'Polazak',
    day: 'Dan',
    departureTime: 'Vreme polaska',
    returns: 'Povratak',
    oneWay: 'U jednom smeru',
    returnDay: 'Dan povratka (isti dan)',
    returnTime: 'Vreme povratka',
    route: 'Ruta',
    from: 'Od',
    to: 'Do',
    stopTag: 'Usput',
    pickup: 'Mesto polaska',
    pickupPlaceholder: 'npr. parking u Glavnoj ulici',
    dropoff: 'Odredište',
    dropoffPlaceholder: 'npr. Kancelarija',
    notes: 'Napomene',
    optional: '(nije obavezno)',
    notesPlaceholder: 'Mesto sastanka, obilasci, prtljag…',
    repeatWeekly: 'Ponavljaj svake sedmice',
    askApproval: 'Zatraži odobrenje administratora',
    askApprovalHint: 'Vožnja se dodaje kao vožnja na čekanju. Administratori dobijaju obaveštenje i mogu da je odobre.',
    repeatUntil: 'Do',
    repeatCount: (n) => `${srPlural(n, 'vožnja', 'vožnje', 'vožnji')}, jedna sedmično, isti dan u sedmici.`,
    repeatMax: 'Najviše 26 sedmica unapred.',
    stops: 'Dodatna mesta ulaska',
    addStop: 'Dodaj mesto ulaska',
    addStopBefore: 'Dodaj mesto ulaska pre polaska',
    beforeTag: 'Prvo',
    stopPlaceholder: 'npr. stanica Liman',
    removeStop: 'Ukloni ovo mesto ulaska',
    distance: 'Razdaljina',
    distanceHint: 'U jednom smeru, za brojke „km zajedno“.',
    chipIn: 'Doprinos',
    chipInPlaceholder: 'npr. 300 din',
    chipInHint: 'Po mestu, i samo dogovor: ovde se ništa ne naplaćuje. Oboje nije obavezno.',
    coffee: 'Obradovao/la bih se kafi',
    coffeeOn: 'Putnici će skapirati na šta ciljaš.',
    defaultDestination: 'Kancelarija',
    knownRoad: (km) => `${km} km, put između kancelarija. Upisano umesto tebe.`,
    consentHint: 'Izmena dana, vremena, polaska ili odredišta čeka da se putnici slože.',
    roadKm: (km) => `${km} km putem između tačaka. Upisano umesto tebe.`,
    wayBack: 'Dodaj i povratak',
    wayBackHint: 'Druga vožnja u jednom smeru, sa obrnutom rutom.',
    fromLast: 'Popuni kao moju poslednju vožnju',
    fromLastHint: (from, to, time) => `${from} do ${to} u ${time}. Pamti se i za sledeće vožnje.`,
    wayBackDay: 'Dan povratka',
    wayBackLeaves: 'Polazak u',
  },

  admin: {
    title: 'Zajednički automobili',
    seats: srSeats,
    retired: 'Povučen',
    optionsFor: (name) => `Opcije za ${name}`,
    retire: 'Povuci',
    restore: 'Vrati',
    addCar: 'Dodaj auto',
    addCompanyCar: 'Dodaj zajednički auto',
    name: 'Naziv',
    namePlaceholder: 'npr. Škoda Octavia',
    plate: 'Tablice',
    platePlaceholder: 'FIRM-004',
    home: 'Polazi iz',
    homePlaceholder: 'npr. Kancelarija Novi Sad',
  },

  usage: {
    tab: 'Korišćenje',
    carsTab: 'Automobili',
    window: (days) => (days === 365 ? 'Poslednjih godinu dana' : `Poslednjih ${days} dana`),
    ridesLabel: 'Vožnje',
    daysOut: 'Dana u vožnji',
    useRate: 'Iskorišćenost',
    useRateHint: (days) => `Dani kad je auto išao, u odnosu na ${srPlural(days, 'radni dan', 'radna dana', 'radnih dana')} u ovom periodu i dane vikenda kad je išao.`,
    poolRate: 'Iskorišćenost',
    hoursOut: 'Sati u vožnji',
    km: 'km',
    team: 'Ceo tim, svi automobili',
    screens: 'Šta se otvara',
    screenView: (name) => `Prikaz: ${name}`,
    screenPlan: (name) => `Plan dana: ${name.toLowerCase()}`,
    screensHint: 'Broji se bez imena: samo dan, ekran i koliko puta.',
    noScreens: 'U ovom periodu još ništa nije izbrojano.',
    opened: (n, days) => `${n}× u ${srPlural(days, 'dan', 'dana', 'dana')}`,
    seatsFilled: 'Popunjenih mesta',
    carKm: 'Ušteđenih km',
    co2: 'kg CO₂ manje',
    fuel: 'Litara manje',
    heatmap: 'Toplotna mapa',
    byDay: 'Po danima',
    byHour: 'Po satima',
    less: 'Manje',
    more: 'Više',
    dayCell: (day, hours) => (hours === '0' ? `${day}: nije išao` : `${day}: ${hours} h u vožnji`),
    hourCell: (weekday, hour, n, of) => `${weekday} ${hour}:00: u vožnji ${n} od ${of}`,
    dayHeatLabel: (car, n) => `${car}: u vožnji ${srPlural(n, 'dan', 'dana', 'dana')}`,
    hourHeatLabel: (car) => `${car}: kad je u toku nedelje u vožnji`,
    summary: (rides, daysOut, drivers, km, ahead) =>
      [srPlural(rides, 'vožnja', 'vožnje', 'vožnji'), `${srPlural(daysOut, 'dan', 'dana', 'dana')} u vožnji`, srPlural(drivers, 'vozač', 'vozača', 'vozača'), `${km} km`, ahead ? `${ahead} unapred` : null]
        .filter(Boolean)
        .join(' · '),
    noUsage: 'U ovom periodu nije bilo vožnji zajedničkim autom.',
    retired: 'Povučen',
    download: 'Preuzmi kao tabelu',
  },

  approvals: {
    title: 'Odobrenja',
    empty: 'Ništa ne čeka.',
    count: (n) => `${n} na čekanju`,
    open: 'Otvori vožnju',
    resetsTitle: 'Zaboravljene lozinke',
    ridesTitle: 'Zajednički automobili',
    driverlessTitle: 'Traži se vozač',
    driverlessUntil: (time, day) =>
      `Otkazuje se ${day === 'today' ? 'danas' : day === 'tomorrow' ? 'sutra' : day} u ${time} ako niko ne vozi`,
    resetCode: (code) => `Kod ${code}`,
    resetHint: 'Prvo ih pozovi i proveri kod na njihovom ekranu: odobrenje dozvoljava onome ko je tražio da izabere novu lozinku.',
  },

  garage: {
    title: 'Spisak za garažu',
    empty: 'Nema tablica za dodavanje.',
    count: (n) => `${n} za dodavanje`,
    open: 'Otvori vožnju',
    markDone: 'Označi kao dodato',
    undo: 'Ipak nije dodato',
    onList: 'Na spisku',
    forGood: 'Pusti trajno',
    standing: 'Trajno pušteni',
    forgetPlate: (plate) => `${plate} više nije trajno pušten`,
  },

  adminLog: {
    title: 'Dnevnik administratora',
    empty: 'Još ništa.',
    older: 'Prikaži starije',
    openRide: 'Otvori vožnju',
    yes: 'da',
    no: 'ne',
    none: 'ništa',
    line: (action, admin, subject) => {
      switch (action) {
        case 'ride_added':
          return `${admin} je dodao/la vožnju, vozi ${subject}`
        case 'ride_edited':
          return `${admin} je izmenio/la vožnju, vozi ${subject}`
        case 'ride_removed':
          return `${admin} je uklonio/la vožnju, vozio/la je ${subject}`
        case 'ride_approved':
          return `${admin} je odobrio/la vožnju zajedničkim autom, vozi ${subject}`
        case 'ride_declined':
          return `${admin} je odbio/la vožnju zajedničkim autom, vozio/la bi ${subject}`
        case 'ride_confirmed':
          return `${admin} je potvrdio/la vožnju iz papirnog dnevnika, vozi ${subject}`
        case 'driver_picked':
          return `${admin} je izabrao/la novog vozača za zajednički auto čiji je vozač otkazao: ${subject}`
        case 'car_given':
          return `${admin} je predao/la auto putniku, sada vozi ${subject}`
        case 'seat_added':
          return `${admin} je dodao/la putnika, vozi ${subject}`
        case 'seat_removed':
          return `${admin} je uklonio/la putnika, vozi ${subject}`
        case 'seat_no_show':
          return `${admin} je izmenio/la ko se pojavio, vozi ${subject}`
        case 'car_added':
          return `${admin} je dodao/la zajednički auto ${subject}`
        case 'car_edited':
          return `${admin} je izmenio/la zajednički auto ${subject}`
        case 'car_removed':
          return `${admin} je obrisao/la zajednički auto ${subject}`
        case 'car_report_edited':
          return `${admin} je ispravio/la prijavu o stanju: ${subject}`
        case 'car_report_removed':
          return `${admin} je uklonio/la prijavu o stanju: ${subject}`
        case 'admin_granted':
          return `${admin} je dodelio/la administratorska prava: ${subject}`
        case 'admin_revoked':
          return `${admin} je oduzeo/la administratorska prava: ${subject}`
        case 'reset_link':
          return `${admin} je napravio/la link za novu lozinku: ${subject}`
        case 'add_person':
          return `${admin} je dodao/la nalog: ${subject}`
        case 'signup_mode':
          return `${admin} je postavio/la prijavu: ${subject === 'open' ? 'otvorena' : subject === 'link' ? 'preko linka' : 'zatvorena'}`
        case 'join_link':
          return `${admin} je napravio/la novi link za pridruživanje`
        case 'reset_approved':
          return `${admin} je odobrio/la novu lozinku: ${subject}`
        case 'reset_declined':
          return `${admin} je odbio/la novu lozinku: ${subject}`
        case 'account_deleted':
          return `${admin} je obrisao/la nalog: ${subject}`
        case 'photo_removed':
          return `${admin} je uklonio/la fotografiju: ${subject}`
        case 'place_moved':
          return `${admin} je izmenio/la mesto: ${subject}`
        case 'place_removed':
          return `${admin} je zaboravio/la mesto: ${subject}`
        case 'plate_registered':
          return `${admin} je dodao/la auto na spisak za garažu, vozi ${subject}`
        case 'plate_unregistered':
          return `${admin} je skinuo/la auto sa spiska za garažu, vozi ${subject}`
        case 'account_edited':
          return `${admin} je izmenio/la nalog: ${subject}`
        case 'account_disabled':
          return `${admin} je isključio/la nalog: ${subject}`
        case 'account_enabled':
          return `${admin} je ponovo uključio/la nalog: ${subject}`
        case 'plate_standing':
          return `${admin} je trajno pustio/la u garažu auto: ${subject}`
        case 'plate_standing_removed':
          return `${admin} više ne pušta trajno u garažu auto: ${subject}`
        case 'issue_status':
          return `${admin} je ažurirao/la problem: ${subject}`
        case 'car_blocked':
          return `${admin} je stavio/la van upotrebe: ${subject}`
        case 'car_block_changed':
          return `${admin} je promenio/la kada je van upotrebe: ${subject}`
        case 'car_unblocked':
          return `${admin} je vratio/la u upotrebu: ${subject}`
        case 'cost_added':
          return `${admin} je dodao/la trošak: ${subject}`
        case 'cost_removed':
          return `${admin} je uklonio/la trošak: ${subject}`
        case 'fuel_price_added':
          return `${admin} je dodao/la cenu goriva od ${subject}`
        case 'fuel_price_removed':
          return `${admin} je uklonio/la cenu goriva od ${subject}`
        case 'bus_provider_added':
          return `${admin} je dodao/la prevoznika: ${subject}`
        case 'bus_provider_edited':
          return `${admin} je izmenio/la prevoznika: ${subject}`
        case 'bus_provider_removed':
          return `${admin} je uklonio/la prevoznika: ${subject}`
        case 'bus_link_issued':
          return `${admin} je napravio/la novi link za prevoznika: ${subject}`
        case 'bus_link_revoked':
          return `${admin} je isključio/la link prevoznika: ${subject}`
        case 'bus_line_added':
          return `${admin} je dodao/la autobusku liniju: ${subject}`
        case 'bus_line_edited':
          return `${admin} je izmenio/la autobusku liniju: ${subject}`
        case 'bus_line_removed':
          return `${admin} je uklonio/la autobusku liniju: ${subject}`
        case 'bus_announced':
          return `${admin} je objavio/la obaveštenje o autobusu u ime prevoznika: ${subject}`
        case 'bus_announcement_removed':
          return `${admin} je povukao/la obaveštenje o autobusu prevoznika: ${subject}`
        case 'settings_changed':
          return `${admin} je promenio/la pravo na zajednički auto ili naknadu`
        default:
          return `${admin}: ${action} ${subject}`
      }
    },
    fields: {
      ride_date: 'Dan',
      departure_time: 'Polazak',
      return_time: 'Povratak',
      origin: 'Od',
      destination: 'Do',
      stops: 'Usputne stanice',
      stops_before: 'Mesta ulaska pre polaska',
      seats: 'Mesta',
      car_type: 'Auto',
      car_name: 'Auto',
      notes: 'Napomena',
      passengers_manage: 'Putnici uređuju mesta',
      passengers_add_stops: 'Putnici dodaju mesta ulaska',
      coffee_please: 'Kafa dobrodošla',
      is_private: 'Privatna',
      distance_km: 'Udaljenost (km)',
      chip_in: 'Doprinos',
      passenger: 'Putnik',
      weeks: 'Sedmica',
      name: 'Naziv',
      plate: 'Tablice',
      passenger_seats: 'Mesta za putnike',
      active: 'U voznom parku',
      home: 'Polazi iz',
      pins: 'Pomerene tačke',
      home_pin: 'Tačka mesta polaska',
      pin: 'Pomerena tačka',
      rides: 'Pomerene buduće vožnje',
      odometer_km: 'Kilometar-sat (km)',
      soc: 'Baterija (%)',
      clean: 'Čist',
      issues: 'Kvar',
      department: 'Sektor',
      shared_per_week: 'Svoje vožnje zajedničkim autom sedmično',
      registration_until: 'Registrovan do',
      insurance_until: 'Osiguran do',
      service_due_on: 'Sledeći servis do',
      service_due_km: 'Sledeći servis na (km)',
      tyres: 'Gume',
      issue_status: 'Problem',
      days: 'Dani',
      reason: 'Razlog',
      kind: 'Šta',
      amount: 'Iznos (din)',
      day: 'Dan',
      diesel: 'Evrodizel',
      petrol: 'BMB 95',
      share_per_week: 'Vožnji zajedničkim autom sedmično',
      share_per_day: 'Vožnji zajedničkim autom dnevno',
      share_max_hours: 'Sati zaredom',
      allowance_fuel: 'Gorivo za naknadu',
      allowance_cap: 'Neoporezivo mesečno',
      arrival_time: 'Dolazak',
      phone: 'Telefon',
      note: 'Napomena',
      provider_id: 'Prevoznik',
    },
  },

  rideLog: {
    title: 'Sve vožnje',
    upcoming: 'Predstojeće',
    past: 'Prošle',
    from: 'Od',
    to: 'Do',
    kind: 'Automobili',
    kindAll: 'Svi automobili',
    kindCorporate: 'Zajednički automobili',
    kindOwn: 'Sopstveni automobili',
    search: 'Traži vozača, putnika, mesto ili auto',
    col: {
      date: 'Datum',
      departs: 'Polazak',
      back: 'Povratak',
      driver: 'Vozač',
      phone: 'Telefon vozača',
      car: 'Auto',
      type: 'Vrsta',
      from: 'Od',
      stops: 'Usputna mesta',
      to: 'Do',
      seats: 'Mesta',
      taken: 'Zauzeto',
      passengers: 'Putnici',
      waiting: 'Čekaju',
      km: 'km',
      chipIn: 'Doprinos',
      note: 'Napomena',
      odometer: 'Kilometar-sat',
      odoStart: 'Kilometraža pri preuzimanju',
      odoEnd: 'Kilometraža pri vraćanju',
      driven: 'Pređeno (km)',
      gap: 'Neupisano pre (km)',
      atWheel: 'Za volanom',
      addedBy: 'Dodao/la',
      officeMail: 'Mejl kancelariji',
    },
    company: 'Zajednički',
    own: 'Sopstveni',
    oneWay: 'u jednom pravcu',
    booked: 'prema rezervaciji',
    addedBy: (admin) => `dodao/la ${admin}`,
    mailed: (when) => `mejl kancelariji ${when}`,
    notMailed: 'mejl kancelariji nije poslat',
    none: 'Između ovih datuma nema vožnji.',
    noMatch: 'Nijedna vožnja ne odgovara filterima.',
    totals: (rides, pax, km, driven) =>
      `${srPlural(rides, 'vožnja', 'vožnje', 'vožnji')} · ${srPlural(pax, 'putnik', 'putnika', 'putnika')} · ${km.toLocaleString('sr-Latn')} km` +
      (driven > 0 ? ` · ${driven.toLocaleString('sr-Latn')} km pređeno zajedničkim automobilima` : ''),
    sortBy: (column) => `Sortiraj po koloni ${column}`,
    download: 'Preuzmi kao tabelu',
    ridesTab: 'Vožnje',
    gapHint: 'Između poslednjeg vraćanja auta i ovog očitavanja pri preuzimanju',
    gapMore: (km) => `${km} km pre toga nije upisano`,
    gapBack: (km) => `očitavanje ${km} km niže od poslednjeg vraćanja`,
  },

  odo: {
    title: 'Kilometraža',
    reading: 'Kilometar-sat (km)',
    atWheel: 'Za volanom',
    handOverTo: 'Ko preuzima volan',
    noteStart: 'Upiši početnu',
    handOver: 'Predaj volan',
    back: 'Auto je vraćen',
    undo: 'Poništi poslednji unos',
    driving: 'vozi',
    total: (km) => `pređeno ${km} km`,
    hint: 'Upiši kilometražu kada preuzmeš auto, pri svakoj promeni vozača i kada se auto vrati.',
    notNoted: 'Još nije upisana.',
    tooLow: (km) => `Kilometar-sat je pre ovoga pokazivao ${km} km.`,
    howLeft: 'Kako ostavljaš auto',
    soc: 'Baterija (%)',
    cleanness: 'Čist?',
    clean: 'Čist',
    dirty: 'Treba pranje',
    notChecked: 'Nisam proverio/la',
    issues: 'Nešto nije u redu?',
    issuesPlaceholder: 'npr. upaljena lampica, ogrebotina na levim vratima',
  },

  carState: {
    issueStatus: { '': 'Otvoreno', seen: 'Administrator je video', garage: 'Na popravci' },
    statusLabel: 'Status',
    statusSaved: 'Status je sačuvan',
    takeOut: 'Stavi van upotrebe',
    outNow: 'Van upotrebe',
    outSoon: 'Uskoro van upotrebe:',
    whereOut: (place, driver, until) => `Na putu za ${place}, vozi ${driver}` + (until ? `, vraća se do ${until}` : ''),
    whereParked: (place) => `Mesto: ${place}`,
    whereHome: (place) => `Mesto: ${place}, gde se drži`,
    whereUnknown: 'Još se ne zna gde je',
    whereSince: (when, driver) => `Od ${when}, posle vožnje: ${driver}; izračunato iz vožnji`,
    whereGuess: 'Izračunato iz vožnji',
    odometer: 'Kilometar-sat',
    battery: 'Baterija',
    cleanTitle: 'Čistoća',
    unknown: 'Nepoznato',
    km: (km) => `${km} km`,
    pct: (n) => `${n} %`,
    about: (text) => `oko ${text}`,
    estimated: 'Procena na osnovu vožnji od poslednjeg očitavanja.',
    cleanYes: 'Čist',
    cleanNo: 'Treba pranje',
    issues: 'Prijavljeno',
    noIssues: 'Ništa nije prijavljeno.',
    noted: (name, when) => `${name}, ${when}`,
    report: 'Prijavi stanje auta',
    reportTitle: (car) => `Prijava za ${car}`,
    reportSent: 'Zabeleženo. Hvala.',
    odometerField: 'Kilometar-sat (km)',
    noCars: 'Nema zajedničkih automobila.',
    recent: 'Poslednje prijave',
    fromRide: 'uz povratak',
    nothingSaid: 'Napiši bar nešto.',
    fixed: 'Označi kao rešeno',
    fixedSent: 'Označeno kao rešeno.',
    editReport: 'Izmeni',
    removeReport: 'Ukloni',
    reportOptions: (name) => `Opcije za prijavu: ${name}`,
    reportSaved: 'Prijava je izmenjena.',
    removeTitle: 'Ukloniti ovu prijavu?',
    removeBody: (name, when) => `Prijava (${name}, ${when}) se briše. Stanje auta se vraća na prethodnu prijavu.`,
    reportRemoved: 'Prijava je uklonjena.',
    editTitle: 'Izmena prijave',
    send: 'Pošalji prijavu',
    lastRead: (km) => `Poslednje očitavanje: ${km}`,
    addKm: (n) => `Dodaj ${n} km`,
    addTrip: (km, from, to) => `Dodaj ${km} km, ${from} do ${to}`,
    drivenSince: (km) => `${km} km pređeno od tada`,
    thereAndBack: 'tamo i nazad',
    typeSoc: 'Upiši procenat baterije',
    thisRide: (km) => `${km} km, ova vožnja`,
    clearField: (field) => `Obriši polje: ${field.toLowerCase()}`,
    notRead: 'Nije očitano',
    range: (km) => `domet oko ${km} km`,
    lastSoc: (n) => `ranije ${n} %`,
    quickIssues: ['Upaljena lampica', 'Ogrebotina ili udubljenje', 'Slaba guma', 'Nema kabla za punjenje', 'Nešto je ostavljeno u autu'],
    readingsHint: 'Izmenjeno očitavanje se čuva kao prijava na tvoje ime.',
  },


  fleet: {
    upkeepTab: 'Održavanje',
    costsTab: 'Troškovi',
    noCars: 'U voznom parku nema zajedničkih automobila.',
    paperwork: 'Datumi',
    nothingDue: 'Ništa ne ističe u narednih 30 dana.',
    dueKind: { registration: 'Registracija', insurance: 'Osiguranje', service: 'Servis', tyres: 'Gume' },
    tyres: { summer: 'Letnje', winter: 'Zimske', all_season: 'Celogodišnje' },
    notSaid: 'Nije navedeno',
    tyresNow: 'Letnje gume u zimskom periodu',
    tyresSoon: (days) => `Zimske gume od 1. novembra, za ${srPlural(days, 'dan', 'dana', 'dana')}`,
    overdueDays: (n) => `kasni ${srPlural(n, 'dan', 'dana', 'dana')}`,
    today: 'danas',
    inDays: (n) => `za ${srPlural(n, 'dan', 'dana', 'dana')}`,
    overdueKm: (km) => `prekoračeno ${km.toLocaleString('sr-Latn-RS')} km`,
    inKm: (km) => `za ${km.toLocaleString('sr-Latn-RS')} km`,
    fromOn: (date) => `od ${date}, do daljeg`,
    outOfService: 'Van upotrebe',
    inService: 'U upotrebi.',
    backInService: (car) => `${car} je ponovo u upotrebi`,
    backToday: 'Vrati u upotrebu',
    cancelBlock: 'Otkaži',
    blocked: (car) => `${car} je van upotrebe tih dana`,
    blockedWithRides: (car, n) => `${car} je van upotrebe. Tada je u njemu ${srPlural(n, 'rezervisana vožnja', 'rezervisane vožnje', 'rezervisanih vožnji')}; vozači su obavešteni`,
    takeOut: 'Stavi van upotrebe',
    setDate: 'Izaberi dan',
    clear: (label) => `Obriši: ${label.toLowerCase()}`,
    registrationUntil: 'Registrovan do',
    insuranceUntil: 'Osiguran do',
    serviceOn: 'Sledeći servis do',
    serviceKm: 'Sledeći servis na (km)',
    saved: 'Sačuvano',
    firstDay: 'Prvi dan',
    lastDay: 'Poslednji dan',
    untilNotice: 'Bez poslednjeg dana: dok ga ne vratiš u upotrebu.',
    reason: 'Razlog',
    reasonPlaceholder: 'npr. Servis kod ovlašćenog servisera',
    fuelPrice: 'Zvanična cena goriva',
    diesel: 'Evrodizel',
    petrol: 'BMB 95',
    perLitre: 'dinara po litru',
    validFrom: (date) => `Od ${date}`,
    noPrice: 'Još nema cene.',
    newPrice: 'Dodaj cenu za ovu sedmicu',
    window: 'Period',
    perCar: 'Po autu',
    col: { car: 'Auto', total: 'Potrošeno', km: 'Pređeno (km)', perKm: 'Po km', unlogged: 'Neupisano (km)' },
    costAdded: 'Trošak je dodat',
    addCost: 'Dodaj trošak',
    noCosts: 'Nema troškova u ovom periodu.',
    kind: { fuel: 'Gorivo', charging: 'Punjenje', toll: 'Putarina', parking: 'Parking', wash: 'Pranje', service: 'Servis', other: 'Ostalo' },
    removeCost: 'Ukloni trošak',
    from: 'Od',
    source: 'Izvor',
    day: 'Dan',
    what: 'Šta',
    litres: 'Litara',
    amount: 'Iznos (din)',
    atOfficial: (fuel, price) => `Po zvaničnoj ceni za ${fuel}, ${price} po litru. Upiši iznos sa računa ako se razlikuje.`,
    note: 'Napomena',
    rules: 'Pravo na zajednički auto',
    perWeek: 'Vožnji sedmično',
    perDay: 'Vožnji dnevno',
    maxHours: 'Sati zaredom',
    rulesHint: 'Preko ovoga vožnji treba odobrenje. Neko može imati svoje sedmično pravo, pod Ljudi.',
    rulesSaved: 'Pravo na zajednički auto je promenjeno',
  },

  summary: {
    tab: 'Mesec',
    month: 'Mesec',
    prev: 'Prethodni mesec',
    next: 'Sledeći mesec',
    fuel: 'Gorivo za naknadu',
    cap: 'Neoporezivo mesečno (din)',
    rule: (pct, fuel, price) => `Naknada za sopstveni auto: ${pct} % cene litra goriva ${fuel} (${price} din) po pređenom km, po zvaničnoj ceni tog dana.`,
    noPrice: 'Cena goriva nije poznata, pa nema naknade.',
    empty: 'Nema vožnji ovog meseca.',
    col: {
      name: 'Ime',
      department: 'Sektor',
      sharedRides: 'Vožnje zajedničkim autom',
      sharedKm: 'km zajedničkim autom',
      ownRides: 'Vožnje svojim autom',
      ownKm: 'km svojim autom',
      passengerRides: 'Vožnje kao putnik',
      passengerKm: 'km kao putnik',
      allowance: 'Naknada',
    },
    noDepartment: 'Bez sektora',
    overCap: (cap) => `preko ${cap}`,
  },
  site: {
    findTitle: 'Koji Karpul?',
    firm: 'Tvoja firma',
    firmPlaceholder: 'Njen naziv ili adresa',
    open: 'Otvori',
    opening: 'Otvaram tvoj Karpul…',
    newHereClosed: 'Novi/a si? Zamoli administratora da te doda.',
    newHereLink: 'Novi/a si? Zamoli administratora za link za pridruživanje.',
  },
  people: {
    joining: 'Ko može da se pridruži',
    joinOpen: 'Svako ko zna adresu',
    joinLink: 'Svako sa linkom za pridruživanje',
    joinClosed: 'Samo oni koje doda administrator',
    joinLinkLabel: 'Link za pridruživanje',
    newJoinLink: 'Novi link',
    newJoinLinkHint: 'Novi link odmah gasi stari.',
    addPerson: 'Dodaj osobu',
    added: (name) => `${name} je dodat/a`,
    passwordLinkFor: (name) => `Link za ${name} da postavi lozinku`,
    title: 'Ljudi',
    count: (n) => srPlural(n, 'nalog', 'naloga', 'naloga'),
    search: 'Traži ljude',
    admin: 'Administrator',
    adminByConfigHint: 'Podešeno na serveru (KARPUL_ADMINS); može se promeniti samo tamo.',
    makeAdmin: 'Postavi za administratora',
    removeAdmin: 'Ukloni administratora',
    resetLink: 'Link za novu lozinku',
    resetLinkFor: (name) => `Link za novu lozinku (${name})`,
    resetLinkHint: (date) => `Za jednu upotrebu, do ${date}. Pošalji ga sam/a; prikazuje se samo sada, a svaki stariji link prestaje da važi.`,
    optionsFor: (name) => `Opcije za ${name}`,
    you: 'Ti',
    deleteAccount: 'Obriši nalog',
    removePhoto: 'Ukloni fotografiju',
    deleteTitle: (name) => `Obrisati nalog (${name})?`,
    deleteBody:
      'Predstojeće vožnje se otkazuju (putnici dobijaju obaveštenje), mesta prelaze na one koji čekaju, a zahtevi se povlače. Prošle vožnje zadržavaju ime. Ovo se ne može poništiti.',
    details: 'Sektor i pravo na auto',
    department: 'Sektor',
    departmentPlaceholder: 'npr. Prodaja',
    share: 'Vožnji zajedničkim autom sedmično',
    officeShare: 'Kao za sve',
    ownShare: (n) => (n === 0 ? 'Zajednički auto samo uz odobrenje' : `${srPlural(n, 'vožnja', 'vožnje', 'vožnji')} zajedničkim autom sedmično`),
    saved: (name) => `${name}: sačuvano`,
    switchOff: 'Isključi nalog',
    switchOn: 'Ponovo uključi nalog',
    switchedOff: 'Isključen',
    switchOffTitle: (name) => `Isključiti nalog (${name})?`,
    switchOffBody:
      'Za nekoga ko je otišao. Odjavljuje se svuda i ne može da se prijavi, i niko ne može da ga doda u auto. Predstojeće vožnje se otkazuju (putnici dobijaju obaveštenje), a mesta prelaze na one koji čekaju. Prošle vožnje ostaju njegove. Nalog možeš ponovo da uključiš.',
    switchedOffDone: (name) => `Nalog je isključen (${name})`,
    switchedOn: (name) => `Nalog je ponovo uključen (${name})`,
  },

  upcoming: {
    label: 'Predstojeće vožnje',
    meta: (rides, free) =>
      `${srPlural(rides, 'vožnja', 'vožnje', 'vožnji')} · ${srPlural(free, 'slobodno mesto', 'slobodna mesta', 'slobodnih mesta')}`,
    back: (time) => `nazad ${time}`,
    oneWay: 'u jednom smeru',
    route: (driver, origin, destination) => `${driver} · ${origin} do ${destination}`,
    driving: 'Voziš',
    youreIn: 'Imaš mesto',
    full: 'Puno',
    awaiting: 'Čeka odobrenje',
    needsDriver: 'Traži se vozač',
    unconfirmed: 'Nije potvrđena',
    changeAsked: 'Traži se saglasnost',
    seats: srSeats,
    stops: (n) => srPlural(n, 'usputna stanica', 'usputne stanice', 'usputnih stanica'),
    you: 'Ti',
    row: (time, origin, destination, driver, car) => `${time}, ${origin} do ${destination}, ${driver} · ${car}`,
  },

  filters: {
    label: 'Prikaži',
    all: 'Sve',
    free: 'Slobodna mesta',
    mine: 'Moje vožnje',
    joined: 'Imam mesto',
    search: 'Traži po mestu ili vozaču',
    filter: 'Filter',
    noMatch: 'Nijedna vožnja ne odgovara.',
    clear: 'Poništi filtere',
  },

  dates: {
    pickDay: 'Izaberi dan',
    week: 'Sedmica',
    prevWeek: 'Prethodna sedmica',
    nextWeek: 'Sledeća sedmica',
    jumpToDate: 'Idi na datum',
    jumpTo: 'Idi na…',
    prevMonth: 'Prethodni mesec',
    nextMonth: 'Sledeći mesec',
  },

  time: { hour: 'Sat', minute: 'Minut' },

  confirm: {
    removeRideTitle: 'Ukloniti ovu vožnju?',
    removeRidePax: (n) => `${srPassengers(n)} ${srForm(n, 'je', 'su', 'je')} u ovom autu. ${srForm(n, 'Izgubiće mesto.', 'Izgubiće mesta.', 'Izgubiće mesta.')}`,
    removeRideBody: (driver, car, date) => `Vožnja za ${date} (${driver}, ${car}) biće uklonjena.`,
    declineTitle: 'Odbiti ovu vožnju?',
    declineBody: (driver) => `Vožnja se uklanja i ${driver} dobija obaveštenje da je odbijena. Putnici takođe.`,
    removeFollowingTitle: 'Ukloniti ovu i sledeće vožnje?',
    removeFollowingBody: 'Ova vožnja i sve kasnije vožnje iz ove nedeljne serije biće uklonjene, osim zajedničkih automobila u kojima ima putnika. Njihovi putnici gube mesta.',
    giveCarTitle: (name) => `Da li da ${name} preuzme auto?`,
    giveCarBody: (name) => `Od sada vozi ${name}, a ti dobijaš to mesto u autu. Ne ideš? Posle samo izađi iz auta.`,
    giveCarLeave: (name) => `Od sada vozi ${name}, a ti više nisi u autu. Obaveštenje dobijaju ${name} i ostali putnici.`,
    giveCarLeaveLabel: 'Predaj i izađi',
    giveCarBodyFor: (name, driver) => `Od sada vozi ${name}, a ${driver} dobija to mesto u autu. Oboje dobijaju obaveštenje.`,
    giveCarLabel: 'Predaj',
    takeOutTitle: 'Ukloniti iz auta?',
    takeOutBody: (name) => `Bez mesta ostaje: ${name}. Dobiće obaveštenje ko je to uradio, a u temi vožnje ostaje zapis.`,
    takeOutUnreachable: (name) =>
      `Bez mesta ostaje: ${name}. Ta osoba nema uključena obaveštenja ni na jednom uređaju, pa od Karpula neće saznati na vreme. Javi joj sam/a, pozivom ili porukom.`,
    deleteCarTitle: 'Obrisati ovaj auto?',
    deleteCarBody: (name, plate) =>
      `${name} (${plate}) biće obrisan iz voznog parka. Ako ga umesto toga povučeš, ostaje na prošlim vožnjama.`,
  },

  toasts: {
    couldNotLoad: (msg) => `Vožnje nisu učitane: ${msg}`,
    youreIn: (driver) => `Imaš mesto, vozi ${driver}.`,
    nameIn: (name, driver) => `${name} ima mesto, vozi ${driver}.`,
    rideRemoved: 'Vožnja je uklonjena.',
    tookOver: 'Sada ti voziš.',
    driverPicked: (name) => `Sada vozi ${name}.`,
    rideConfirmed: 'Vožnja je potvrđena. Kolege sada mogu da uđu.',
    officeMailed: 'Zabeleženo: kancelarija je dobila mejl.',
    takenOut: (name) => `Uklonjen/a iz auta i obavešten/a: ${name}.`,
    rideUpdated: 'Vožnja je izmenjena.',
    rideAdded: 'Vožnja je dodata.',
    rideAddedFor: (name) => `Vožnja je dodata, vozi ${name}.`,
    rideAwaiting: 'Dodato. Administratori su zamoljeni da odobre.',
    rideApproved: (driver) => `Odobreno. ${driver} ima auto.`,
    changeAsked: 'Putnici su pitani da li se slažu sa izmenom.',
    changeMade: 'Izmena je usvojena.',
    changeAgreed: 'Saglasan/na si. Vozač će saznati kad se svi slože.',
    changeDropped: 'Izmena je odbijena, vožnja ostaje kakva je bila.',
    changeWithdrawn: 'Zahtev za izmenu je povučen.',
    suggestionSent: 'Poslato vozaču.',
    claimed: (n) => (n === 1 ? 'Vožnja je sada tvoja.' : `Vožnje su sada tvoje (${n}).`),
    lateSaid: (minutes) => `Putnici znaju da kasniš ${minutes} min.`,
    hereSaid: (driver) => `${driver} zna da si tu.`,
    noShowSaid: (name) => `Upisano: ${name} se nije pojavio/la.`,
    noShowUndone: (name) => `Upisano: ${name} se ipak vozio/la.`,
    rideDeclined: 'Odbijeno. Vožnja je uklonjena.',
    resetApproved: (name) => `Odobreno. ${name} može da izabere novu lozinku na ekranu sa kog je tražio/la.`,
    resetDeclined: 'Odbijeno.',
    ridesAdded: (n) => `Dodato: ${srPlural(n, 'vožnja', 'vožnje', 'vožnji')}, jedna sedmično.`,
    ridesRemoved: 'Vožnje su uklonjene.',
    ridesRemovedKept: 'Uklonjeno. Zajednički automobili sa putnicima ostaju: svaki predaj nekom putniku ili ga ukloni posebno.',
    linkCopied: 'Link je kopiran.',
    pickupChanged: (place) => `Ulaziš: ${place}.`,
    routeSaved: 'Ruta je sačuvana.',
    notifOn: 'Obaveštenja su uključena.',
    notifOff: 'Obaveštenja su isključena.',
    rideNotFound: 'Te vožnje više nema.',
    carAdded: (name) => `${name} je dodat u vozni park.`,
    carDeleted: (name) => `${name} je obrisan.`,
    waiting: (n) => (n === 1 ? 'Prvi/a si na redu za mesto.' : `Na redu za mesto si ${n}.`),
    stoppedWaiting: 'Više ne čekaš mesto.',
    requestAdded: 'Zatraženo. Vozači to vide na tabli.',
    requestWithdrawn: 'Zahtev je povučen.',
    requestAnswered: (name) => `Vožnja je dodata, ${name} ima mesto.`,
    madeAdmin: (name) => `${name} je sada administrator.`,
    removedAdmin: (name) => `${name} više nije administrator.`,
    deletedAccount: (name) => `Nalog je obrisan (${name}).`,
    photoRemoved: (name) => `Fotografija je uklonjena (${name}).`,
    updateReady: 'Nova verzija je spremna',
    updateHint: 'Prevuci munju da je preuzmeš.',
    updateAction: 'Ažuriraj',
    bothAdded: 'Dodate obe vožnje, tamo i nazad.',
    wayBackFailed: (msg) => `Vožnja je dodata, ali ne i povratak: ${msg}`,
  },

  update: {
    title: 'Nova verzija je spremna',
    lead: 'Prevuci munju da je napuniš.',
    slip: 'Kreni od vrha i ostani na liniji.',
    charged: 'Napunjeno. Osvežavam.',
    plain: 'Ažuriraj bez crtanja',
  },

  empty: {
    noRidesDay: 'Za ovaj dan još nema vožnji',
    noUpcoming: 'Još nema predstojećih vožnji',
    noRidesWent: 'Tog dana nije bilo vožnji',
  },

  carousel: { label: 'Vožnje', scrollLeft: 'Pomeri vožnje ulevo', scrollRight: 'Pomeri vožnje udesno' },

  share: {
    title: (driver, origin, destination) => `${driver} vozi ${origin} do ${destination}`,
    named: (name, rest) => `${name}: ${rest}`,
  },

  guests: {
    title: 'Lista gostiju',
    lead: 'Tvoje privatne vožnje su za njih: niko drugi ih ne vidi.',
    empty: 'Još nikog.',
    add: 'Dodaj osobu',
    remove: (name) => `Skini sa liste: ${name}`,
  },

  powertrain: { electric: 'Električni', hybrid: 'Hibrid', diesel: 'Dizel', petrol: 'Benzin' },

  guide: {
    title: 'Vodič za zajednički auto',
    chargingTab: 'Punjenje',
    mazdaTab: 'Mazda 6e',
    charging: [
      {
        art: 'park-flap',
        title: 'Parkiraj uz punjač i otvori poklopac',
        body: 'Priđi unazad dovoljno blizu da kabl dosegne. Pritisni poklopac priključka na zadnjem bočnom delu i on iskače; utičnica iza njega prima standardni CCS utikač, kakav je na svakom službenom punjaču.',
      },
      {
        art: 'card-reader',
        title: 'Prisloni službenu karticu uz čitač',
        body: 'Kartica za punjenje stoji u autu (pretinac za rukavice). Drži je ravno uz čitač na punjaču oko sekund, dok punjač ne zapišti ili mu lampica ne pozeleni. Brz prelaz pored čitača obično ne bude očitan.',
      },
      {
        art: 'plug-in',
        title: 'Uključi kabl u roku od minut',
        body: 'Gurni utikač dok ne klikne i ne zaključa se. Punjač kreće sam; auto pokazuje lampicu punjenja pored utičnice i procenat baterije na ekranu vozača.',
      },
      {
        art: 'card-then-unplug',
        title: 'Prekid: prvo kartica, pa utikač',
        body: 'Ponovo prisloni karticu uz čitač da završiš sesiju; tek tada se utikač otključava. Otključavanje auta ga takođe oslobađa. Ne vuci zaključan utikač.',
      },
      {
        art: 'card-back',
        title: 'Vrati karticu',
        body: 'Kartica je jedini način da sledeći vozač napuni auto. Vrati je u pretinac, a ako punjač nije radio, napiši to u napomeni vožnje.',
      },
    ],
    mazda: [
      {
        art: 'no-start-button',
        title: 'Nema dugmeta za paljenje',
        body: 'Uđi sa ključem kod sebe, pritisni kočnicu i auto je spreman. Ništa se ne okreće i ništa se ne pritiska. Tih je, pa umesto da osluškuješ motor, potraži „READY“ na ekranu vozača.',
      },
      {
        art: 'stalk',
        title: 'Menjač je ručica na volanu, ne poluga',
        body: 'Birač je ručica desno na stubu volana. Drži kočnicu, gurni ručicu dole za vožnju (D), gore za rikverc (R); dugme P na njenom vrhu parkira auto. Nema kvačila ni ručice menjača između sedišta.',
      },
      {
        art: 'switch-off',
        title: 'Gašenje',
        body: 'Pritisni P, izađi i zaključaj. Auto se sam gasi; nikad ga ne „gasiš“. Ekran ostane upaljen još koji trenutak, to je normalno.',
      },
      {
        art: 'regen',
        title: 'Sam usporava',
        body: 'Kad pustiš gas, auto primetno koči: motor vraća energiju u bateriju. To je regenerativno kočenje, a jačina mu se podešava u meniju Vehicle na ekranu. Pedalu kočnice koristi kao u svakom autu.',
      },
      {
        art: 'touchscreen',
        title: 'Većina komandi je na ekranu',
        body: 'Klima, režimi vožnje, podešavanje retrovizora i jačina regeneracije su na centralnom ekranu, ne na fizičkim dugmićima. Brisači i svetla ostaju na ručicama; dugme za sva četiri migavca je fizičko.',
      },
      {
        art: 'battery',
        title: 'Baterija, ne gorivo',
        body: 'Pokazivač prikazuje procenat baterije i preostali domet; domet brže pada na auto-putu i po hladnoći. Za dnevni put ne treba puna baterija: 80% je sasvim dovoljno, a iznad toga punjač ionako usporava.',
      },
      {
        art: 'flap',
        title: 'Gde ide utikač',
        body: 'Poklopac priključka je na zadnjem bočnom delu: pritisni ga i otvara se. Dok je auto zaključan, poklopac ostaje zatvoren, pa prvo otključaj.',
      },
      {
        art: 'frunk',
        title: 'Ispod haube je prtljažnik',
        body: 'Pošto napred nema motora, prostor ispod haube je mali drugi prtljažnik, takozvani frunk. U njemu stoji kabl za punjenje, pa se ne kotrlja po zadnjem prtljažniku. Otvara se iz menija Vehicle na ekranu, ne polugom ispod table. Zatvori ga čvrstim pritiskom na haubu i proveri da se zabravio.',
      },
    ],
  },

  howTo: {
    title: 'Kako se koristi Karpul',
    menu: 'Kako se koristi Karpul',
    topics: [
      {
        title: 'Snalaženje',
        steps: [
          '**Vožnje** prikazuju sve vožnje u narednih 90 dana, po danima, a tvoja sledeća je na vrhu. **Automobili** pokazuju ko ima koji zajednički auto i kada. Pod **Ti** su tvoj nalog, **Tvoje vožnje**, pomoć i podešavanja.',
          '**Nova vožnja** dodaje vožnju. Prvo pita ko vozi: **Zajednički auto**, **Moj auto**, ili **Treba mi mesto** kad vozi neko drugi.',
          'Lampica pored naslova svetli dok je tabla uživo: šta kolege urade, vidiš odmah.',
        ],
      },
      {
        title: 'Kako da dobiješ mesto u autu',
        steps: [
          'U **Vožnjama**, filter pored pretrage prikazuje samo **Slobodna mesta**; ili potraži mesto ili vozača.',
          'Dodirni vožnju da je otvoriš, pa **Uđi u ovaj auto**.',
          'Izaberi gde ulaziš. **Negde drugde…** dodaje novo mesto na rutu. Vozač dobija obaveštenje.',
          '**Izađi** te vadi iz auta. Već si u nekom autu tog dana? Drugi auto nudi **Pređi u ovaj auto**.',
        ],
      },
      {
        title: 'Auto je pun',
        steps: [
          'Dodirni **Čekaj mesto**. Prvo mesto koje se oslobodi je tvoje, uz obaveštenje.',
          'Kad dobiješ mesto u drugom autu tog dana, izlaziš iz reda. **Prestani da čekaš** to radi ručno.',
        ],
      },
      {
        title: 'Kako da ponudiš vožnju',
        steps: [
          'Dodirni **Nova vožnja**, pa **Zajednički auto** ili **Moj auto**. Izaberi broj mesta za putnike, dan, vreme i rutu, pa **Dodaj vožnju**.',
          '**U jednom smeru** uklanja vreme povratka i nudi **Dodaj i povratak** za drugi dan.',
          '**Napredno** dodaje ponavljanje svake sedmice (do 26 sedmica), mesta ulaska, razdaljinu, doprinos, kafu i napomenu. Doprinos je samo dogovor: ovde se ništa ne naplaćuje.',
          'Meni ⋯ na tvojoj vožnji služi da je izmeniš, dupliraš, podeliš ili ukloniš. Putnici dobijaju obaveštenje kad se vožnja pomeri ili ukloni.',
          'Na kartici vožnje možeš da dodaš kolegu (potražiš ga po imenu), izvadiš nekog iz auta i dodaš mesto ulaska.',
        ],
      },
      {
        title: 'Mesta na mapi',
        maps: true,
        steps: [
          'Upiši mesto i izaberi ga iz predloga: kancelarije, mesta zajedničkih automobila i mesta koja su kolege već koristile. Predlog stavlja mesto i na mapu.',
          'Dugme **Mapa** pored mesta otvara biranje mesta: dodirni jedno od **Sačuvana mesta**, ili pretraži adresu. Adresa ili **Izaberi na mapi** otvara veliku mapu: pomeraj je dok krug ne bude na tom mestu i dodirni **Uzmi ovu tačku**. **Moja lokacija** počinje od mesta gde si.',
          'Tačka nije obavezna. Vide je svi u Karpulu, pa je ugao ili poznato mesto bolje od ulaznih vrata.',
          'Na vožnji, dugme sa mapom pored svakog mesta otvara ga u aplikaciji za mape. **Prikaži na mapi** crta celu rutu; **Otvori rutu u Mapama** u ⋯ meniju pokreće navigaciju.',
          'Tražio/la si vožnju sa označenim polaskom? Auto koji prolazi blizu nudi da te pokupi tu.',
        ],
      },
      {
        title: 'Zajednički automobili',
        steps: [
          'Zajednički auto ne može dvaput da se rezerviše za isto vreme. **Automobili** pokazuju kada je koji slobodan: dodirni slobodan deo, ili **Rezerviši**, da ga uzmeš.',
          'Svako ima jednu vožnju zajedničkim autom dnevno i jednu sedmično, i ne duže od 24 sata zaredom, osim ako administratori ne podese drugačije. Preko toga, **Zatraži odobrenje administratora**. Vožnja koja čeka odobrenje ne drži auto. Auto van upotrebe ne može da se rezerviše tih dana.',
          'Pre prve vožnje pročitaj **Vodič za zajednički auto**: punjenje službenom karticom i Mazda 6e.',
          'U autu upisuj kilometražu: **Upiši početnu**, **Predaj volan** kad vozi neko drugi, **Auto je vraćen** sa stanjem baterije i eventualnim problemima.',
          '**Zajednički automobili** pokazuju kilometražu, bateriju i prijavljene probleme svakog auta. **Prijavi stanje auta** javlja administratorima.',
          'Ipak ne možeš da voziš? Ukloni vožnju: ako u njoj ima kolega, auto ostaje rezervisan, a putnici dobijaju pitanje da li neko od njih vozi. Ko prvi dodirne **Ja ću voziti** preuzima vožnju.',
        ],
      },
      {
        title: 'Niko ne ide tvojim putem',
        steps: [
          'Dodirni **Nova vožnja**, pa **Treba mi mesto**: dan, otprilike vreme, odakle i dokle.',
          'Vozači koji voze tim putem dobijaju obaveštenje, a svako može da dodirne **Ponudi prevoz** na tabli. Ti dobijaš mesto i obaveštenje.',
        ],
      },
      {
        title: 'Autobus i voz',
        steps: [
          'Dodirni **Nova vožnja**, pa **Zajednički autobus**: izaberi dan i **Zauzmi mesto**, da vozač zna koliko ljudi da sačeka. **Oslobodi mesto** ga vraća.',
          'Tvoje mesto se vidi među vožnjama tog dana, a autobus koji vozi jednom tamo vide svi. Kad prevoznik javi da autobus kasni ili ne vozi, stiže ti obaveštenje i kartica na vrhu **Vožnji**.',
          'Ideš vozom ili nekim svojim autobusom? **Nova vožnja**, pa **Vozom ili autobusom**, i svi to vide. Na putu kolege dovoljno je **Idem i ja**; ništa se ne rezerviše, samo se zna ko putuje zajedno.',
        ],
      },
      {
        title: 'Poruke',
        steps: [
          'Svaka vožnja ima **Poruke**. Svi u autu dobijaju obaveštenje kad napišeš nešto: kašnjenje, skretanje, veliki kofer.',
          'Voziš i kasniš? Na dan vožnje, **Kasniš?** na tvojoj vožnji je jedan dodir: **5 min**, **10 min** ili **15 min**. Putnici dobijaju obaveštenje, a to ide i u poruke.',
        ],
      },
      {
        title: 'Obaveštenja i kalendar',
        steps: [
          'Podešavanja, **Obaveštenja**: **Uključi**, pa izaberi o čemu da te obaveštavamo i koliko pre polaska da te podsetimo.',
          'Na iPhone-u prvo dodaj Karpul na početni ekran (Deli, **Dodaj na početni ekran**).',
          '**Dodaj u kalendar** u meniju ⋯ čuva tu vožnju. U **Tvoje vožnje** je adresa kalendara sa svim tvojim vožnjama; ne deli je ni sa kim.',
          '**Podeli vožnju** šalje link koji kolegi otvara tu vožnju.',
        ],
      },
      {
        title: 'Tvoj nalog',
        steps: [
          'Dodirni svoje ime pod **Ti** (na računaru, na vrhu bočne trake) da dodaš fotografiju, promeniš ime, telefon ili lozinku, ili da se odjaviš.',
          'Tvoj broj telefona se vidi na vožnjama koje voziš, da bi te putnici mogli pozvati.',
          'Zaboravljena lozinka? Zatraži od administratora link za novu lozinku.',
          'Kad je nova verzija spremna, pojavi se kartica: prevuci munju ili dodirni obično dugme.',
        ],
      },
      {
        title: 'Za administratore',
        admin: true,
        steps: [
          '**Odobrenja** prikazuje vožnje zajedničkim autom koje čekaju odgovor. **Odobri** rezerviše auto; **Odbij** uklanja vožnju.',
          'Administrator može da izmeni ili ukloni bilo koju vožnju i upravlja njenim mestima. U formi za vožnju dodirni red sa vozačem da dodaš vožnju u nečije ime.',
          'U **Zajedničkim automobilima**, ⋯ na autu ga menja, povlači ili briše, a dodavanje je na dnu liste. **Označi kao rešeno** briše prijavljeni problem, ⋯ na prijavi je ispravlja ili uklanja, a **Korišćenje** pokazuje kako se automobili koriste.',
          '**Ljudi** služi da postaviš administratore, napraviš link za novu lozinku (prosleđuješ ga lično) i obrišeš naloge.',
          '**Sve vožnje** su sve vožnje u izabranom periodu, uz preuzimanje kao tabelu. **Dnevnik administratora** beleži svaku izmenu tuđe vožnje, auta ili naloga.',
          '**Zajednički autobusi** čuvaju prevoznike i njihove polaske, svaki **Jednom** za jedan dan ili **Svake sedmice**. **Napravi link** daje prevozniku njegovu stranicu za obaveštenja, bez naloga; **Objavi obaveštenje** prenosi ono što ti je javio na drugi način.',
        ],
      },
    ],
    more: 'I dalje ne ide?',
  },

  map: {
    loading: 'Učitavam mapu…',
    failed: 'Mapa nije učitana.',
    noLocation: 'Tvoja lokacija nije dostupna.',
    locating: 'Tražim te…',
    myLocation: 'Moja lokacija',
    usePoint: 'Uzmi ovu tačku',
    moveHint: 'Pomeri mapu da tačka bude tačno na mestu. Vide je svi u Karpulu.',
    mapButton: 'Mapa',
    pinnedShort: 'Na mapi',
    searchAddress: 'Pretraži adresu',
    searchPlaceholder: 'Ulica i broj, ili mesto',
    privacy: 'Ovu tačku vide svi u Karpulu. Dovoljan je ugao ili neko poznato mesto blizu kuće.',
    sourceOffice: 'Kancelarija',
    sourceCar: 'Zajednički auto',
    sourceLearned: 'Korišćeno ranije',
    pickOnMap: 'Izaberi na mapi',
    pinned: 'Na mapi',
    unpinned: 'Nije na mapi',
    useWords: (words) => `Uzmi „${words}”`,
    movePin: (place) => `Pomeri tačku: ${place}`,
    pinFor: (place) => `Tačka na mapi: ${place}`,
    routeOf: (from, to) => `${from} → ${to}`,
    roadIs: (km, minutes) => `${km} km putem, oko ${minutes} min.`,
    notPinned: 'Nije na mapi:',
    navigate: 'Otvori rutu u Mapama',
    toMyPickup: 'Put do mog mesta ulaska',
    openPlace: (place) => `Otvori u Mapama: ${place}`,
    showMap: 'Prikaži na mapi',
    hint: (place, nearBy) => `Tvoj zahtev počinje od mesta ${place}, blizu stanice ${nearBy} na ovoj ruti.`,
    hintGetIn: (place) => `Uđi kod: ${place}`,
    places: 'Mesta',
    kindOffice: 'Kancelarija',
    kindCarHome: 'Mesto zajedničkog auta',
    kindLearned: 'Označeno na vožnji',
    uses: (n) => srPlural(n, 'vožnja', 'vožnje', 'vožnji'),
    move: 'Pomeri',
    rename: 'Preimenuj',
    forget: 'Zaboravi',
    forgetHint: 'Više se ne predlaže. Vožnje zadržavaju svoje tačke.',
    noPlaces: 'Još nema mesta.',
    placeName: 'Naziv',
    homePin: 'Na mapi',
    noPin: 'Nije na mapi',
    dayEmpty: 'Ovog dana nema označenih mesta.',
    dayLabel: (day) => `Mesta ulaska, ${day}`,
    saved: (place) => `Sačuvano: ${place}`,
    searchPlaces: 'Pretraži mesta i adrese',
    searchPlacesPlaceholder: 'Sačuvano mesto, ulica i broj',
    savedPlaces: 'Sačuvana mesta',
    addresses: 'Adrese',
    noSaved: 'Još nema sačuvanih mesta. Pretraži adresu ili izaberi mesto na mapi.',
    nothingFound: 'Ništa nije pronađeno. Probaj drugačije, ili izaberi mesto na mapi.',
    movePinShort: 'Pomeri tačku na mapi',
    namePlaceholder: 'npr. Pumpa na Zemunskoj',
    nameNeeded: 'Daj ime ovom mestu.',
  },

  bus: {
    title: 'Zajednički autobus',
    manage: 'Zajednički autobusi',
    takeSeat: 'Zauzmi mesto',
    giveUp: 'Oslobodi mesto',
    youreIn: 'Imaš mesto',
    full: 'Pun',
    gone: 'Otišao',
    cancelled: 'Otkazan',
    late: (min) => `kasni ${min} min`,
    seatsLeft: (n) => `još ${srPlural(n, 'mesto', 'mesta', 'mesta')}`,
    arrives: (time) => `stiže u ${time}`,
    via: (stops) => `preko: ${stops}`,
    onBoard: (n) => `${srPlural(n, 'putnik', 'putnika', 'putnika')} u autobusu`,
    noBusDay: 'Ovog dana nema autobusa',
    nextBus: (day) => `Sledeći autobus: ${day}`,
    none: 'Još nema autobusa',
    setUp: 'Podesi autobus',
    call: (name) => `Pozovi: ${name}`,
    seat: (provider) => `Autobus · ${provider}`,
    row: (time, origin, destination, provider) => `Autobus, ${time}, ${origin} do ${destination}, ${provider}`,
    days: ['Pon', 'Uto', 'Sre', 'Čet', 'Pet', 'Sub', 'Ned'],
    everyDay: 'Svakog dana',
    news: {
      label: 'Od prevoznika',
      cancelled: 'Autobus je otkazan',
      delayed: (min) => `Autobus kasni ${min} min`,
      info: (provider) => `${provider}: o autobusu`,
      allLines: (provider) => `Svi autobusi prevoznika ${provider}`,
      via: (provider, author) => `${provider}, preneo/la ${author}`,
      see: 'Pogledaj autobus',
      more: (n) => `još ${n}`,
    },
    announce: {
      title: 'Novo obaveštenje',
      kind: 'Šta se desilo',
      kinds: { delay: 'Kasni', cancelled: 'Otkazan', info: 'Vest' },
      line: 'Koji autobus',
      allLines: 'Svi autobusi',
      day: 'Dan',
      oneDay: 'Odnosi se na jedan dan',
      minutes: 'Koliko kasni',
      minutesChoice: (min) => `${min} min`,
      text: 'Poruka',
      post: 'Objavi',
      posting: 'Objavljivanje…',
      posted: 'Objavljeno',
      list: 'Objavljeno',
      none: 'Ništa nije objavljeno.',
      takeBack: 'Povuci',
      shownUntil: (day) => `prikazuje se do ${day}`,
    },
    admin: {
      providers: 'Prevoznici',
      lines: 'Polasci',
      addProvider: 'Dodaj prevoznika',
      addLine: 'Dodaj polazak',
      newProvider: 'Novi prevoznik',
      editProvider: 'Izmeni prevoznika',
      company: 'Firma',
      phone: 'Telefon dispečera',
      noProviders: 'Počni od firme koja vozi autobus.',
      noLines: 'Još nema polazaka.',
      linkOn: (day) => `Link napravljen ${day}`,
      linkOff: 'Nema link',
      makeLink: 'Napravi link',
      newLink: 'Napravi novi link',
      revokeLink: 'Isključi link',
      linkTitle: (name) => `Link za prevoznika ${name}`,
      linkHint: 'Ko otvori ovaj link, objavljuje obaveštenja u ime prevoznika i vidi koliko ljudi dolazi, ali ne i ko. Prikazuje se samo sada, a novi link gasi stari.',
      linkCopied: 'Link je kopiran',
      linkOffDone: 'Link je isključen',
      announce: 'Objavi obaveštenje',
      removeProvider: (name) => `Ukloniti prevoznika ${name}?`,
      removeProviderBody: 'Sa njim odlaze i njegova obaveštenja.',
      newLine: 'Novi polazak',
      editLine: 'Izmeni polazak',
      provider: 'Prevoznik',
      from: 'Od',
      to: 'Do',
      stops: 'Usputne stanice',
      stopsHint: 'Po jedna u redu.',
      departs: 'Polazak',
      arrives: 'Dolazak',
      noArrival: 'Nije navedeno',
      setArrival: 'Dodaj vreme dolaska',
      runs: 'Vozi',
      once: 'Jednom',
      weekly: 'Svake sedmice',
      day: 'Dan',
      runsOn: 'Vozi danima',
      seats: 'Mesta',
      name: 'Naziv',
      note: 'Napomena',
      noteHint: 'Prikazuje se uz autobus: gde staje, šta poneti.',
      retire: 'Povuci iz saobraćaja',
      bringBack: 'Vrati u saobraćaj',
      retired: 'Ne vozi',
      removeLine: (label) => `Ukloniti polazak ${label}?`,
      removeLineBody: 'Svi koji imaju mesto u tom autobusu ostaju bez njega i dobijaju obaveštenje.',
      retireBody: 'Svi koji imaju mesto u tom autobusu ostaju bez njega i dobijaju obaveštenje. Polazak može da se vrati.',
      saved: 'Sačuvano',
    },
    desk: {
      tagline: 'Ono što ovde objaviš stiže ljudima koji imaju mesto u tvom autobusu.',
      coming: 'Ko dolazi',
      count: (taken, seats) => `${taken} od ${seats}`,
      nobody: 'Još niko nije zauzeo mesto.',
      deadLink: 'Ovaj link više ne radi. Zatraži novi od kancelarije.',
      noLines: 'Kancelarija još nije dodala tvoje autobuse.',
    },
  },

  trip: {
    newTitle: 'Idem vozom ili autobusom',
    editTitle: 'Izmeni put',
    mode: 'Čime',
    modes: { train: 'Voz', bus: 'Autobus' },
    day: 'Dan',
    leaves: 'Polazak',
    from: 'Od',
    to: 'Do',
    note: 'Napomena',
    notePlaceholder: 'Koji voz, gde se nalazimo',
    post: 'Objavi',
    posted: 'Objavljeno. Kolege mogu da ti se pridruže',
    saved: 'Sačuvano',
    by: (mode, name) => `${mode === 'train' ? 'Voz' : 'Autobus'} · ${name}`,
    row: (mode, time, origin, destination, name) => `${mode === 'train' ? 'Voz' : 'Autobus'}, ${time}, ${origin} do ${destination}, ${name}`,
    going: (n) => srPassengers(n),
    mine: 'Ideš',
    people: (n) => `Putuje: ${srPlural(n, 'osoba', 'osobe', 'osoba')}`,
    join: 'Idem i ja',
    leave: 'Ipak ne idem',
    callOff: 'Otkaži put',
    callOffTitle: 'Otkazati put?',
    callOffBody: (n) => (n === 0 ? 'Još ti se niko nije pridružio.' : n === 1 ? 'Obaveštenje stiže kolegi koji ide s tobom.' : 'Obaveštenje stiže kolegama koje idu s tobom.'),
    calledOff: 'Put je otkazan',
    left: 'Prošao',
    missing: 'Tog puta više nema',
  },

  notices: {
    label: 'Izgubljena mesta',
    takenOut: (by) => `${by} te je uklonio/la iz auta`,
    guestTakenOut: (by, name) => `${by} je uklonio/la iz auta: ${name}`,
    rideRemoved: (by) => `${by} je uklonio/la vožnju u kojoj si bio/la`,
    guestRideRemoved: (by, name) => `${by} je uklonio/la vožnju, a u njoj je bio/la ${name}`,
    seeDay: 'Pogledaj taj dan',
    gotIt: 'U redu',
  },

  tour: {
    count: (n, of) => `${n} od ${of}`,
    next: 'Dalje',
    back: 'Nazad',
    done: 'Završi',
    skip: 'Preskoči obilazak',
    menu: 'Obilazak aplikacije',
    steps: {
      find: ['Tri mesta', 'Vožnje su sve vožnje od danas, a tvoja sledeća je na vrhu. Automobili su zajednički automobili po satima. Ti su tvoj nalog, tvoje vožnje i podešavanja.'],
      offer: ['Ideš negde kolima?', 'Nova vožnja prvo pita ko vozi: zajednički auto, tvoj auto, ili ti treba mesto. Zatim dan i putanju. Kolege koje idu tvojim putem ulaze, a ti dobijaš obaveštenje.'],
      cars: ['Zajednički automobili', 'Ovde svaki auto ima svoj dan kao red vožnje: dodirni slobodan deo, ili Rezerviši, da ga uzmeš. Dodirni auto da vidiš kako stoji (kilometraža, baterija, kvarovi).'],
    },
    wide: {
    },
  },

  whatsNew: {
    title: 'Šta je novo',
    menu: 'Šta je novo',
    next: 'Dalje',
    back: 'Nazad',
    done: 'Važi',
    step: (n, of) => `${n} od ${of}`,
    entries: {
      handOver: {
        title: 'Predaj ključeve, ne putnike',
        body: 'Zajednički auto sa putnicima više ne može samo da nestane. Ipak ne ideš? **Ukloni vožnju** sada prvo pita ko preuzima volan: dodirni putnika i od tada on/ona vozi, ti izlaziš, a svi dobijaju obaveštenje. Vožnja se briše samo ako niko u autu ne može da vozi, i to za sve, a taj auto ti tog dana više nije dostupan, pa nema menjanja pune Mazde za praznu. Izbacivanje nekog drugog iz zajedničkog auta sada je posao administratora; sam/a izlaziš i dalje jednim dodirom. Delimo vožnju, ne ostavljamo ljude na trotoaru.',
      },
      joinLink: {
        title: 'Ti sad čuvaš vrata',
        body: 'Karpul se sprema da primi i druge firme, svaku na svojoj adresi. Pod **Ljudi**, **Ko može da se pridruži** određuje ko sme da napravi nalog ovde: **svako ko zna adresu** (kao i do sada), **svako sa linkom za pridruživanje** koji ti deliš, ili **samo oni koje doda administrator**. **Dodaj osobu** pravi nalog za nekoga i daje ti link za jednu upotrebu kojim postavlja lozinku. Izbacivač sa spiskom, samo bez spiska.',
      },
      donate: {
        title: 'Časti aplikaciju kafom',
        body: 'Karpul radi na server, malo struje i nerazumnu količinu kafe. Ako ti je uštedeo poneko čekanje na stanici, **Podrži Karpul** pod **Pomoć** (kartica **Ti**) prikazuje IPS QR kod: izaberi iznos, otvori aplikaciju banke, **IPS skeniraj**, gotovo. Potpuno dobrovoljno: mesta u kolima ostaju besplatna u svakom slučaju, i niko ne saznaje ko je dao.',
      },
      train: {
        title: 'U vozu ima mesta i za kolege',
        body: 'Ideš vozom? Javi. **Nova vožnja**, pa **Vozom ili autobusom**: dan, vreme, pravac i reč-dve o tome koji je voz. Put se vidi svima na **Vožnjama**, pored automobila, a jedan dodir na **Idem i ja** dovodi kolegu na sedište do tvog. Niko ne vozi i ništa se ne rezerviše, samo se zna ko putuje zajedno. Pravljenje da se niste videli na peronu zvanično je ukinuto.',
      },
      bus: {
        title: 'Autobus je ušao u Karpul',
        body: "Kad firma iznajmi autobus, za tim-bilding ili za svaki ponedeljak, on je sada u Karpulu. Autobus koji vozi jednom vidi se na **Vožnjama** tog dana; svaki autobus je pod **Nova vožnja**, **Zajednički autobus** (i pod **Ti**). **Zauzmi mesto**, da vozač zna koliko ljudi da sačeka. Kad prevoznik javi da autobus kasni ili ne vozi, to čuješ pravo od njega: stiže obaveštenje i kartica na vrhu **Vožnji**. Nema više pravljenja društva stanici dok autobus spava.",
      },
      busAdmin: {
        title: 'Sada vodiš autobusku firmu (skoro)',
        body: "**Zajednički autobusi** pod **Upravljanje** čuvaju polaske: dodaj firmu, pa svaki autobus, **Jednom** za jedan dan ili **Svake sedmice** (povratak je poseban polazak). **Napravi link** daje prevozniku njegovu stranicu, bez naloga: tamo objavljuje kašnjenja i otkazivanja pravo ljudima koji imaju mesto i vidi koliko ih dolazi svakog dana, ali ne i ko. Link je otišao na pogrešnu adresu? Napravi novi i stari prestaje da radi. Javili su telefonom? **Objavi obaveštenje** prenosi poruku u njihovo ime.",
      },
      privateRide: {
        title: 'Samo sa spiska',
        body: 'Nije svaka vožnja za celu firmu. Voziš svoj auto? Uključi **Privatna vožnja** u formi za vožnju (pod **Napredno**) i vožnja je samo za ljude sa tvoje **liste gostiju**, plus one koje ti dodaš. Niko drugi je ne vidi, ni na tabli ni preko linka. Lista je pod **Ti**, važi za svaku tvoju privatnu vožnju, a na nju može i drugarov majstor, samo da ima nalog. Zajednički automobili ostaju svačiji, pa tog prekidača kod njih nema. Crveni tepih nije u ponudi.',
      },
      rideName: {
        title: 'Daj joj ime',
        body: '„Beograd do Novog Sada“ opisuje pola table. Upiši **Naziv** u formi za vožnju (pod **Napredno**) i vožnja se svuda zove tako: u listi, na svom ekranu, u kalendaru i u pregledu kad podeliš link. Kad smo kod linka: sad uvek pokazuje vožnju sa koje je kopiran, čak i kad bi chat aplikacija radije pokazala prošlonedeljnu.',
      },
      newLook: {
        title: 'Karpul se podšišao',
        body: 'Ista aplikacija, mnogo manje toga na ekranu. Sada su tu tri kartice: **Vožnje** (tvoja sledeća je na vrhu), **Automobili** (dan svakog zajedničkog auta kao red vožnje, sa **Rezerviši** u njegovom redu) i **Ti** (tvoje vožnje, podešavanja i pomoć, koji su se krili iza menija). Jedno dugme dodaje sve: **Nova vožnja** prvo pita ko vozi, pa niko ne traži mesto kad je hteo auto. Kad otvoriš vožnju, prvo vidiš ljude, pa tek onda papirologiju, a dugme zbog kog si došao/la stoji na dnu. I automobili konačno liče na sebe.',
      },
      giveCar: {
        title: 'Predaj ključeve, ne problem',
        body: 'Voziš, a neko u autu bi radije seo za volan? Otvori **⋯** na vožnji, dodirni **Predaj auto putniku** i izaberi kome. Od tada vozi on/ona, a ti dobijaš to mesto u autu, pa niko ne ostaje bez mesta. Ipak ne ideš? Posle samo izađi iz auta. Novi vozač i ostali u autu dobijaju obaveštenje, i niko ne mora ništa da otkazuje.',
      },
      noDriver: {
        title: 'Niko za volanom? Ne zadugo',
        body: 'Kad vozač otkaže zajednički auto u kom ima putnika, putnici više nemaju vremena do samog polaska da se snađu. Kartica sada pokazuje **rok**: veče pre u 18:00, ili sat pre polaska kad je u poslednji čas. Nekoliko sati pre roka svi u autu dobijaju još jedan podsetnik, a administratori mogu da **Izaberu vozača** ili **Otkažu vožnju** pravo sa kartice, ili da je nađu u **Odobrenjima**. Ako niko ne preuzme do roka, vožnja se otkazuje i auto je slobodan za nekog kome zaista treba. Nema više iznenađenja tačno u 08:00.',
      },
      passkey: {
        title: 'Tvoj palac je sada lozinka',
        body: 'Dosta ti je lozinki? **Tvoj nalog** sada ima **Pristupne ključeve**: dodirni **Dodaj pristupni ključ na ovom uređaju**, pokaži telefonu prst ili lice, i od tada te **Prijavi me pristupnim ključem** na ekranu za prijavu pušta bez kucanja. Lozinka i dalje važi, za dane kad ti je palac zauzet kafom.',
      },
      imHere: {
        title: 'Tu sam! (I oni koji nisu bili)',
        body: 'Na dan vožnje, pola sata pre polaska, na tvom mestu se pojavljuje dugme **Na mestu sam ulaska**. Jedan dodir, vozač dobija obaveštenje i ceo auto to vidi, pa niko ne kruži oko zgrade. Vozači: kad vožnja krene, **Nije se pojavio/la** pored putnika beleži prazno mesto. Putnik za to sazna, a ta vožnja se više ne računa u brojkama. Bez ljutnje, samo pošteni kilometri.',
      },
      offlineRides: {
        title: 'Nema signala? Nema drame',
        body: 'Garaže i liftovi jedu signal za doručak. Karpul sada čuva kopiju **tvojih predstojećih vožnji** na telefonu: kad nema veze, tabla pokazuje karticu **Nema veze** sa vremenom polaska, mestom ulaska, vozačem i brojem za poziv, i kaže koliko je kopija stara. Čim se signal vrati, vraća se i tabla uživo.',
      },
      forgotPassword: {
        title: 'Zaboravio/la si lozinku? Dešava se i najboljima',
        body: 'Ekran za prijavu sad ima **Zaboravio/la si lozinku?**. Upiši korisničko ime i administratori dobijaju zahtev umesto tebe, a na tvom ekranu stoji kod od četiri cifre koji mogu da te zamole da pročitaš (dokaz da si to ti, a ne kolega šaljivdžija). Kad administrator odobri pod **Odobrenja**, isti ekran pokaže **Nova lozinka**. Aplikaciju slobodno zatvori u međuvremenu; pamti da si tražio/la.',
      },
      officeMail: {
        title: 'Da li je mejl otišao? Reci',
        body: 'Mejl kancelariji posle uzimanja službenog auta sad ostavlja trag. Poslao si ga? **Poslao/la sam**. Napisao si ga iz svog sandučeta pre nego što je aplikacija pitala? **Već sam poslao/la**. Nešto te omelo? Kartica vožnje te pristojno podseća dok to ne uradiš. Vožnja koja je čekala odobrenje pita čim administrator kaže da, obaveštenjem koje navodi auto i dan, jer niko ne pamti šta je rezervisao prošlog utorka.',
      },
      carMail: {
        title: 'Papirologija se piše sama',
        body: 'Uzimanje službenog auta sad ima još jedan korak: gotov mejl kancelariji, sa svim administratorima u kopiji, ko ima koji auto od kad do kad. Nije opciono: dodirni **Otvori u mejlu**, baci pogled, pošalji. Aplikacija ga i potpiše, da niko ne pomisli da si odjednom zavoleo formulare.',
      },
      tourSpotlight: {
        title: 'Obilazak gasi svetla',
        body: 'Obilazak sad zatamni ekran i uperi zeleni krug baš u dugme o kom priča, sa karticom odmah pored, a dugmad stoje u mestu od koraka do koraka. Propustio si ga kao novajlija? **Obilazak aplikacije** u meniju, pod **Pomoć**, pušta ga ponovo. Kokice nisu uključene.',
      },
      noYou: {
        title: 'Manje tebe, u dobrom smislu',
        body: 'Kartica **Ti** ispod automobila tog dana je otišla. Govorila je da li si u nekom autu, što sam auto već kaže, i bila je mesto gde se spušta ime pri prevlačenju, kog takođe više nema. Ono za šta je valjala ostaje: **Zatraži prevoz** stoji odmah ispod automobila kad tog dana nemaš nijedan.',
      },
      pickAfter: {
        title: 'Prvo dodir, pa pitanja',
        body: '**Uđi u ovaj auto** sada posle dodira pita **gde ulaziš?**, kao spisak mesta na ruti, sa licima onih koji već ulaze na svakom. Jedan dodir i unutra si. Nema više malog dugmeta za mesto ulaska koje je trebalo podesiti unapred (i zaboraviti). Penzionisali smo i prevlačenje imena na auto: svi su ionako samo dodirivali.',
      },
      whoWhere: {
        title: 'Lica na ruti',
        body: 'Ruta na kartici vožnje sada pokazuje **ko gde ulazi**: lice svakog putnika stoji pored njegovog mesta ulaska, tvoje sa zelenim okvirom. Nema više skrolovanja niz spisak da bi saznao/la da li Marko čeka kod kancelarije ili na stanici, i nema više prolaženja pored njega.',
      },
      outOfService: {
        title: 'I auti uzimaju bolovanje',
        body: 'I zajednički auto ponekad mora da odmori. Kad ode na servis, administratori ga stave **van upotrebe**: to piše na njegovoj kartici, ti dani u kalendaru pocrvene i niko ne može da ga rezerviše, koliko god kuckao. Ako si ga već rezervisao/la, saznaćeš na vreme, a ne pored praznog parking mesta. Usput: **Tvoje vožnje** sada pokazuju koliko dinara vredi gorivo koje si uštedeo/la, po zvaničnoj ceni. Da znaš tačno koliko si plemenit/a.',
      },
      fleetUpkeep: {
        title: 'Najbolji drug menadžera voznog parka',
        body: '**Zajednički automobili** dobili su dve nove kartice. **Održavanje** pamti registraciju, osiguranje, servis i gume svakog auta umesto tebe, i podseća 30, 7 i 1 dan ranije (za letnje gume u novembru i glasnije). Tu auto ide i **van upotrebe**. **Troškovi** gutaju račune: gorivo, putarine, parking, pranje. Izračunaju dinare po kilometru i uhvate kilometre koji su se sami odvezli između vožnji. Zvanična cena goriva menja se svakog petka, pa neka se menja i tvoja, pod **Troškovi**. Problemi sada imaju status, **Korišćenje** određuje koliko zajedničkog auta ko dobija, a **Tvoje vožnje** pokazuju uštedu goriva u dinarima.',
      },
      monthSummary: {
        title: 'Kraj meseca bez suza nad tabelom',
        body: '**Sve vožnje** imaju karticu **Mesec**: kilometri svakoga, zajedničkim i svojim autom, vožnje kao putnik i naknada za sopstveni auto (30 % cene litra po kilometru, po zvaničnoj ceni), po sektorima, uz učtivu oznaku za svakog ko pređe neoporezivi iznos. Jedan klik i računovodstvo ima svoju tabelu. Pod **Ljudi** sada ide sektor, lično pravo na zajednički auto i **Isključi nalog** za one koji su otišli na zelenije pašnjake. A **Spisak za garažu** može trajno da pusti tablicu, pa stalni gosti više nisu vest.',
      },
      pickColleague: {
        title: 'Kolege se biraju, ne kucaju',
        body: '**Dodaj kolegu** na kartici vožnje sada pretražuje ljude koji imaju nalog: ukucaj nekoliko slova i dodirni ime. Ime pod kojim niko nema nalog više ne može da zauzme mesto, pa svako mesto pripada nekome ko ga vidi, dobija podsetnike i može da ga se odrekne.',
      },
      impact: {
        title: 'Koliko su tvoja mesta skinula sa puta',
        body: '**Tvoje vožnje** sada sabiraju kilometre autom koje su tvoje vožnje uštedele, i otprilike CO₂ i gorivo uz njih: svaki putnik je jedan auto ostavljen kod kuće, podeljeno pola-pola između vozača i putnika. Administratori vide ceo tim u kartici **Korišćenje**. Novo u grupi **Pomoć**: **Obilazak aplikacije**.',
      },
      addedBy: {
        title: 'Ko je dodao vožnju',
        body: 'Vožnja koju je administrator dodao u tvoje ime sada to piše na kartici: **Dodao/la** i ime administratora, za svaku nedelju ponavljanja. **Sve vožnje** to pokazuju ispod vozača i nose u tabeli, a **Dnevnik administratora** i dalje čuva zapis.',
      },
      seatNotice: {
        title: 'Gubitak mesta više ne prolazi neprimećeno',
        body: 'Ako neko iz auta ukloni tebe ili kolegu koga si ti dodao/la, ili ukloni vožnju, saznaćeš: push obaveštenjem koje ne može da se isključi i karticom na vrhu table dok ne dodirneš **U redu**. U porukama vožnje ostaje zapis ko je to uradio. Vožnje iz papirnog dnevnika zajedničke Mazde ne primaju putnike dok vozač ne dodirne **Potvrdi vožnju**.',
      },
      carWhere: {
        title: 'Gde je koji zajednički auto',
        body: '**Zajednički automobili** sada pokazuju gde je svaki auto: na putu i ko ga vozi, ili gde ga je ostavila poslednja vožnja. Računa se iz vožnji svaki put kad ih otvoriš. Vožnja koju vodiš ima i svoje dugme **Izmeni** na kartici.',
      },
      carBusy: {
        title: 'Zauzeti dani su crveni',
        body: 'Kad zakazuješ zajednički auto, kalendar crveno boji dane kad je auto već zauzet u satima koje si izabrao, i oni ne mogu da se izaberu. Nova vožnja počinje od prvog dana kad je auto slobodan, a zauzet termin ne može da se sačuva, ni u nedeljnom ponavljanju.',
      },
      prefill: {
        title: 'Nova vožnja kreće od tvoje poslednje',
        body: 'Kad dodaješ vožnju, auto, mesta, vreme i ruta se popunjavaju kao u tvojoj poslednjoj vožnji, za izabrani dan. Isključi **Popuni kao moju poslednju vožnju** na vrhu forme za praznu; Karpul pamti izbor na svakom uređaju.',
      },
      consent: {
        title: 'Putnici prvo pristaju na izmenu',
        body: 'Kad vozač pomeri dan, vreme ili rutu vožnje sa putnicima, putnici se pitaju pre nego što se promeni. Putnik može i da predloži drugo vreme sa kartice vožnje.',
      },
    },
  },

  apiError: srApiError,
}

/** Both dictionaries, for tests that check every entry has both languages. */
export const MESSAGES: Record<Locale, Messages> = { en, sr }

/** The current language's messages, for code that is not a component. */
export function messages(): Messages {
  return MESSAGES[getLocale()]
}

/** The current language's messages; re-renders the component when the language changes. */
export function useT(): Messages {
  return MESSAGES[useLocale()]
}
