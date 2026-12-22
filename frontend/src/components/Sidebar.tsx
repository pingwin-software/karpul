import { useId, useState, type ReactNode } from 'react'
import { useT } from '../lib/i18n'
import { usePush } from '../lib/push'
import type { View } from '../lib/selection'
import { useSecretTaps } from '../lib/secretTaps'
import { Avatar } from './Avatar'
import { NavIcon, type NavName } from './NavIcon'
import { CheckIcon, ChevronDownIcon, ChevronRightIcon, ChevronUpIcon } from './icons'
import { Logo } from './Logo'
import { LanguageSwitch, LOCALE_NAMES } from './LanguageSwitch'
import { Popover } from './Popover'
import { ThemeSwitch } from './ThemeSwitch'
import { LOCALES, setLocale, useLocale } from '../lib/locale'
import { setTheme, THEMES, useTheme } from '../lib/theme'

interface Content {
  /** The place on screen, and going to another (a wide screen's dock carries the switch). */
  view: View
  onView: (view: View) => void
  userName: string
  /** The account's username, shown under the name in the identity block. */
  handle: string
  /** An admin also sees the company-car pool and the people (backend: app/admin.py). */
  isAdmin: boolean
  onAccount: () => void
  onPeople: () => void
  /** The places Karpul knows: the offices, the cars' homes, the suggestions. */
  onPlaces: () => void
  onRideLog: () => void
  onAdminLog: () => void
  /** Five taps on the wordmark: the admins' Activity (lib/secretTaps.ts); absent for everyone else. */
  onActivity?: () => void
  onApprovals: () => void
  /** Admins: how many shared-car rides wait for approval (a count on the item). */
  approvals: number
  /** Admins: the own cars' plates the Beograd garage still needs (components/GarageList.tsx). */
  onGarage: () => void
  garage: number
  onGuide: () => void
  /** How to use the app (components/HowTo.tsx). */
  onHowTo: () => void
  onSupport: () => void
  onFeedback: () => void
  /** What changed in the app lately (components/WhatsNew.tsx). */
  onWhatsNew: () => void
  /** The first-login tour again (components/Tour.tsx). */
  onTour: () => void
  onMyRides: () => void
  /** Who gets into your private rides (components/GuestList.tsx). */
  onGuests: () => void
  /** The bus (components/BusSheet.tsx); absent while there is no line to take. */
  onBus?: () => void
  /** Admins: the providers and the timetable (components/BusAdmin.tsx). */
  onBusAdmin: () => void
  /** A donation (components/DonateSheet.tsx); absent while the server has no account for one. */
  onDonate?: () => void
  onNotifications: () => void
  /** Present while this browser can install the app (lib/install.ts). */
  onInstall?: () => void
  /** The shared cars (components/SharedCars.tsx): how they stand, for everyone; the pool and its usage for admins. */
  onSharedCars: () => void
}


interface Item {
  label: string
  /** The item's mark, in the regular (outline) style. */
  icon: NavName
  onSelect: () => void
  /** Something waiting on you there: an amber count after the label. */
  count?: number
  /** Its setting as it stands, after the label as in iOS's Settings ("Off");
   *  `warn` tints it amber, for a setting that costs you something left so. */
  value?: string
  warn?: boolean
  /** The first-login tour points here (`data-tour`, lib/tour.ts). */
  tour?: string
  /** The colour of the tile its mark sits on, on the *You* tab (`.tile-*`). */
  tile: string
  /** A setting picked on the row itself: its choices open as a menu under it. */
  choices?: { label: string; on: boolean; lang?: string; pick: () => void }[]
}

/**
 * A setting with a handful of answers (the appearance, the language), as
 * iOS's Settings has them: the row says how it stands, and a tap opens the
 * answers as a menu with a tick on the one in force.
 */
function ChoiceRow({ item }: { item: Item }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const id = useId()
  return (
    <>
      <button
        type="button"
        className="group-row drawer-item"
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        aria-controls={anchor ? id : undefined}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
      >
        <span className={`tile ${item.tile}`} aria-hidden="true">
          <NavIcon name={item.icon} variant="filled" size={18} />
        </span>
        <span className="drawer-item-label">{item.label}</span>
        <span className="drawer-value">{item.value}</span>
        <ChevronDownIcon size={14} className="group-chevron" />
      </button>
      {anchor && (
        <Popover id={id} role="menu" anchor={anchor} align="right" className="menu-pop" onClose={() => setAnchor(null)}>
          {item.choices?.map((c) => (
            <button
              key={c.label}
              type="button"
              role="menuitemradio"
              aria-checked={c.on}
              lang={c.lang}
              className="menu-item choice-item"
              onClick={() => {
                setAnchor(null)
                c.pick()
              }}
            >
              {c.label}
              {c.on && <CheckIcon size={16} className="choice-tick" />}
            </button>
          ))}
        </Popover>
      )}
    </>
  )
}

