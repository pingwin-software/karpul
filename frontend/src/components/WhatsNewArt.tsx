import { BellIcon, BriefcaseIcon } from './icons'
import { SantaHat } from './holiday/SantaHat'
import { Logo } from './Logo'
import type { DemoKey } from '../lib/whatsNew'

/**
 * The moving picture of each What's new entry: a small piece of the screen it
 * is about, playing out on a loop (the keyframes are `.wn-*` in
 * styles/extras.css, still under reduced motion). Drawn with the app's own
 * classes for colour, so it follows the theme. A new entry adds its demo here.
 */
export function WhatsNewArt({ demo }: { demo: DemoKey }) {
  return (
    <div className={`wn-art wn-${demo}`} aria-hidden="true">
      {demo === 'holiday' ? <HolidayDemo /> : demo === 'guestGroups' ? <GuestGroupsDemo /> : demo === 'activity' ? <ActivityDemo /> : demo === 'clientSeat' ? <ClientSeatDemo /> : demo === 'handOver' ? <HandOverDemo /> : demo === 'joinLink' ? <JoinLinkDemo /> : demo === 'donate' ? <DonateDemo /> : demo === 'train' ? <TrainDemo /> : demo === 'bus' ? <BusDemo /> : demo === 'busAdmin' ? <BusAdminDemo /> : demo === 'privateRide' ? <PrivateRideDemo /> : demo === 'rideName' ? <RideNameDemo /> : demo === 'newLook' ? <NewLookDemo /> : demo === 'giveCar' ? <GiveCarDemo /> : demo === 'noDriver' ? <NoDriverDemo /> : demo === 'passkey' ? <PasskeyDemo /> : demo === 'imHere' ? <ImHereDemo /> : demo === 'offlineRides' ? <OfflineRidesDemo /> : demo === 'forgotPassword' ? <ForgotPasswordDemo /> : demo === 'officeMail' ? <OfficeMailDemo /> : demo === 'carMail' ? <CarMailDemo /> : demo === 'tourSpotlight' ? <TourSpotlightDemo /> : demo === 'noYou' ? <NoYouDemo /> : demo === 'pickAfter' ? <PickAfterDemo /> : demo === 'whoWhere' ? <WhoWhereDemo /> : demo === 'outOfService' ? <OutOfServiceDemo /> : demo === 'fleetUpkeep' ? <FleetUpkeepDemo /> : demo === 'monthSummary' ? <MonthSummaryDemo /> : demo === 'pickColleague' ? <PickColleagueDemo /> : demo === 'impact' ? <ImpactDemo /> : demo === 'addedBy' ? <AddedByDemo /> : demo === 'seatNotice' ? <SeatNoticeDemo /> : demo === 'carWhere' ? <CarWhereDemo /> : demo === 'carBusy' ? <CarBusyDemo /> : demo === 'prefill' ? <PrefillDemo /> : <ConsentDemo />}
    </div>
  )
}

const Tick = () => (
  <svg viewBox="0 0 16 16" width="14" height="14">
    <path d="M4 8.5 7 11l5-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

/** Holiday decorations: the lights are up, it snows, and the hat drops onto the mark. */
function HolidayDemo() {
  return (
    <div className="wn-card wn-holiday">
      <span className="holiday-lights" />
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <span key={i} className="wn-holiday-flake" style={{ ['--i' as string]: i }} />
      ))}
      <span className="wn-holiday-mark">
        <Logo size={64} plain />
        <svg className="wn-holiday-hat" viewBox="0 0 64 64" width="64" height="64" overflow="visible">
          <SantaHat transform="translate(13 5) rotate(-24)" />
        </svg>
      </span>
    </div>
  )
}

/** A car whose driver cancelled: the deadline runs down, a new driver drops in, the tag turns green. */
/** The driver and a passenger swap places: the passenger rises to the wheel, the driver drops into the seat. */
/** The new look: your next ride as a card, and the three tabs with the pill gliding between them beside *New ride*. */
function NewLookDemo() {
  return (
    <div className="wn-look">
      <div className="wn-look-next">
        <span className="wn-line wn-look-cap" />
        <span className="wn-look-time">08:00</span>
        <span className="wn-line wn-line-label" />
      </div>
      <div className="wn-look-bar">
        <div className="wn-look-tabs">
          <span className="wn-look-pill" />
          <span className="wn-look-tab" />
          <span className="wn-look-tab" />
          <span className="wn-look-tab" />
        </div>
        <span className="wn-look-new">
          <span className="wn-line" />
        </span>
      </div>
    </div>
  )
}

