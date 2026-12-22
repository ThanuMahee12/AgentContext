import { useState } from 'react'
import { Link } from 'react-router-dom'

import { formatDate } from '../lib/format'
import { PUBLISHED, DRAFT, useSetVisibility } from '../lib/queries'
import { kinds, resolveRef, type Doc, type Kind, type Review } from '../lib/sections'
import type { Sections } from '../lib/useContent'

/** Sources worth a button of their own. A generic web link stays in the
 *  Links list, where its sentence explains it; these are where the work is. */
const PRIMARY_SOURCES = ['gitlab', 'github', 'jira', 'clickup', 'notion']

function primaryLink(item: Doc): { href: string; label: string } | undefined {
  const r = item.review
  if (r?.link) {
    return { href: r.link, label: `Open ${r.type === 'PR' ? 'PR #' : 'MR !'}${r.num}` }
  }
  if (item.url) return { href: item.url, label: 'Open link' }
  const l = item.links.find((x) => PRIMARY_SOURCES.includes(x.source))
  return l ? { href: l.url, label: `Open in ${l.source}` } : undefined
}

/**
 * The way out of a page, at the top of it.
 *
 * Links used to be reachable only at the bottom, under the whole body - on a
 * phone that is several screens of scrolling to reach the MR the page is about.
 * Below 860px the bar sticks to the bottom edge, inside thumb reach.
 */
export function OpenOut({ item }: { item: Doc }) {
  const [copied, setCopied] = useState(false)
  const primary = primaryLink(item)

  const share = async () => {
    const url = window.location.href
    try {
      if (navigator.share) {
        await navigator.share({ title: item.title, url })
        return
      }
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      // A dismissed share sheet rejects; that is the reader changing their mind.
    }
  }

  return (
    <div className="openout">
      {primary && (
        <a className="go" href={primary.href} target="_blank" rel="noreferrer noopener">
          {primary.label}
          <span aria-hidden>↗</span>
        </a>
      )}
      <button type="button" className="share" onClick={share}>
        {copied ? 'Link copied' : 'Share'}
      </button>
    </div>
  )
}

const SEVERITY_ORDER = ['critical', 'high', 'medium', 'low', 'nit']

/** A review's verdict and its comments, as cards rather than a table: a table
 *  of file, line, severity, status and body does not fit a phone at all. */