type GroupKey = 'admin' | 'help' | 'settings'

/** Which groups are folded, remembered per browser; settings start folded. */
const GROUPS_KEY = 'karpul.drawerGroups'
const DEFAULT_OPEN: Record<GroupKey, boolean> = { admin: true, help: true, settings: false }

function loadOpen(): Record<GroupKey, boolean> {
  try {
    const raw = localStorage.getItem(GROUPS_KEY)
    if (raw) return { ...DEFAULT_OPEN, ...(JSON.parse(raw) as Partial<Record<GroupKey, boolean>>) }
  } catch {
    // Private mode or a broken value: the defaults will do.
  }
  return DEFAULT_OPEN
}

/**
 * What the menu holds, on the *You* tab and in the dock alike: who you are, the
 * things opened most (your rides, the shared cars, their guide) with no heading
 * over them, then *Manage* for admins, *Help*, and *Settings*. In the dock the
 * groups fold and the settings sit in a card at the foot; `flat` (the *You*
 * tab) lays everything out as iOS's grouped lists, each row with its chevron.
 */
function SidebarBody({ userName, handle, isAdmin, onAccount, onPeople, onPlaces, onRideLog, onAdminLog, onApprovals, approvals, onGarage, garage, onGuide, onHowTo, onSupport, onFeedback, onWhatsNew, onTour, onMyRides, onGuests, onBus, onBusAdmin, onDonate, onNotifications, onInstall, onSharedCars, flat = false }: Omit<Content, 'view' | 'onView'> & { flat?: boolean }) {
  const pick = (fn: () => void) => fn
  const t = useT()
  // Whether this browser takes notifications, said on the row itself, so
  // nobody has to open the sheet to find out. Nothing while it cannot be
  // known or the server sends none.
  const { state: push } = usePush()
  const pushOff = push === 'off' || push === 'denied'
  const pushValue = push === 'on' ? t.notif.stateOn : pushOff ? t.notif.stateOff : undefined
  const theme = useTheme()
  const locale = useLocale()
  const [open, setOpen] = useState(loadOpen)
  const toggle = (key: GroupKey) =>
    setOpen((prev) => {
      const next = { ...prev, [key]: !prev[key] }
      try {
        localStorage.setItem(GROUPS_KEY, JSON.stringify(next))
      } catch {
        // Not remembered, still toggled.
      }
      return next
    })

  // Every day: what you would open most, straight under your name.
  const daily: Item[] = [
    {
      label: t.myRides.title,
      icon: 'route',
      tile: 'tile-green',
      onSelect: pick(onMyRides),
    },
    // The timetable is the *Cars* place; this row is how the cars stand
    // (kilometres, battery, anything wrong), and says so. An admin's row, the
    // pool with the same status on it, is under *Manage*.
    ...(isAdmin ? [] : [{ label: t.sidebar.carStatus, icon: 'gauge' as const, tile: 'tile-blue', onSelect: pick(onSharedCars), tour: 'sharedCars' }]),
    ...(onBus ? [{ label: t.bus.title, icon: 'bus' as const, tile: 'tile-purple', onSelect: pick(onBus) }] : []),
    {
      label: t.sidebar.guide,
      icon: 'plug',
      tile: 'tile-orange',
      onSelect: pick(onGuide),
    },
    {
      label: t.guests.title,
      icon: 'guests',
      tile: 'tile-teal',
      onSelect: pick(onGuests),
    },
  ]
  // When something goes wrong, or there is something to say.
  const help: Item[] = [
    {
      label: t.howTo.menu,
      icon: 'book',
      tile: 'tile-orange',
      onSelect: pick(onHowTo),
    },
    {
      label: t.whatsNew.menu,
      icon: 'sparkle',
      tile: 'tile-pink',
      onSelect: pick(onWhatsNew),
    },
    {
      label: t.tour.menu,
      icon: 'compass',
      tile: 'tile-blue',
      onSelect: pick(onTour),
    },
    {
      label: t.support.title,
      icon: 'lifebuoy',
      tile: 'tile-green',
      onSelect: pick(onSupport),
    },
    {
      label: t.feedback.title,
      icon: 'bug',
      tile: 'tile-red',
      onSelect: pick(onFeedback),
    },
    ...(onDonate ? [{ label: t.donate.title, icon: 'coffee' as const, tile: 'tile-brown', onSelect: pick(onDonate) }] : []),
  ]
  // How the app behaves on this device and for this account.
  const settings: Item[] = [
    {
      label: t.notif.title,
      icon: 'bell',
      tile: 'tile-red',
      onSelect: pick(onNotifications),
      value: pushValue,
      warn: pushOff,
    },
    ...(onInstall ? [{ label: t.install.menu, icon: 'install' as const, tile: 'tile-gray', onSelect: pick(onInstall) }] : []),
  ]
  // On the *You* tab the appearance and the language are rows of the same
  // list; the dock keeps them as switches in its settings card.
  const choices: Item[] = [
    {
      label: t.theme.label,
      icon: 'contrast',
      tile: 'tile-indigo',
      onSelect: () => {},
      value: t.theme[theme],
      choices: THEMES.map((th) => ({ label: t.theme[th], on: th === theme, pick: () => setTheme(th) })),
    },
    {
      label: t.common.language,
      icon: 'globe',
      tile: 'tile-blue',
      onSelect: () => {},
      value: LOCALE_NAMES[locale],
      choices: LOCALES.map((l) => ({ label: LOCALE_NAMES[l], on: l === locale, lang: l === 'sr' ? 'sr-Latn' : 'en', pick: () => setLocale(l) })),
    },
  ]
  const admin: Item[] = isAdmin
    ? [
          {
            label: t.sidebar.cars,
            icon: 'car',
            tile: 'tile-blue',
            onSelect: pick(onSharedCars),
            tour: 'sharedCars',
          },
          {
            label: t.approvals.title,
            icon: 'approvals',
      tile: 'tile-orange',
            onSelect: pick(onApprovals),
            count: approvals,
          },
          {
            label: t.garage.title,
            icon: 'garage',
      tile: 'tile-gray',
            onSelect: pick(onGarage),
            count: garage,
          },
          {
            label: t.sidebar.people,
            icon: 'people',
      tile: 'tile-indigo',
            onSelect: pick(onPeople),
          },
          {
            label: t.sidebar.places,
            icon: 'map',
      tile: 'tile-green',
            onSelect: pick(onPlaces),
          },
          {
            label: t.bus.manage,
            icon: 'bus',
      tile: 'tile-purple',
            onSelect: pick(onBusAdmin),
          },
          {
            label: t.rideLog.title,
            icon: 'table',
      tile: 'tile-teal',
            onSelect: pick(onRideLog),
          },
          {
            label: t.adminLog.title,
            icon: 'log',
      tile: 'tile-gray',
            onSelect: pick(onAdminLog),
          },
      ]
    : []

  const renderItem = (it: Item) =>
    it.choices ? (
      <ChoiceRow key={it.label} item={it} />
    ) : (
    <button key={it.label} type="button" className={flat ? 'group-row drawer-item' : 'drawer-item'} data-tour={it.tour} onClick={it.onSelect}>
      {flat ? (
        <span className={`tile ${it.tile}`} aria-hidden="true">
          <NavIcon name={it.icon} variant="filled" size={18} />
        </span>
      ) : (
        <span className="drawer-item-icon">
          <NavIcon name={it.icon} size={20} />
        </span>
      )}
      <span className="drawer-item-label">
        {it.label}
        {!!it.count && <span className="drawer-count" aria-label={t.approvals.count(it.count)}>{it.count}</span>}
      </span>
      {it.value && <span className={it.warn ? 'drawer-value drawer-value-warn' : 'drawer-value'}>{it.value}</span>}
      {flat && <ChevronRightIcon size={16} className="group-chevron" />}
    </button>
    )

  if (flat) {
    const section = (title: string | null, items: Item[]) => (
      <section className="you-section" aria-label={title ?? t.common.menu}>
        {title && <h2 className="you-title">{title}</h2>}
        <div className="group">{items.map(renderItem)}</div>
      </section>
    )
    return (
      <div className="you">
        <button type="button" className="you-me" onClick={onAccount}>
          <Avatar name={userName || '?'} size="lg" />
          <span className="you-name">{userName}</span>
          <span className="you-handle">@{handle}</span>
        </button>
        <nav className="you-nav" aria-label={t.common.menu}>
          {section(null, daily)}
          {admin.length > 0 && section(t.sidebar.admin, admin)}
          {section(t.sidebar.settings, [...settings, ...choices])}
          {section(t.sidebar.help, help)}
        </nav>
      </div>
    )
  }

  const group = (key: GroupKey, title: string, body: ReactNode, count = 0) => (
    <section className="drawer-group" aria-label={title}>
      <button
        type="button"
        className="drawer-group-head"
        aria-expanded={open[key]}
        aria-controls={`drawer-group-${key}`}
        onClick={() => toggle(key)}
      >
        <span className="drawer-group-chevron" aria-hidden="true">
          <ChevronRightIcon size={14} weight="bold" />
        </span>
        <span className="drawer-group-title">{title}</span>
        {!open[key] && count > 0 && <span className="drawer-count" aria-label={t.approvals.count(count)}>{count}</span>}
      </button>
      <div id={`drawer-group-${key}`} className={open[key] ? 'drawer-group-body' : 'drawer-group-body drawer-group-shut'} inert={!open[key]}>
        <div className="drawer-group-clip">{body}</div>
      </div>
    </section>
  )

  // Settings are their own card pinned to the foot, folding *upwards* out of
  // its head: the menu above gives up the room (it scrolls), so nothing ever
  // opens past the bottom edge.
  const settingsOpen = open.settings
  const settingsCard = (
    <section className={settingsOpen ? 'settings-card settings-card-open' : 'settings-card'} aria-label={t.sidebar.settings}>
      <div id="drawer-group-settings" className="settings-card-body" inert={!settingsOpen}>
        <div className="settings-card-clip">
          <div className="settings-card-items">{settings.map(renderItem)}</div>
          <div className="drawer-settings">
            <ThemeSwitch />
            <LanguageSwitch />
          </div>
        </div>
      </div>
      <button
        type="button"
        className="settings-card-head"
        aria-expanded={settingsOpen}
        aria-controls="drawer-group-settings"
        onClick={() => toggle('settings')}
      >
        <span className="drawer-item-icon">
          <NavIcon name="settings" size={20} />
        </span>
        <span className="drawer-group-title">{t.sidebar.settings}</span>
        {pushOff && !settingsOpen && <span className="drawer-dot" role="img" aria-label={t.notif.offHere} title={t.notif.offHere} />}
        <span className="settings-card-chevron" aria-hidden="true">
          <ChevronUpIcon size={16} weight="bold" />
        </span>
      </button>
    </section>
  )

  return (
    <>
        <div className="drawer-scroll">
          <button type="button" className="drawer-me" onClick={pick(onAccount)}>
            <Avatar name={userName || '?'} size="lg" />
            <span className="drawer-me-text">
              <span className="drawer-me-name">{userName}</span>
              <span className="drawer-me-hint">@{handle}</span>
            </span>
            <ChevronRightIcon size={18} className="drawer-me-chevron" />
          </button>

          <nav className="drawer-nav" aria-label={t.common.menu}>
            <div className="drawer-daily">{daily.map(renderItem)}</div>
            {admin.length > 0 && group('admin', t.sidebar.admin, admin.map(renderItem), approvals + garage)}
            {group('help', t.sidebar.help, help.map(renderItem))}
          </nav>
        </div>

        <div className="drawer-foot">{settingsCard}</div>
    </>
  )
}

