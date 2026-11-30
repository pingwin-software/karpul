import { useSyncExternalStore } from 'react'
import { api } from './api'
import type { GuestList } from './types'

/**
 * Your guest list (backend: routers/guests.py): the people who get into your
 * private rides, and `hosts`, the accounts whose private rides you get into
 * (what `Me.hosts` is made of, lib/me.ts `locked`). An external store like the
 * notices: `useBoard` loads it on every (re)connect, when the app comes back
 * to the foreground and on `guests.changed`, which only the list's owner and
 * the guest it is about hear. A change made here comes back as the new list.
 */
const NONE: GuestList = { guests: [], hosts: [] }

let current: GuestList = NONE
let seq = 0
const listeners = new Set<() => void>()

function set(next: GuestList): void {
  current = next
  listeners.forEach((fn) => fn())
}

export async function loadGuests(): Promise<void> {
  const mine = ++seq
  const list = await api.guests()
  if (mine === seq) set(list)
}

export async function addGuest(id: number): Promise<void> {
  const mine = ++seq
  const list = await api.addGuest(id)
  if (mine === seq) set(list)
}

export async function removeGuest(id: number): Promise<void> {
  const mine = ++seq
  const list = await api.removeGuest(id)
  if (mine === seq) set(list)
}

/** Signing out: the next account starts with none. */
export function clearGuests(): void {
  seq++
  set(NONE)
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

const snapshot = () => current

export function useGuestList(): GuestList {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}