/** Guest groups: the ride is for one group, then the other; each time only that group's person stays on the board. */
function GuestGroupsDemo() {
  return (
    <div className="wn-card wn-private wn-groups">
      <div className="wn-here-row wn-groups-chips">
        <span className="wn-groups-chip wn-groups-a">
          <span className="wn-line" />
        </span>
        <span className="wn-groups-chip wn-groups-b">
          <span className="wn-line" />
        </span>
      </div>
      <div className="wn-here-row wn-groups-a">
        <span className="wn-pax-avatar">MB</span>
        <span className="wn-here-text">
          <span className="wn-line wn-line-label" />
        </span>
        <span className="wn-private-tick">
          <Tick />
        </span>
      </div>
      <div className="wn-here-row wn-groups-b">
        <span className="wn-pax-avatar">ZK</span>
        <span className="wn-here-text">
          <span className="wn-line wn-line-label" />
        </span>
        <span className="wn-private-tick">
          <Tick />
        </span>
      </div>
    </div>
  )
}

/** A private ride: the lock closes, the guest's row lights up with a tick, the other one's fades away. */
function PrivateRideDemo() {
  return (
    <div className="wn-card wn-private">
      <div className="wn-here-row">
        <span className="tag tag-icon wn-private-tag">
          <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path className="wn-private-shackle" d="M5 7V5a3 3 0 0 1 6 0v2" />
            <rect x="3.5" y="7" width="9" height="6.5" rx="1.6" fill="currentColor" stroke="none" />
          </svg>
          <span className="wn-line" />
        </span>
      </div>
      <div className="wn-here-row wn-private-guest">
        <span className="wn-pax-avatar">MB</span>
        <span className="wn-here-text">
          <span className="wn-line wn-line-label" />
        </span>
        <span className="wn-private-tick">
          <Tick />
        </span>
      </div>
      <div className="wn-here-row wn-private-other">
        <span className="wn-pax-avatar">ZK</span>
        <span className="wn-here-text">
          <span className="wn-line wn-line-label" />
        </span>
      </div>
    </div>
  )
}

/** A ride's row: the name writes itself in over the way it goes. */
function RideNameDemo() {
  return (
    <div className="wn-card wn-name">
      <div className="wn-here-row">
        <span className="wn-name-time">08:30</span>
        <span className="wn-here-text">
          <strong className="wn-name-text">Team offsite</strong>
          <span className="wn-line wn-name-way" />
        </span>
      </div>
      <div className="wn-here-row">
        <span className="wn-name-time">17:00</span>
        <span className="wn-here-text">
          <span className="wn-line wn-line-label" />
          <span className="wn-line wn-name-way" />
        </span>
      </div>
    </div>
  )
}

function GiveCarDemo() {
  return (
    <div className="wn-card wn-give">
      <div className="wn-here-row">
        <span className="wn-pax-avatar wn-give-up">SK</span>
        <span className="wn-here-text">
          <span className="wn-line wn-line-label" />
          <span className="tag tag-green wn-give-wheel">
            <span className="wn-line" />
          </span>
        </span>
      </div>
      <div className="wn-here-row">
        <span className="wn-pax-avatar wn-give-down">VB</span>
        <span className="wn-here-text">
          <span className="wn-line wn-line-label" />
        </span>
      </div>
    </div>
  )
}

