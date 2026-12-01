import { createContext } from 'react'

/**
 * Where a ride's own tools go when it has a screen to itself: the end of that
 * screen's bar (`RidePage`), the way a phone's navigation bar carries a
 * screen's actions. `undefined` is a ride with no bar of its own (the pane on
 * a wide screen), where the tools stay in the ride's head; `null` is a bar
 * that has not been mounted yet.
 */
export const RideBarSlot = createContext<HTMLElement | null | undefined>(undefined)
