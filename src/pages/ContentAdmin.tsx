import { useMemo, useState } from 'react'
import type { User } from 'firebase/auth'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { FiCheck, FiExternalLink, FiGlobe, FiLink, FiLock, FiSearch } from 'react-icons/fi'

import AdminShell from './AdminShell'
import Title from '../components/Title'
import { Failure, Loading, Nothing } from '../components/State'
import { formatDate } from '../lib/format'
import {
  DRAFT,
  PUBLISHED,
  describeError,
  useDocs,
  useSetVisibility,
  type DocRow,
} from '../lib/queries'
import { kinds, type KindId } from '../lib/sections'

type Show = 'all' | 'public' | 'members'

/**
 * Decide what anyone with a link may read.
 *
 * Visibility is the only thing this page writes. It is deliberately not the
 * same field as `status` - authors use that for workflow (open, implementing,
 * done), and a page that published whatever the author last typed there would
 * turn a rename into a disclosure.
 *
 * Public means "anyone with the link", never "listed": a signed-out visitor
 * cannot browse, so making a page public is the act of handing out its URL.
 * That is why the copy button appears the moment a row goes public.
 *
 * Grouped by kind with counts, because the question this page answers is
 * usually "what is public in Reviews" rather than "what is the 40th newest
 * document". Admins only - the route and the rules both say so.
 */
export default function ContentAdmin({ user }: { user: User | null }) {
  const { data: docs = [], isPending, error } = useDocs()
  const setVisibility = useSetVisibility()

  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<KindId | 'all'>('all')
  const [show, setShow] = useState<Show>('all')

  const live = docs.filter((d) => d.visibility === PUBLISHED).length

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return docs.filter(
      (d) =>
        (kind === 'all' || d.kind === kind) &&
        (show === 'all' || (show === 'public') === (d.visibility === PUBLISHED)) &&
        (!q || `${d.title} ${d.description} ${d.agent} ${d.status}`.toLowerCase().includes(q)),
    )
  }, [docs, query, kind, show])

  /** Section order, so the groups read the same way as the nav. */
  const groups = useMemo(
    () =>
      kinds
        .map((k) => ({ kind: k, rows: shown.filter((d) => d.kind === k.id) }))
        .filter((g) => g.rows.length),
    [shown],
  )
  const perKind = useMemo(() => {
    const n = new Map<KindId, number>()
    for (const d of docs) n.set(d.kind, (n.get(d.kind) ?? 0) + 1)
    return n
  }, [docs])

  const change = (row: DocRow, next: string) => {
    if (
      next === PUBLISHED &&
      !confirm(`Make "${row.title}" public?\n\nAnyone with the link will be able to read it.`)
    )
      return
    setVisibility.mutate({ id: row.id, visibility: next })
  }
  /** The row being written, read off the mutation rather than tracked twice. */
  const saving = setVisibility.isPending ? setVisibility.variables?.id : undefined

  if (isPending) {
    return (
      <AdminShell user={user}>
        <Loading page>Loading documents…</Loading>
      </AdminShell>
    )
  }

  return (
    <AdminShell user={user}>
      <Title>Content</Title>

      <header className="archivehead">
        <h1>Content</h1>
        <p>What anyone with a link can read. Everything else stays with signed-in members.</p>
      </header>

      <dl className="stattiles three">
        <div className="tile">
          <dt>Documents</dt>
          <dd>{docs.length}</dd>
        </div>
        <div className="tile" data-tone="ok">
          <dt>Public</dt>
          <dd>{live}</dd>
        </div>
        <div className="tile">
          <dt>Members only</dt>
          <dd>{docs.length - live}</dd>
        </div>
      </dl>

      {error && <Failure title="Could not load documents." detail={describeError(error)} />}
      {setVisibility.error && (
        <Failure title="Could not change visibility." detail={describeError(setVisibility.error)} />
      )}

      <div className="toolbar">
        <label className="search">
          <FiSearch aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search titles, agents, status…"
            aria-label="Search documents"
          />
        </label>
        <Segmented
          id="vis"
          label="Visibility"
          value={show}
          options={[
            ['all', 'All'],
            ['public', 'Public'],
            ['members', 'Members only'],
          ]}
          onChange={setShow}
        />
      </div>

      {/* Kinds as pills with counts: one tap to narrow, and an empty kind is
          visibly empty rather than absent. */}
      <div className="kindpills" role="group" aria-label="Kind">
        <button type="button" aria-pressed={kind === 'all'} onClick={() => setKind('all')}>
          All <span>{docs.length}</span>
        </button>
        {kinds.map((k) => (
          <button
            key={k.id}
            type="button"
            aria-pressed={kind === k.id}
            onClick={() => setKind(kind === k.id ? 'all' : k.id)}
            disabled={!perKind.get(k.id)}
          >
            {k.label} <span>{perKind.get(k.id) ?? 0}</span>
          </button>
        ))}
      </div>

      {docs.length === 0 && <Nothing>Nothing published to Firestore yet.</Nothing>}
      {docs.length > 0 && shown.length === 0 && <Nothing>Nothing matches these filters.</Nothing>}

      {groups.map(({ kind: k, rows }) => (
        <section key={k.id} className="docgroup" aria-labelledby={`g-${k.id}`}>
          <h2 id={`g-${k.id}`}>
            {k.label} <span>{rows.length}</span>
          </h2>
          <ul className="doclist2">
            <AnimatePresence initial={false}>
              {rows.map((d) => (
                <DocItem
                  key={d.id}
                  row={d}
                  saving={saving === d.id}
                  onChange={(next) => change(d, next)}
                />
              ))}
            </AnimatePresence>
          </ul>
        </section>
      ))}

      <p className="contentnote">
        Changes here take effect immediately, with no deploy. Re-running <code>publish-docs</code>{' '}
        keeps the choice unless the markdown itself declares a <code>visibility</code>.
      </p>
    </AdminShell>
  )
}

