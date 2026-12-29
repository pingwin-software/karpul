# Holiday decorations

**Why:** a bit of seasonal cheer for the people who use the app, over both Christmases and both
New Years. It must never get in the way of the work.

**When:** every year from the first moment of 24 December through the end of 14 January (Serbian
New Year), by the device's clock. An app left open changes over at midnight, without a reload.

**What**
- A Santa hat on the Logo everywhere it is drawn except the bus provider's page.
- A string of twinkling bulbs along the top edge of the signed-in app.
- Light snowfall behind the sign-in card; inside the app one short flurry per page load.
- A "Holiday decorations" switch in Settings, under Appearance: only shown in season, on by default,
  remembered per device (`karpul.holiday`).
- Under reduced motion: still lights, no snow.

**Left alone:** the bus provider's page (outsiders, no switch of their own), app icons, notifications. Buttons and status colours do not change.

**Approaches**
- *Decorations only* (chosen): an overlay that is `aria-hidden` and deaf to taps.
- *Full red and green repaint*: rejected, red and green already mean something on these screens
  and every screen would need checking again in both themes.

## Build

1. `frontend/src/lib/holiday.ts` (+ test): `inSeason(date)`, `msToNextDay(date)`, `setDecorations(on)`,
   `useHoliday(): { season, on }`. The edges of the season, midnight and the switch are tested.
2. `frontend/src/components/holiday/` (+ test): `SantaHat`, `HolidayLights`, `Snowfall`, `Flurry`,
   the switch, and their CSS.
3. Wire them in, add the What's new entry (both languages, a demo), and check light, dark, phone
   and wide in a browser.
