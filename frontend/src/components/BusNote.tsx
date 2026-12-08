import type { ReactNode } from 'react'
import { fmtShortDate, fmtTime } from '../lib/dates'
import { useT } from '../lib/i18n'
import type { BusAnnouncement, BusLine } from '../lib/types'
import { ArrowRightIcon, MegaphoneIcon } from './icons'

interface Props {
  note: BusAnnouncement
  /** The line it names; null when it is about every line of the provider. */
  line: BusLine | null
  /** Leave the day out where the screen is already about that day. */
  showDay?: boolean
  children?: ReactNode
}

/** What an announcement says in one line: the bus is off, late by so much, or the provider has news. */
function useNoteTitle(): (note: BusAnnouncement) => string {
  const t = useT()
  return (note) =>
    note.kind === 'cancelled' ? t.bus.news.cancelled : note.kind === 'delay' ? t.bus.news.delayed(note.delay_minutes ?? 0) : t.bus.news.info(note.provider)
}

/**
 * One announcement from a bus provider (lib/buses.ts): what happened, which
 * bus and day, the provider's own words, and who said it when an admin passed
 * it on. The mark's colour is the kind: red for a bus that is off, amber for
 * one running late, the tint for plain news. Buttons go in as children.
 */
export function BusNote({ note, line, showDay = true, children }: Props) {
  const t = useT()
  const title = useNoteTitle()
  return (
    <article className={`card bus-note bus-note-${note.kind}`}>
      <div className="bus-note-head">
        <span className="bus-note-icon" aria-hidden="true">
          <MegaphoneIcon size={20} />
        </span>
        <div className="bus-note-text">
          <strong>{title(note)}</strong>
          {/* Plain news about every line already names the provider in its title. */}
          {(line || note.kind !== 'info' || (showDay && note.day)) && (
            <span>
              {showDay && note.day && fmtShortDate(note.day)}
              {showDay && note.day && (line || note.kind !== 'info') && ' · '}
              {line ? (
                <>
                  {fmtTime(line.departure_time)} {line.origin} <ArrowRightIcon size={12} className="bus-note-arrow" /> {line.destination}
                </>
              ) : (
                note.kind !== 'info' && t.bus.news.allLines(note.provider)
              )}
            </span>
          )}
          {note.body && <p>{note.body}</p>}
          {!note.by_provider && <small>{t.bus.news.via(note.provider, note.author)}</small>}
        </div>
      </div>
      {children && <div className="bus-note-actions">{children}</div>}
    </article>
  )
}
