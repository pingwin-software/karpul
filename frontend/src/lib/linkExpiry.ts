import { CLOCK } from './dates'
import { intlTag } from './locale'

/** "Sat 26 Oct, 14:05": when a reset link stops working. */
export function until(iso: string): string {
  const d = new Date(iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}Z`)
  return d.toLocaleString(intlTag(), { weekday: 'short', day: 'numeric', month: 'short', ...CLOCK })
}