function DocItem({
  row,
  saving,
  onChange,
}: {
  row: DocRow
  saving: boolean
  onChange: (next: string) => void
}) {
  const still = useReducedMotion()
  const [copied, setCopied] = useState(false)
  const isPublic = row.visibility === PUBLISHED

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(new URL(row.href, window.location.origin).href)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      // Clipboard refused; Open still gives the reader the URL.
    }
  }

  return (
    <motion.li
      layout={!still}
      initial={still ? false : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={still ? undefined : { opacity: 0, height: 0 }}
      data-public={isPublic || undefined}
    >
      <span className="vis" title={isPublic ? 'Public' : 'Members only'}>
        {isPublic ? <FiGlobe aria-hidden /> : <FiLock aria-hidden />}
      </span>

      <div className="main">
        <Link to={row.href} className="t">
          {row.title}
        </Link>
        {row.description && <p className="d">{row.description}</p>}
        <div className="meta">
          {row.date && <time dateTime={row.date}>{formatDate(row.date)}</time>}
          {row.agent && <span>{row.agent}</span>}
          {row.status && <span className="st">{row.status}</span>}
        </div>
      </div>

      <div className="actions">
        <Link to={row.href} className="iconbtn" aria-label={`Open ${row.title}`} title="Open">
          <FiExternalLink aria-hidden />
        </Link>
        {isPublic && (
          <button
            type="button"
            className="iconbtn"
            onClick={copy}
            aria-label="Copy public link"
            title="Copy public link"
          >
            {copied ? <FiCheck aria-hidden /> : <FiLink aria-hidden />}
          </button>
        )}
        <button
          type="button"
          className={'toggle' + (isPublic ? ' on' : '')}
          disabled={saving}
          onClick={() => onChange(isPublic ? DRAFT : PUBLISHED)}
        >
          {saving ? 'Saving…' : isPublic ? 'Make members-only' : 'Make public'}
        </button>
      </div>
    </motion.li>
  )
}

function Segmented<T extends string>({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string
  label: string
  value: T
  options: Array<[T, string]>
  onChange: (v: T) => void
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>
          {value === v && <motion.span layoutId={`seg-${id}`} className="segmark" />}
          <span>{text}</span>
        </button>
      ))}
    </div>
  )
}