export function ReviewPanel({ review }: { review: Review }) {
  const comments = [...(review.comments ?? [])].sort(
    (a, b) =>
      SEVERITY_ORDER.indexOf(a.severity ?? 'nit') - SEVERITY_ORDER.indexOf(b.severity ?? 'nit'),
  )
  const open = comments.filter((c) => c.status === 'open' || c.status === 'not_satisfied').length

  return (
    <section className="reviewpanel" aria-label="Review">
      <dl className="facts">
        <div>
          <dt>Repo</dt>
          <dd>{review.repo}</dd>
        </div>
        {review.severity && (
          <div>
            <dt>Severity</dt>
            <dd>
              <span className="sev" data-sev={review.severity}>
                {review.severity}
              </span>
            </dd>
          </div>
        )}
        {review.my_status && (
          <div>
            <dt>Verdict</dt>
            <dd>{review.my_status.replace(/_/g, ' ')}</dd>
          </div>
        )}
        <div>
          <dt>Open</dt>
          <dd>
            {open} of {comments.length}
          </dd>
        </div>
      </dl>

      {comments.length > 0 && (
        <ul className="comments">
          {comments.map((c, n) => (
            <li key={n} data-status={c.status}>
              <div className="where">
                {c.severity && (
                  <span className="sev" data-sev={c.severity}>
                    {c.severity}
                  </span>
                )}
                <code>{c.file ? `${c.file}${c.line ? `:${c.line}` : ''}` : 'summary'}</code>
                {c.author && <span className="who">{c.author}</span>}
                {c.status && <span className="state">{c.status.replace(/_/g, ' ')}</span>}
              </div>
              {c.body && <p>{c.body}</p>}
              {c.unmet && (
                <p className="unmet">
                  <strong>Still unmet:</strong> {c.unmet}
                </p>
              )}
              {c.url && (
                <a href={c.url} target="_blank" rel="noreferrer noopener">
                  View on the {review.type === 'PR' ? 'PR' : 'MR'} ↗
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * A topic as a dashboard: everything that points at it, grouped by kind.
 *
 * Backlinks are computed by the publisher, so this needs no list kept by hand.
 * A backlink to a draft is not shown - it is simply not public yet.
 */
export function TopicDashboard({ item, content }: { item: Doc; content: Sections }) {
  const groups = new Map<Kind, Doc[]>()
  for (const ref of item.backlinks) {
    const r = resolveRef(ref)
    const d = r && content[r.kind.id].find((x) => x.id === r.id)
    if (!r || !d) continue
    groups.set(r.kind, [...(groups.get(r.kind) ?? []), d])
  }
  if (!groups.size) return null

  // Section order, so the dashboard reads the same way as the nav.
  const ordered = kinds.filter((k) => groups.has(k))
  for (const k of ordered) groups.get(k)!.sort((a, b) => (b.date || '').localeCompare(a.date || ''))

  return (
    <section className="topicdash" aria-label="Everything on this topic">
      <ul className="counts">
        {ordered.map((k) => (
          <li key={k.id}>
            <a href={`#on-${k.id}`}>
              <span className="n">{groups.get(k)!.length}</span>
              <span className="l">{k.label}</span>
            </a>
          </li>
        ))}
      </ul>

      {ordered.map((k) => (
        <div key={k.id} id={`on-${k.id}`} className="group">
          <h2>{k.label}</h2>
          <ul className="cards">
            {groups.get(k)!.map((d) => (
              <li key={d.id}>
                <Link to={`${k.path}/${d.path}`}>
                  <span className="head">
                    <span className="t">{d.title}</span>
                    {(d.severity || d.status) && (
                      <span className="status">{d.severity || d.status}</span>
                    )}
                  </span>
                  {d.description && <span className="d">{d.description}</span>}
                  {d.date && (
                    <span className="foot">
                      <time dateTime={d.date}>{formatDate(d.date)}</time>
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}

/**
 * Who can read this page, and for an admin, the switch that changes it.
 *
 * Public means "anyone with the link", never "listed": a signed-out visitor
 * cannot browse the site at all, so making a page public is exactly the act of
 * handing someone its URL. Hence the copy button sits beside the switch.
 */
export function Visibility({ item, admin }: { item: Doc; admin: boolean }) {
  const set = useSetVisibility()
  const [copied, setCopied] = useState(false)
  const isPublic = item.visibility === PUBLISHED
  const collection = kinds.find((k) => k.id === item.kind)!.collection
  const busy = set.isPending

  const toggle = () => {
    if (
      !isPublic &&
      !confirm(`Make "${item.title}" public?\n\nAnyone with the link will be able to read it.`)
    )
      return
    set.mutate({ id: `${collection}/${item.id}`, visibility: isPublic ? DRAFT : PUBLISHED })
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      // Clipboard refused (insecure context or permission); the URL bar has it.
    }
  }

  return (
    <div className="visibility" data-public={isPublic || undefined}>
      <span className="state">{isPublic ? 'Public · anyone with the link' : 'Members only'}</span>
      {admin && (
        <button type="button" onClick={toggle} disabled={busy}>
          {busy ? 'Saving…' : isPublic ? 'Make members-only' : 'Make public'}
        </button>
      )}
      {admin && isPublic && (
        <button type="button" onClick={copy}>
          {copied ? 'Link copied' : 'Copy public link'}
        </button>
      )}
      {set.error && <span className="err">{(set.error as Error).message}</span>}
    </div>
  )
}