/**
 * The menu on a wide screen: always there down the left edge, the way a desktop
 * app keeps its sidebar. The two places (*Rides*, *Cars*) are on top as the
 * view switch; under them, everything a phone keeps on its *You* tab. Nothing
 * to close, no backdrop, no history entry; an item opens its sheet directly.
 */
const DOCK_VIEWS: [View, NavName][] = [
  ['upcoming', 'calendar'],
  ['day', 'car'],
]

export function Dock({ view, onView, onActivity, ...props }: Content) {
  const t = useT()
  const tap = useSecretTaps(onActivity)
  return (
    <aside id="app-sidebar" className="drawer dock" aria-label="Karpul">
      <header className="drawer-head dock-head">
        <span className="topbar-title" onClick={tap}>
          <Logo /> Karpul
        </span>
      </header>
      <div className="dock-views" role="radiogroup" aria-label={t.view.label}>
        {DOCK_VIEWS.map(([v, mark]) => (
          <button key={v} type="button" role="radio" aria-checked={view === v} className={view === v ? 'drawer-item dock-view dock-view-on' : 'drawer-item dock-view'} data-tour={`tab-${v}`} onClick={() => onView(v)}>
            <span className="drawer-item-icon">
              <NavIcon name={mark} variant={view === v ? 'filled' : 'regular'} size={20} />
            </span>
            <span className="drawer-item-label">{t.view[v]}</span>
          </button>
        ))}
      </div>
      <SidebarBody {...props} />
    </aside>
  )
}

/**
 * A phone's third tab: you, and everything that is not about one ride. The
 * same menu as the dock, laid out as grouped lists on a page of its own (it
 * used to be a drawer behind a ☰, where half of it went unfound). Your account
 * is the block on top.
 */
export function YouPage({ view: _view, onView: _onView, ...props }: Content) {
  return <SidebarBody {...props} flat />
}
