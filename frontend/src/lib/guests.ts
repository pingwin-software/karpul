import { useSyncExternalStore } from 'react'
import { api } from './api'
import type { GuestList } from './types'

/**
 * Your guest list (backend: routers/guests.py): the people who see and get
 * into your private rides. An external store like the notices: `useBoard`
 * loads it on every (re)connect, when the app comes back to the foreground
 * and on `guests.changed`, which only the list's owner and the guest it is
 * about hear (the guest's board is fetched again then: a private ride turned
 * up on it, or went). A change made here comes back as the new list. Beside
 * the list are the owner's named groups, which a private ride can be for.
 */
const NONE: GuestList = { guests: [], groups: [] }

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

/** One change to the list or a group: the server answers with all of it. */
async function change(call: () => Promise<GuestList>): Promise<GuestList> {
  const mine = ++seq
  const list = await call()
  if (mine === seq) set(list)
  return list
}

export const addGuest = (id: number) => change(() => api.addGuest(id))
export const removeGuest = (id: number) => change(() => api.removeGuest(id))
export const addGroup = (name: string) => change(() => api.addGroup(name))
export const renameGroup = (id: number, name: string) => change(() => api.renameGroup(id, name))
export const removeGroup = (id: number) => change(() => api.removeGroup(id))
export const addGroupMember = (group: number, id: number) => change(() => api.addGroupMember(group, id))
export const removeGroupMember = (group: number, id: number) => change(() => api.removeGroupMember(group, id))

/** How many people a private ride for these lists (0 is the guest list) is for: someone in two of them counts once. */
export function audienceSize(list: GuestList, chosen: number[]): number {
  const ids = new Set<number>()
  if (chosen.includes(0)) list.guests.forEach((g) => ids.add(g.id))
  for (const group of list.groups) if (chosen.includes(group.id)) group.members.forEach((m) => ids.add(m.id))
  return ids.size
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
