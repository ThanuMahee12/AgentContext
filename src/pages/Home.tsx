import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { FiLock } from 'react-icons/fi'

import { Skeleton } from '../components/State'
import Title from '../components/Title'
import { useAuth } from '../lib/auth'
import { formatDate, parseDayKey, toDayKey } from '../lib/format'
import { kinds, type Doc, type Kind, type KindId } from '../lib/sections'
import { useContent } from '../lib/useContent'

/** How far back "recent" reaches. Older documents are a section away; the
 *  home page answers "what changed lately", not "what exists". */
const WINDOW_DAYS = 30
/** If nothing at all is that recent, still show something rather than an
 *  empty page that reads as broken. */
const FALLBACK = 8

type Item = Doc & { kindMeta: Kind }

/**
 * What changed lately, and nothing else.
 *
 * It used to end with an index of every section and its blurb, which repeated
 * the sidebar one line lower. The question a returning reader arrives with is
 * "what is new since I last looked", so the page is that question answered:
 * recent documents grouped by when, narrowable by kind.
 *
 * Every page here is behind sign-in, so it greets the member by name.
 */
export default function Home() {
  const { content, ready } = useContent()
  const { user } = useAuth()
  const still = useReducedMotion()
  const [kind, setKind] = useState<KindId | 'all'>('all')

  const today = useMemo(() => new Date(), [])
  const cutoff = useMemo(() => {
    const d = new Date(today)
    d.setDate(d.getDate() - WINDOW_DAYS)
    return toDayKey(d)
  }, [today])

  const dated: Item[] = useMemo(
    () =>
      kinds
        .flatMap((k) => content[k.id].map((d) => ({ ...d, kindMeta: k })))
        .filter((d) => /^\d{4}-\d{2}-\d{2}/.test(d.date))
        .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title)),
    [content],
  )

  const recent = useMemo(() => {
    const inWindow = dated.filter((d) => d.date.slice(0, 10) >= cutoff)
    return inWindow.length ? inWindow : dated.slice(0, FALLBACK)
  }, [dated, cutoff])
  const stale = recent.length > 0 && recent[0].date.slice(0, 10) < cutoff

  const perKind = useMemo(() => {
    const n = new Map<KindId, number>()
    for (const d of recent) n.set(d.kind, (n.get(d.kind) ?? 0) + 1)
    return n
  }, [recent])

  const shown = kind === 'all' ? recent : recent.filter((d) => d.kind === kind)
  const groups = useMemo(() => bucket(shown, today), [shown, today])
  const thisWeek = recent.filter((d) => daysAgo(d.date, today) < 7).length

  const name = (user?.displayName || user?.email?.split('@')[0] || '').split(/[._\s]/)[0]

  return (
    <div className="page home">
      {/* Home is the brand alone - "Agentix · Agentix" helps nobody. */}
      <Title />

      <header className="homehead">
        <p className="hello">
          {greeting(today)}
          {name && `, ${capitalise(name)}`}
        </p>
        <h1 className="pagetitle">Recent</h1>
        <p className="standfirst">
          {!ready
            ? 'Loading…'
            : stale
              ? `Nothing in the last ${WINDOW_DAYS} days — the latest ${recent.length} are below.`
              : `${thisWeek} change${thisWeek === 1 ? '' : 's'} this week · ${recent.length} in the last ${WINDOW_DAYS} days.`}
        </p>
      </header>

      {!ready ? (
        <Skeleton rows={5} title={false} />
      ) : recent.length === 0 ? (
        <p className="standfirst">Nothing published yet.</p>
      ) : (
        <>
          <div className="kindpills" role="group" aria-label="Kind">
            <button type="button" aria-pressed={kind === 'all'} onClick={() => setKind('all')}>
              All <span>{recent.length}</span>
            </button>
            {kinds
              .filter((k) => perKind.get(k.id))
              .map((k) => (
                <button
                  key={k.id}
                  type="button"
                  aria-pressed={kind === k.id}
                  onClick={() => setKind(kind === k.id ? 'all' : k.id)}
                >
                  {k.label} <span>{perKind.get(k.id)}</span>
                </button>
              ))}
          </div>

          <AnimatePresence mode="popLayout" initial={false}>
            {groups.map((g) => (
              <motion.section
                key={g.label}
                className="timegroup"
                layout={!still}
                initial={still ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={still ? undefined : { opacity: 0 }}
                aria-labelledby={`when-${g.key}`}
              >
                <h2 id={`when-${g.key}`}>
                  {g.label} <span>{g.items.length}</span>
                </h2>
                <ul className="feed">
                  {g.items.map((d) => (
                    <li key={`${d.kind}/${d.id}`}>
                      <Link to={`${d.kindMeta.path}/${d.path}`}>
                        <span className="kind" data-kind={d.kind}>
                          {d.kindMeta.label.replace(/s$/, '')}
                        </span>
                        <span className="body">
                          <span className="t">
                            {d.title}
                            {d.visibility !== 'published' && (
                              <FiLock className="lock" aria-label="Members only" />
                            )}
                          </span>
                          {d.description && <span className="d">{d.description}</span>}
                        </span>
                        <span className="side">
                          {(d.severity || d.status) && (
                            <span className="st" data-sev={d.severity || undefined}>
                              {d.severity || d.status}
                            </span>
                          )}
                          <time dateTime={d.date}>{formatDate(d.date)}</time>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </motion.section>
            ))}
          </AnimatePresence>
        </>
      )}
    </div>
  )
}

function daysAgo(date: string, today: Date): number {
  const d = parseDayKey(date.slice(0, 10))
  if (!d) return Infinity
  const t = parseDayKey(toDayKey(today))!
  return Math.round((t.getTime() - d.getTime()) / 86_400_000)
}

/** Today / Yesterday / This week / Earlier this month / Older - the buckets a
 *  person thinks in, rather than a column of dates to subtract in your head. */
function bucket(items: Item[], today: Date) {
  const order = [
    { key: 'today', label: 'Today', test: (n: number) => n <= 0 },
    { key: 'yesterday', label: 'Yesterday', test: (n: number) => n === 1 },
    { key: 'week', label: 'This week', test: (n: number) => n < 7 },
    { key: 'month', label: 'Earlier this month', test: (n: number) => n <= WINDOW_DAYS },
    { key: 'older', label: 'Older', test: () => true },
  ]
  const out = order.map((o) => ({ ...o, items: [] as Item[] }))
  for (const d of items) {
    const n = daysAgo(d.date, today)
    out.find((o) => o.test(n))!.items.push(d)
  }
  return out.filter((o) => o.items.length)
}

function greeting(d: Date): string {
  const h = d.getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}