/** A seat given to a client: a row slides into the list, tagged as a client. */
/** Activity: five taps ring out from the wordmark, then the week's lines slide in, a notification among them. */
function ActivityDemo() {
  return (
    <div className="wn-card wn-give">
      <div className="wn-activity-mark">
        <span className="wn-activity-tap" />
        <Logo size={22} />
        <span className="wn-line wn-line-label" />
      </div>
      <div className="wn-here-row wn-activity-row">
        <span className="wn-pax-avatar">VB</span>
        <span className="wn-here-text">
          <span className="wn-line wn-line-label" />
        </span>
      </div>
      <div className="wn-here-row wn-activity-row wn-activity-row-2">
        <span className="wn-activity-bell">
          <BellIcon size={13} />
        </span>
        <span className="wn-here-text">
          <span className="wn-line wn-line-label" />
          <span className="wn-line wn-activity-warn" />
        </span>
      </div>
    </div>
  )
}

function ClientSeatDemo() {
  return (
    <div className="wn-card wn-give">
      <div className="wn-here-row">
        <span className="wn-pax-avatar">VB</span>
        <span className="wn-here-text">
          <span className="wn-line wn-line-label" />
        </span>
      </div>
      <div className="wn-here-row wn-client-in">
        <span className="wn-pax-avatar">MM</span>
        <span className="wn-here-text">
          <span className="wn-line wn-line-label" />
          <span className="tag tag-muted wn-client-tag">
            <BriefcaseIcon size={12} />
            <span className="wn-line" />
          </span>
        </span>
      </div>
    </div>
  )
}

/** Removing a shared car with people in it: the driver slides out of the seat, a passenger rises to the wheel. */
function HandOverDemo() {
  return (
    <div className="wn-card wn-give">
      <div className="wn-here-row">
        <span className="wn-nodriver-seat">
          <span className="wn-pax-avatar wn-handover-old">VB</span>
          <span className="wn-pax-avatar wn-give-up">SK</span>
        </span>
        <span className="wn-here-text">
          <span className="wn-line wn-line-label" />
          <span className="tag tag-green wn-give-wheel">
            <span className="wn-line" />
          </span>
        </span>
      </div>
      <div className="wn-here-row">
        <span className="wn-pax-avatar wn-handover-empty" />
        <span className="wn-here-text">
          <span className="wn-line wn-line-label wn-handover-empty" />
        </span>
      </div>
    </div>
  )
}

function NoDriverDemo() {
  return (
    <div className="wn-card">
      <div className="wn-here-row">
        <span className="wn-nodriver-seat">
          <span className="wn-pax-avatar wn-nodriver-old">DD</span>
          <span className="wn-pax-avatar wn-nodriver-new">SK</span>
        </span>
        <span className="wn-here-text">
          <span className="wn-line wn-line-label" />
          <span className="wn-nodriver-tags">
            <span className="tag tag-amber wn-nodriver-wanted">
              <span className="wn-line" />
            </span>
            <span className="wn-nodriver-found">
              <span className="wn-line" />
            </span>
          </span>
        </span>
      </div>
      <div className="wn-nodriver-clock">
        <i />
      </div>
    </div>
  )
}

/** The sign-in card: the password field fades, the passkey button is pressed, a tick lets you in. */
function PasskeyDemo() {
  return (
    <div className="wn-card wn-passkey">
      <div className="wn-field wn-passkey-password">
        <span className="wn-field-text">••••••••</span>
      </div>
      <div className="wn-passkey-btn">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="8" cy="15" r="4" />
          <path d="m11 12 8-8m-3 3 2.5 2.5M14 9l2 2" />
        </svg>
        <span className="wn-line" />
      </div>
      <div className="wn-pax">
        <span className="wn-pax-dot wn-passkey-in">
          <Tick />
        </span>
      </div>
    </div>
  )
}

/** A passenger's row: the button is pressed and turns into "at the pickup point" for the whole car. */
function ImHereDemo() {
  return (
    <div className="wn-card wn-here">
      <div className="wn-here-row">
        <span className="wn-pax-avatar">MD</span>
        <span className="wn-here-text">
          <span className="wn-line wn-line-label" />
          <span className="wn-here-tag">
            <span className="wn-here-pin" />
            <span className="wn-line" />
          </span>
        </span>
      </div>
      <div className="wn-here-btn">
        <span className="wn-here-pin" />
        <span className="wn-line" />
      </div>
    </div>
  )
}

