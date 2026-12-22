import { useEffect, useState } from 'react'
import { api } from './api'
import { searchable, type Person } from './people'

/** How long the typing has to rest before the server is asked. */
const WAIT_MS = 200

/**
 * The people a typed query finds (`GET /api/people?q=`), for a picker. Nobody
 * is loaded until `MIN_SEARCH` letters are typed; then the server is asked
 * once the typing rests, an answer to an older query is dropped, and one
 * already had is not asked for again. While the next answer is on its way the
 * last one's people stay (`stale`), so a list never blinks empty; an emptied
 * box starts over.
 */
export function usePeopleSearch(query: string) {
  /** The answers so far, by what was asked. */
  const [answers, setAnswers] = useState<Record<string, Person[]>>({})
  /** The newest query that has its answer. */
  const [answered, setAnswered] = useState('')
  const [failedFor, setFailedFor] = useState<string | null>(null)
  const [again, setAgain] = useState(0)

  const q = searchable(query)
  if (!q && answered) setAnswered('')
  const fresh = q ? answers[q] : undefined
  const failed = q !== '' && failedFor === q && !fresh
  const loading = q !== '' && !fresh && !failed

  useEffect(() => {
    if (!q || answers[q]) return
    const asked = new AbortController()
    const timer = setTimeout(() => {
      api
        .people(q, asked.signal)
        .then((people) => {
          setAnswers((a) => ({ ...a, [q]: people }))
          setAnswered(q)
          setFailedFor(null)
        })
        .catch(() => {
          if (!asked.signal.aborted) setFailedFor(q)
        })
    }, WAIT_MS)
    return () => {
      clearTimeout(timer)
      asked.abort()
    }
    // `answers` is read only to skip a query already answered; an answer landing must not ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, again])

  const stale = loading && answered !== '' && answers[answered] !== undefined
  return {
    /** What the server is asked: '' while too little is typed. */
    q,
    /** This query's people, else the last answer's while this one loads, else none yet. */
    people: fresh ?? (stale ? answers[answered] : undefined),
    /** A key that changes with each answer shown, for bringing a list in. */
    shownFor: stale ? answered : q,
    stale,
    loading,
    failed,
    retry: () => {
      setFailedFor(null)
      setAgain((n) => n + 1)
    },
  }
}
