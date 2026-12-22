import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { User } from 'firebase/auth'
import { useSearchParams } from 'react-router-dom'
import { animate, AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { FiSearch, FiX } from 'react-icons/fi'

import AdminShell from './AdminShell'
import DateRange from '../components/DateRange'
import { banner } from '../lib/ui'
import Facet from '../components/Facet'
import LinkRow from '../components/LinkRow'
import SessionDetail from '../components/SessionDetail'
import SessionTable, { toRows } from '../components/SessionTable'
import Title from '../components/Title'
import { FIRESTORE_HINT, Failure, Loading, Nothing } from '../components/State'
import type { DayBar } from '../components/CatchupScene'
import { FirestoreSource } from '../lib/firestore'
import { formatDate } from '../lib/format'
import { useArchive } from '../lib/queries'
import { countBy, failedCount, mergeContext, subagentCounts } from '../lib/sessions'
import { applyFilters, facets, getSource, groupByDay } from '../lib/source'
import { useAppDispatch, useAppSelector } from '../store'
import {
  clearArchiveFilters,
  removeFacetValue,
  setArchiveQuery,
  setChart,
  setFacet,
  setRange,
  type Facet as FacetKey,
} from '../store/archiveSlice'
import type { Session } from '../types'

/** three.js is the heaviest thing in the app; only a reader who asks for the
 *  3D view pays for it. The same scene Catchup uses, fed the archive in view. */
const CatchupScene = lazy(() => import('../components/CatchupScene'))

const source = getSource()

/** How many days the 2D chart draws. More than this and a bar is under two
 *  pixels wide on a laptop; the 3D field is there for the whole history. */
const CHART_DAYS = 60

export default function Admin({ user }: { user: User | null }) {
  // One shared read: Catchup asks for the same archive and gets this cache.
  const { data, isPending } = useArchive()
  const sessions = data?.sessions ?? []
  const context = data?.context ?? []
  const problems = data?.problems ?? []

  const dispatch = useAppDispatch()
  const filters = useAppSelector((s) => s.archive)
  const { query, from, to, projects, providers, users, chart } = filters
  const [selected, setSelected] = useState<Session | null>(null)

  const searchRef = useRef<HTMLInputElement>(null)

  // /admin?session=<id> opens that session - the link a document page's
  // trail of sessions points at. Once, when the archive arrives.
  const [params] = useSearchParams()
  const wanted = params.get('session')
  const opened = useRef<string | null>(null)

  /** Open a session, fetching its commands if the source keeps them in a
   *  subcollection. The list query deliberately does not carry them - one real
   *  session has 141 commands and a 2.2 MB transcript. */
  const openSession = async (s: Session) => {
    setSelected(s)
    if (s.commands?.length || !(source instanceof FirestoreSource)) return
    try {
      const commands = await source.commands(s)
      setSelected((cur) => (cur?.session_id === s.session_id ? { ...cur, commands } : cur))
    } catch {
      /* detail panel still shows files and metadata */
    }
  }

  useEffect(() => {
    // Keyed by id, not a flag: search can send a reader already on /admin to
    // a different ?session=, and that one must open too.
    if (!wanted || opened.current === wanted || !sessions.length) return
    const s = sessions.find((x) => x.session_id === wanted)
    if (s) {
      opened.current = wanted
      openSession(s)
    }
  }, [wanted, sessions])

  // "/" focuses search - this is a keyboard-first tool, not a form
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement !== searchRef.current) {
        e.preventDefault()
        searchRef.current?.focus()
      } else if (e.key === 'Escape') {
        setSelected(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const f = useMemo(() => facets(sessions.filter((s) => !s.is_sidechain)), [sessions])
  const agentCounts = useMemo(() => subagentCounts(sessions), [sessions])
  const allDays = useMemo(() => groupByDay(sessions, context), [sessions, context])

  const days = useMemo(
    () => applyFilters(allDays, { projects, users, providers, query, from, to }),
    [allDays, projects, users, providers, query, from, to],
  )

  /** The chart ignores the date range on purpose: it is how you pick one, so
   *  it has to keep showing the days around your choice. Every other filter
   *  applies, so the bars describe the same sessions as the table. */
  const series = useMemo<DayBar[]>(
    () =>
      applyFilters(allDays, { projects, users, providers, query })
        .map((d) => ({
          date: d.date,
          sessions: d.sessions.length,
          commands: d.sessions.reduce((n, s) => n + (s.command_count ?? 0), 0),
        }))
        .sort((a, b) => a.date.localeCompare(b.date)),
    [allDays, projects, users, providers, query],
  )

  const inView = useMemo(() => days.flatMap((d) => d.sessions), [days])
  const stats = useMemo(
    () => ({
      sessions: inView.length,
      days: days.length,
      commands: inView.reduce((n, s) => n + (s.command_count ?? 0), 0),
      failed: inView.reduce((n, s) => n + failedCount(s), 0),
    }),
    [inView, days],
  )

  /** The table is flat, so the per-day link rows have nowhere to hang. Rather
   *  than drop them, the links for every day still in the filter are merged and
   *  shown once. */
  const links = useMemo(() => mergeContext(days), [days])
  const rows = useMemo(() => toRows(inView, agentCounts), [inView, agentCounts])

  const chips: Array<{ key: string; label: string; clear: () => void }> = [
    ...(query
      ? [{ key: 'q', label: `“${query}”`, clear: () => dispatch(setArchiveQuery('')) }]
      : []),
    ...(from || to
      ? [
          {
            key: 'range',
            label: from === to ? formatDate(from!) : `${from ?? '…'} → ${to ?? '…'}`,
            clear: () => dispatch(setRange({})),
          },
        ]
      : []),
    ...(['projects', 'providers', 'users'] as FacetKey[]).flatMap((facet) =>
      filters[facet].map((value) => ({
        key: `${facet}:${value}`,
        label: `${FACET_LABEL[facet]}: ${value}`,
        clear: () => dispatch(removeFacetValue({ facet, value })),
      })),
    ),
  ]

  const pickDay = (date: string) =>
    dispatch(from === date && to === date ? setRange({}) : setRange({ from: date, to: date }))

  return (
    <AdminShell
      user={user}
      panel={
        <AnimatePresence>
          {selected && (
            <SessionDetail
              key={selected.session_id}
              session={selected}
              onClose={() => setSelected(null)}
            />
          )}
        </AnimatePresence>
      }
    >
      <Title>Session archive</Title>

      <header className="archivehead">
        <div>
          <h1>Session archive</h1>
          <p>Every captured agent session. Click a day to narrow to it, a row to open it.</p>
        </div>
      </header>

      {source.name === 'not-connected' && (
        <div className={banner}>
          No data source configured. Firestore is not wired up yet, so this dashboard is empty.
        </div>
      )}

      {isPending ? (
        <Loading />
      ) : problems.length ? (
        <Failure detail={problems.join(' · ')} hint={FIRESTORE_HINT} />
      ) : (
        <>
          <dl className="stattiles">
            <Tile label="Sessions" value={stats.sessions} />
            <Tile label="Days" value={stats.days} />
            <Tile label="Commands" value={stats.commands} />
            <Tile label="Failed commands" value={stats.failed} tone={stats.failed ? 'err' : ''} />
          </dl>

          <section className="activity" aria-label="Activity">
            <div className="activityhead">
              <h2>Activity</h2>
              <div className="segmented" role="group" aria-label="Chart view">
                {(['2d', '3d'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={chart === v}
                    onClick={() => dispatch(setChart(v))}
                  >
                    {chart === v && <motion.span layoutId="chartmark" className="segmark" />}
                    <span>{v === '2d' ? 'Bars' : '3D field'}</span>
                  </button>
                ))}
              </div>
            </div>
            {series.length === 0 ? (
              <p className="activityempty">No activity matches these filters.</p>
            ) : chart === '2d' ? (
              <Bars data={series.slice(-CHART_DAYS)} from={from} to={to} onPick={pickDay} />
            ) : (
              <Suspense fallback={<Loading>Loading the 3D view…</Loading>}>
                <CatchupScene
                  data={series}
                  selected={from && from === to ? from : undefined}
                  onPick={pickDay}
                />
              </Suspense>
            )}
          </section>

          <div className="toolbar">
            <label className="search">
              <FiSearch aria-hidden />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => dispatch(setArchiveQuery(e.target.value))}
                placeholder="Search commands, files…  ( / )"
                aria-label="Search sessions"
              />
            </label>
            <DateRange from={from} to={to} onChange={(r) => dispatch(setRange(r))} />
            <div className="facets">
              {(['projects', 'providers', 'users'] as FacetKey[]).map((facet) => (
                <Facet
                  key={facet}
                  title={FACET_LABEL[facet]}
                  options={f[facet]}
                  selected={filters[facet]}
                  onChange={(values) => dispatch(setFacet({ facet, values }))}
                  counts={countBy(sessions, FACET_FIELD[facet])}
                />
              ))}
            </div>
          </div>

          <AnimatePresence initial={false}>
            {chips.length > 0 && (
              <motion.div
                className="chips"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
              >
                <AnimatePresence initial={false}>
                  {chips.map((c) => (
                    <motion.button
                      key={c.key}
                      layout
                      type="button"
                      className="filterchip"
                      onClick={c.clear}
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      aria-label={`Remove filter ${c.label}`}
                    >
                      {c.label}
                      <FiX aria-hidden />
                    </motion.button>
                  ))}
                </AnimatePresence>
                <button
                  type="button"
                  className="clearall"
                  onClick={() => dispatch(clearArchiveFilters())}
                >
                  Clear all
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {days.length === 0 ? (
            <Nothing>{query ? `Nothing matches “${query}”.` : 'No sessions match.'}</Nothing>
          ) : (
            <>
              <SessionTable rows={rows} selectedId={selected?.session_id} onOpen={openSession} />

              {links.length > 0 && (
                <section className="inview">
                  <h2>Links in view</h2>
                  <LinkRow items={links} />
                </section>
              )}
            </>
          )}
        </>
      )}
    </AdminShell>
  )
}

const FACET_LABEL: Record<FacetKey, string> = {
  projects: 'Project',
  providers: 'Provider',
  users: 'User',
}

const FACET_FIELD: Record<FacetKey, (s: Session) => string> = {
  projects: (s) => s.project,
  providers: (s) => s.provider,
  users: (s) => s.os_user,
}

/** A figure that counts to its new value instead of jumping, so a change of
 *  filter reads as "this went down" rather than as a different page. */
function Tile({ label, value, tone = '' }: { label: string; value: number; tone?: string }) {
  const ref = useRef<HTMLElement>(null)
  const prev = useRef(value)
  const still = useReducedMotion()

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const controls = animate(prev.current, value, {
      duration: still ? 0 : 0.6,
      ease: [0.2, 0.7, 0.3, 1],
      onUpdate: (v) => {
        el.textContent = Math.round(v).toLocaleString()
      },
    })
    prev.current = value
    return () => controls.stop()
  }, [value, still])

  return (
    <div className="tile" data-tone={tone || undefined}>
      <dt>{label}</dt>
      <dd ref={ref}>{value.toLocaleString()}</dd>
    </div>
  )
}

/** Sessions per day as bars that grow in. A bar is a button: picking a day is
 *  the quickest way to narrow the table, and the date range already shown in
 *  the toolbar is what it sets. */
function Bars({
  data,
  from,
  to,
  onPick,
}: {
  data: DayBar[]
  from?: string
  to?: string
  onPick: (date: string) => void
}) {
  const still = useReducedMotion()
  const max = Math.max(1, ...data.map((d) => d.sessions))
  const inRange = (d: string) => (!from || d >= from) && (!to || d <= to)
  const ranged = Boolean(from || to)

  return (
    <div className="bars2d" role="group" aria-label="Sessions per day">
      {data.map((d, n) => (
        <button
          key={d.date}
          type="button"
          className="bar"
          data-on={ranged && inRange(d.date) ? '' : undefined}
          data-dim={ranged && !inRange(d.date) ? '' : undefined}
          onClick={() => onPick(d.date)}
          title={`${formatDate(d.date)} · ${d.sessions} session${d.sessions === 1 ? '' : 's'} · ${d.commands} commands`}
          aria-label={`${formatDate(d.date)}: ${d.sessions} sessions`}
        >
          <motion.span
            className="fill"
            initial={still ? false : { scaleY: 0 }}
            animate={{ scaleY: d.sessions / max }}
            transition={{
              duration: still ? 0 : 0.45,
              delay: still ? 0 : n * 0.008,
              ease: [0.2, 0.7, 0.3, 1],
            }}
          />
        </button>
      ))}
    </div>
  )
}