// A made-up code, seven by seven: the three corner squares and a few modules.
const DONATE_QR = '1110101' + '1010010' + '1110110' + '0001001' + '1110101' + '1010011' + '1110110'

/** Support Karpul: the amount slides along and the code redraws for each. */
function DonateDemo() {
  return (
    <div className="wn-card">
      <div className="wn-donate-qr">
        {[...DONATE_QR].map((c, i) => (
          <span key={i} className={c === '1' ? 'on' : undefined} />
        ))}
      </div>
      <div className="wn-donate-seg">
        <span className="wn-donate-thumb" />
        <b>200</b>
        <b>500</b>
        <b>1000</b>
      </div>
    </div>
  )
}

/** A colleague's train on the board: *I'm coming too* is pressed, and one face after another joins the first. */
function TrainDemo() {
  return (
    <div className="wn-card wn-busdemo">
      <div className="wn-here-row">
        <span className="wn-bus-time">07:32</span>
        <span className="wn-here-text">
          <span className="wn-line" />
          <span className="wn-line wn-line-label" />
        </span>
      </div>
      <div className="wn-train-faces">
        <span className="wn-train-face">A</span>
        <span className="wn-train-face wn-train-b">M</span>
        <span className="wn-train-face wn-train-c">J</span>
      </div>
      <div className="wn-here-btn wn-bus-btn">
        <span className="wn-line" />
      </div>
    </div>
  )
}

/** A departure: the button is pressed, *You're in* takes its place, and the provider's "15 min late" drops in under it. */
function BusDemo() {
  return (
    <div className="wn-card wn-busdemo">
      <div className="wn-here-row">
        <span className="wn-bus-time">06:45</span>
        <span className="wn-here-text">
          <span className="wn-line" />
          <span className="wn-line wn-line-label" />
        </span>
        <span className="wn-bus-in">
          <Tick />
        </span>
      </div>
      <div className="wn-here-btn wn-bus-btn">
        <span className="wn-line" />
      </div>
      <div className="wn-bus-late">
        <span className="wn-bus-horn" />
        <span className="wn-line" />
        <span className="wn-bus-min">+15</span>
      </div>
    </div>
  )
}

/** The admin's side: the provider's link is made, and through it an announcement arrives and the head count ticks up. */
function BusAdminDemo() {
  return (
    <div className="wn-card wn-busdemo">
      <div className="wn-bus-link">
        <span className="wn-bus-key" />
        <span className="wn-line" />
        <span className="wn-bus-in wn-bus-copied">
          <Tick />
        </span>
      </div>
      <div className="wn-bus-late wn-bus-word">
        <span className="wn-bus-horn" />
        <span className="wn-line" />
      </div>
      <div className="wn-here-row wn-bus-count">
        <span className="wn-bus-time">06:45</span>
        <span className="wn-here-text">
          <span className="wn-line" />
        </span>
        <span className="wn-bus-n">12 / 30</span>
      </div>
    </div>
  )
}

/** The signal drops, and your next rides stay on the card all the same. */
function OfflineRidesDemo() {
  return (
    <div className="wn-card wn-offline">
      <div className="wn-offline-head">
        <span className="wn-offline-bars">
          <i />
          <i />
          <i />
          <i />
        </span>
        <span className="wn-line wn-line-label" />
      </div>
      {['07:30', '16:15'].map((time, i) => (
        <div key={time} className="wn-offline-ride" style={{ ['--i' as string]: i }}>
          <span className="wn-busy-time">{time}</span>
          <span className="wn-line" />
        </div>
      ))}
    </div>
  )
}

/** The board dims, a ring lands on the tabs, then glides to the plus with its card. */
function TourSpotlightDemo() {
  return (
    <div className="wn-card wn-spot">
      <div className="wn-spot-bar">
        <span className="wn-spot-tabs">
          <span className="wn-line" />
          <span className="wn-line" />
          <span className="wn-line" />
        </span>
        <span className="wn-spot-plus">+</span>
      </div>
      <span className="wn-line" />
      <span className="wn-line wn-line-label" />
      <span className="wn-spot-hole" />
      <span className="wn-spot-tip">
        <span className="wn-line" />
        <span className="wn-line wn-line-label" />
      </span>
    </div>
  )
}

