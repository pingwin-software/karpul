import type { Ride } from './types'

/**
 * A ride's link, `/ride/{id}?k={share_key}` (backend: services.share_key).
 * The id alone is not enough: the database hands a removed ride's id to the
 * next ride added, and a chat app keeps the preview it once fetched for an
 * address. The key's head says which ride it is, so a link to a ride that
 * had the id before opens nothing (`sameRide`); its tail follows what the
 * preview says, so a link copied after the ride changed gets a fresh preview.
 */
const RIDE_PART = 6

export function rideLink(ride: Ride, origin: string = window.location.origin): string {
  return `${origin}/ride/${ride.id}${ride.share_key ? `?k=${ride.share_key}` : ''}`
}

/** Whether a link's key (null: a notification's bare address) still means `ride`. */
export function sameRide(ride: Ride, key: string | null): boolean {
  return key === null || !ride.share_key || key.slice(0, RIDE_PART) === ride.share_key.slice(0, RIDE_PART)
}
