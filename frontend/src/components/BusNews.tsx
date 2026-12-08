import { useState } from 'react'
import { lineOf, loadSeenNews, markNewsSeen, newsForMe, useBuses } from '../lib/buses'
import { todayISO } from '../lib/dates'
import { useT } from '../lib/i18n'
import { useMe } from '../lib/me'
import { BusNote } from './BusNote'

interface Props {
  /** *See the bus*: the bus's screen on the day the news is about. */
  onSee: (isoDate: string | null) => void
}

/**
 * Word from the bus provider about a bus you have a seat on, as a card above
 * the board (the push may have been missed, or switched off): one at a time,
 * so the rides stay on screen. A card stays until *Got it*, per browser
 * (`karpul.busNewsSeen.<id>`); the news itself stays on the bus's screen for
 * as long as it holds.
 */
export function BusNews({ onSee }: Props) {
  const t = useT()
  const me = useMe()
  const board = useBuses()
  const [seen, setSeen] = useState(() => loadSeenNews(me.id))
  const news = newsForMe(board, me.id, todayISO()).filter((a) => !seen.includes(a.id))
  if (news.length === 0) return null
  // One card at a time, the most pressing first: a bus that is off, then one
  // running late, then plain news. *Got it* brings the next.
  const rank = { cancelled: 0, delay: 1, info: 2 }
  const a = [...news].sort((x, y) => rank[x.kind] - rank[y.kind])[0]
  const put = () => setSeen(markNewsSeen(me.id, [a.id]))
  return (
    <section className="bus-notes bus-news" aria-label={t.bus.news.label}>
      <BusNote key={a.id} note={a} line={lineOf(board, a)}>
        {news.length > 1 && <span className="bus-news-more">{t.bus.news.more(news.length - 1)}</span>}
        <button type="button" className="btn" onClick={put}>
          {t.notices.gotIt}
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            onSee(a.day)
            put()
          }}
        >
          {t.bus.news.see}
        </button>
      </BusNote>
    </section>
  )
}