/** The You card folds away under the cars, and Ask for a ride moves up into its place. */
function NoYouDemo() {
  return (
    <div className="wn-card wn-noyou">
      <span className="wn-line wn-line-label" />
      <div className="wn-noyou-card">
        <span className="wn-pax-avatar">VB</span>
        <span className="wn-line" />
      </div>
      <div className="wn-noyou-ask">✋</div>
    </div>
  )
}

/** Get in, then the places: the button is pressed, the rows come up, the second lights. */
function PickAfterDemo() {
  return (
    <div className="wn-card wn-pick">
      <div className="wn-after-btn">+</div>
      {['wn-who-start', 'wn-who-via'].map((kind, i) => (
        <div key={kind} className={i === 1 ? 'wn-pick-row wn-pick-on' : 'wn-pick-row'} style={{ ['--i' as string]: i + 1 }}>
          <span className="wn-who-dot" />
          <span className="wn-line" />
        </div>
      ))}
    </div>
  )
}

/** A ride's route: a face pops in beside each place, yours (the second) ringed. */
function WhoWhereDemo() {
  const stops: [string, string[]][] = [
    ['wn-who-start', ['AP']],
    ['wn-who-via', ['MD', 'TI']],
    ['wn-who-end', []],
  ]
  return (
    <div className="wn-card wn-who">
      {stops.map(([kind, faces], i) => (
        <div key={kind} className={`wn-who-row ${kind}`}>
          <span className="wn-who-dot" />
          <span className="wn-line" />
          {faces.map((f, j) => (
            <span key={f} className={i === 1 && j === 0 ? 'wn-pax-avatar wn-who-face wn-who-me' : 'wn-pax-avatar wn-who-face'} style={{ ['--i' as string]: i + j }}>
              {f}
            </span>
          ))}
        </div>
      ))}
    </div>
  )
}

/** A shared car's card: the out-of-service line slides in, and three days of the calendar turn red. */
function OutOfServiceDemo() {
  const taken = [2, 3, 4]
  return (
    <div className="wn-card">
      <div className="wn-busy-head">
        <span className="wn-line wn-line-label" />
        <span className="wn-busy-time">FIRM-002</span>
      </div>
      <div className="wn-block-line">
        <span className="wn-block-icon" />
        <span className="wn-line" />
      </div>
      <div className="wn-cal">
        {[9, 10, 11, 12, 13, 14, 15].map((d, i) => (
          <span key={d} className={taken.includes(i) ? 'wn-cal-day wn-cal-taken' : 'wn-cal-day'} style={{ ['--i' as string]: taken.indexOf(i) }}>
            {d}
          </span>
        ))}
      </div>
    </div>
  )
}

/** A car's upkeep: the due chips pop in, amber then red, and the official fuel price under them. */
function FleetUpkeepDemo() {
  return (
    <div className="wn-card">
      <span className="wn-line wn-line-label" />
      <div className="wn-due">
        {['7', '800 km', '!'].map((text, i) => (
          <span key={text} className={i === 2 ? 'wn-due-chip wn-due-red' : 'wn-due-chip'} style={{ ['--i' as string]: i }}>
            {text}
          </span>
        ))}
      </div>
      <div className="wn-fuel">
        <strong>236,00</strong>
        <strong>207,00</strong>
      </div>
    </div>
  )
}

/** All rides → Month: a row per person fills in, the allowance last. */
function MonthSummaryDemo() {
  const rows = [
    ['AP', '182', '10.920'],
    ['MJ', '90', '5.400'],
    ['NN', '364', '21.840'],
  ]
  return (
    <div className="wn-card wn-month">
      {rows.map(([who, km, din], i) => (
        <div key={who} className="wn-month-row" style={{ ['--i' as string]: i }}>
          <span className="wn-pax-avatar">{who}</span>
          <span className="wn-line" />
          <span className="wn-month-km">{km}</span>
          <strong className={i === 2 ? 'wn-month-din wn-month-over' : 'wn-month-din'}>{din}</strong>
        </div>
      ))}
    </div>
  )
}

