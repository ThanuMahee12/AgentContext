import type { User } from 'firebase/auth'

import AdminShell from './AdminShell'
import Title from '../components/Title'
import { Chip, Failure, Loading, Nothing } from '../components/State'
import { describeError, useReviews, type ReviewRow } from '../lib/queries'
import { formatDate } from '../lib/format'
import type { ReviewComment } from '../lib/sections'

/** Severities that block a merge, per the mr-review skill. */
const BLOCKING = ['critical', 'high']
const UNRESOLVED = ['open', 'not_satisfied']

const unresolved = (c: ReviewComment) => UNRESOLVED.includes(c.status ?? 'open')

/**
 * What still needs doing across every review.
 *
 * A review is "done" only when its comments are resolved, not when it was
 * written, so the queue is ordered by what blocks a merge: unresolved
 * critical/high comments first, then anything else still open, then the rest.
 * Drafts are included - a review nobody has published yet is exactly the one
 * most likely to still need work.
 */
export default function ReviewQueue({ user }: { user: User | null }) {
  const { data = [], isPending, error } = useReviews()

  if (isPending) {
    return (
      <AdminShell user={user}>
        <Loading page>Loading reviews…</Loading>
      </AdminShell>
    )
  }

  const scored = data
    .map((r) => {
      const open = (r.review.comments ?? []).filter(unresolved)
      const blocking = open.filter((c) => BLOCKING.includes(c.severity ?? ''))
      return { r, open, blocking }
    })
    .sort(
      (a, b) =>
        b.blocking.length - a.blocking.length ||
        b.open.length - a.open.length ||
        b.r.date.localeCompare(a.r.date),
    )
  const blockingCount = scored.filter((s) => s.blocking.length).length

  return (
    <AdminShell user={user}>
      <Title>Review queue</Title>
      <header className="dayhead" style={{ marginBottom: 16 }}>
        <div>
          <h1 style={{ margin: 0 }}>Review queue</h1>
          <p className="lede" style={{ margin: '4px 0 0' }}>
            {data.length} review{data.length === 1 ? '' : 's'} ·{' '}
            <strong>{blockingCount} blocked</strong> on a critical or high comment
          </p>
        </div>
      </header>

      {error && <Failure title="Could not load reviews." detail={describeError(error)} />}
      {!error && data.length === 0 && (
        <Nothing>No reviews yet. Run /mr-review on a merge request to start one.</Nothing>
      )}

      <ul className="queue">
        {scored.map(({ r, open, blocking }) => (
          <QueueItem key={r.id} row={r} open={open} blocking={blocking.length} />
        ))}
      </ul>
    </AdminShell>
  )
}

function QueueItem({
  row,
  open,
  blocking,
}: {
  row: ReviewRow
  open: ReviewComment[]
  blocking: number
}) {
  const rv = row.review
  const label = `${rv.type === 'PR' ? 'PR #' : 'MR !'}${rv.num}`
  return (
    <li data-blocked={blocking > 0 || undefined}>
      <div className="qhead">
        <span className="qrepo">{rv.repo}</span>
        {rv.severity && (
          <span className="sev" data-sev={rv.severity}>
            {rv.severity}
          </span>
        )}
        {rv.my_status && <Chip>{rv.my_status.replace(/_/g, ' ')}</Chip>}
        <Chip>{row.visibility}</Chip>
        {row.date && <time dateTime={row.date}>{formatDate(row.date)}</time>}
      </div>
      <h3>
        {label} · {rv.title}
      </h3>

      {open.length > 0 ? (
        <ul className="qopen">
          {open.map((c, n) => (
            <li key={n}>
              {c.severity && (
                <span className="sev" data-sev={c.severity}>
                  {c.severity}
                </span>
              )}
              <code>{c.file ? `${c.file}${c.line ? `:${c.line}` : ''}` : 'summary'}</code>
              <span>{c.unmet || c.body}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="qdone">Every comment resolved.</p>
      )}

      {rv.link && (
        <a className="qgo" href={rv.link} target="_blank" rel="noreferrer noopener">
          Open {label} ↗
        </a>
      )}
    </li>
  )
}