/** Your rides: three green tiles come in one after another, the km, the CO₂ and the fuel. */
function ImpactDemo() {
  return (
    <div className="wn-card">
      <span className="wn-line wn-line-label" />
      <div className="wn-impact">
        {['412', '70', '29'].map((n, i) => (
          <span key={n} className="wn-impact-tile" style={{ animationDelay: `${i * 0.35}s` }}>
            <strong>{n}</strong>
            <span className="wn-line" />
          </span>
        ))}
      </div>
    </div>
  )
}

/** A driver card: the line saying which admin added the ride slides in under the driver. */
/** A few letters in the search box, the matching colleagues under it, and one picked. */
function PickColleagueDemo() {
  return (
    <div className="wn-card wn-pick">
      <div className="wn-field">
        <span className="wn-field-text">Mil</span>
      </div>
      <div className="wn-pick-row wn-pick-on" style={{ ['--i' as string]: 0 }}>
        <span className="wn-pax-avatar">MI</span>
        <span className="wn-pax-name">Mila Ilić</span>
      </div>
      <div className="wn-pick-row" style={{ ['--i' as string]: 1 }}>
        <span className="wn-pax-avatar">MM</span>
        <span className="wn-pax-name">Milan Marić</span>
      </div>
    </div>
  )
}

function AddedByDemo() {
  return (
    <div className="wn-card">
      <div className="wn-addedby-driver">
        <span className="wn-pax-avatar">M</span>
        <span className="wn-pax-name">Marko</span>
      </div>
      <span className="wn-line" />
      <div className="wn-addedby-fact">
        <svg viewBox="0 0 16 16" width="14" height="14">
          <path
            d="M8 1.75c1.6 1.2 3.3 1.8 5.25 1.85v3.9c0 3.2-2 5.5-5.25 6.75C4.75 13 2.75 10.7 2.75 7.5V3.6C4.7 3.55 6.4 2.95 8 1.75Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </svg>
        <span className="wn-line wn-line-label" />
        <span className="wn-addedby-name">Ada</span>
      </div>
    </div>
  )
}

/** A passenger row goes from the car, and the card telling them so pops up over it. */
function SeatNoticeDemo() {
  return (
    <div className="wn-card wn-notice-stage">
      <div className="wn-pax-row">
        <span className="wn-pax-avatar">M</span>
        <span className="wn-pax-name">Milan</span>
      </div>
      <div className="wn-notice">
        <svg viewBox="0 0 16 16" width="16" height="16">
          <path d="M8 2.5a3.5 3.5 0 0 0-3.5 3.5v2.4L3.3 10.6h9.4l-1.2-2.2V6A3.5 3.5 0 0 0 8 2.5Z" fill="currentColor" />
          <circle cx="8" cy="12.6" r="1.2" fill="currentColor" />
        </svg>
        <span className="wn-notice-lines">
          <span className="wn-line" />
          <span className="wn-line wn-line-label" />
        </span>
      </div>
    </div>
  )
}

/** A shared car's card: a pin drops on the place and the line under it says where the car is. */
function CarWhereDemo() {
  return (
    <div className="wn-card">
      <span className="wn-line wn-line-label" />
      <div className="wn-where">
        <svg className="wn-where-pin" viewBox="0 0 16 16" width="18" height="18">
          <path d="M8 14.5s4.5-4.2 4.5-7.8a4.5 4.5 0 0 0-9 0c0 3.6 4.5 7.8 4.5 7.8Z" fill="currentColor" />
          <circle cx="8" cy="6.6" r="1.7" fill="var(--surface)" />
        </svg>
        <span className="wn-where-text">Novi Sad</span>
      </div>
      <span className="wn-line" />
    </div>
  )
}

/** A week of the ride form's calendar for a shared car: the days it is taken in those hours turn red. */
function CarBusyDemo() {
  const taken = [2, 4]
  return (
    <div className="wn-card">
      <div className="wn-busy-head">
        <span className="wn-line wn-line-label" />
        <span className="wn-busy-time">08:00 – 12:00</span>
      </div>
      <div className="wn-cal">
        {[9, 10, 11, 12, 13, 14, 15].map((d, i) => (
          <span key={d} className={taken.includes(i) ? 'wn-cal-day wn-cal-taken' : 'wn-cal-day'} style={{ ['--i' as string]: taken.indexOf(i) }}>
            {d}
          </span>
        ))}
      </div>
    </div>
  )
}

/** A blank ride form; the switch goes on and the fields fill in one after another. */
function PrefillDemo() {
  return (
    <div className="wn-card">
      <div className="wn-switch-row">
        <span className="wn-line wn-line-label" />
        <span className="wn-switch">
          <span className="wn-knob" />
        </span>
      </div>
      {['Novi Sad → Beograd', '07:30 – 16:30', 'Mazda 6e · 3'].map((text, i) => (
        <div key={text} className="wn-field" style={{ ['--i' as string]: i }}>
          <span className="wn-field-empty" />
          <span className="wn-field-text">{text}</span>
        </div>
      ))}
    </div>
  )
}

/** The mail after taking a shared car writes itself, line by line: to the office, the admins in copy, the car and its hours. */
function CarMailDemo() {
  return (
    <div className="wn-card">
      {['✉ vesna.ardeljan', 'Cc: admins', 'Mazda 6e · 08:00 – 17:00'].map((text, i) => (
        <div key={text} className="wn-field" style={{ ['--i' as string]: i }}>
          <span className="wn-field-empty" />
          <span className="wn-field-text">{text}</span>
        </div>
      ))}
    </div>
  )
}

/** An approved car names itself, the mail to the office fills in, and a tick says it went out. */
function OfficeMailDemo() {
  return (
    <div className="wn-card">
      {['✓ Mazda 6e · 18.11. 08:00', '✉ vesna.ardeljan'].map((text, i) => (
        <div key={text} className="wn-field" style={{ ['--i' as string]: i }}>
          <span className="wn-field-empty" />
          <span className="wn-field-text">{text}</span>
        </div>
      ))}
      <div className="wn-pax">
        <span className="wn-pax-dot" style={{ ['--i' as string]: 2 }}>
          <svg viewBox="0 0 16 16" width="14" height="14">
            <path d="M4 8.5 7 11l5-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </div>
    </div>
  )
}

/** Forgot the password: the username goes in, the code comes up, an admin ticks it. */
/** The admin's door: the way in picked, the join link written out, and a tick. */
function JoinLinkDemo() {
  return (
    <div className="wn-card">
      {['Join link', 'se.karpul.dev/join/…'].map((text, i) => (
        <div key={text} className="wn-field" style={{ ['--i' as string]: i }}>
          <span className="wn-field-empty" />
          <span className="wn-field-text">{text}</span>
        </div>
      ))}
      <div className="wn-pax">
        <span className="wn-pax-dot" style={{ ['--i' as string]: 2 }}>
          <svg viewBox="0 0 16 16" width="14" height="14">
            <path d="M4 8.5 7 11l5-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </div>
    </div>
  )
}

function ForgotPasswordDemo() {
  return (
    <div className="wn-card">
      {['@ana', '5 9 3 6'].map((text, i) => (
        <div key={text} className="wn-field" style={{ ['--i' as string]: i }}>
          <span className="wn-field-empty" />
          <span className="wn-field-text">{text}</span>
        </div>
      ))}
      <div className="wn-pax">
        <span className="wn-pax-dot" style={{ ['--i' as string]: 2 }}>
          <svg viewBox="0 0 16 16" width="14" height="14">
            <path d="M4 8.5 7 11l5-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </div>
    </div>
  )
}

/** The driver moves a time: the old one is struck through, the new one asked, and the passengers tick it. */
function ConsentDemo() {
  return (
    <div className="wn-card">
      <div className="wn-times">
        <span className="wn-old">07:30</span>
        <span className="wn-arrow">→</span>
        <span className="wn-new">08:00</span>
      </div>
      <div className="wn-pax">
        {[0, 1, 2].map((i) => (
          <span key={i} className="wn-pax-dot" style={{ ['--i' as string]: i }}>
            <svg viewBox="0 0 16 16" width="14" height="14">
              <path d="M4 8.5 7 11l5-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        ))}
      </div>
    </div>
  )
}
