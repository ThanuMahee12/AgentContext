import { motion, useReducedMotion } from 'framer-motion'
import { Link } from 'react-router-dom'
import {
  FiCheckSquare,
  FiEdit3,
  FiFileText,
  FiGitPullRequest,
  FiTerminal,
  FiVideo,
} from 'react-icons/fi'
import type { IconType } from 'react-icons'

import { formatTime } from '../lib/format'
import { useEod, type EodItem, type EodNote } from '../lib/queries'

const SECTIONS: Array<{ type: EodItem['type']; label: string; icon: IconType }> = [
  { type: 'session', label: 'Sessions', icon: FiTerminal },
  { type: 'meeting', label: 'Meetings', icon: FiVideo },
  { type: 'ref', label: 'MRs and tickets', icon: FiGitPullRequest },
  { type: 'doc', label: 'Published', icon: FiFileText },
  { type: 'task', label: 'Tasks', icon: FiCheckSquare },
  { type: 'note', label: 'Notes', icon: FiEdit3 },
]

/**
 * The end-of-day note for a day, as AgentProbe published it at 17:00.
 *
 * Everything in it is a record, not a summary someone wrote: a session's line
 * is the first thing asked of it, a meeting appears because its link did. One
 * note per machine that worked that day, so two boxes never merge into a
 * story neither of them told.
 */
export default function EodNotes({ date }: { date: string }) {
  const { data = [], isPending, error } = useEod(date, true)

  if (isPending) return null
  if (error) return <p className="eodnote-empty">Could not load the end-of-day note.</p>
  if (!data.length) {
    return (
      <p className="eodnote-empty">
        No end-of-day note for this day. It is written at 17:00 New York time on days with activity.
      </p>
    )
  }
  return (
    <>
      {data.map((n) => (
        <Note key={n.id} note={n} />
      ))}
    </>
  )
}

function Note({ note }: { note: EodNote }) {
  const still = useReducedMotion()
  return (
    <motion.section
      className="eodnote"
      initial={still ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      aria-label={`End of day, ${note.host}`}
    >
      <header>
        <div>
          <h3>End of day</h3>
          <p>
            {note.os_user}@{note.host.split('.')[0]} · updated {formatTime(note.generated_at)}
          </p>
        </div>
        <ul className="eodcounts">
          {SECTIONS.filter((s) => note.counts?.[s.type]).map((s) => (
            <li key={s.type}>
              <b>{note.counts[s.type]}</b> {s.label.toLowerCase()}
            </li>
          ))}
          {note.failed > 0 && (
            <li className="bad">
              <b>{note.failed}</b> failed
            </li>
          )}
        </ul>
      </header>

      {note.projects?.length > 0 && (
        <ul className="eodprojects">
          {note.projects.map((p) => (
            <li key={p.project}>
              <span className="name">{p.project}</span>
              <span className="n">
                {p.sessions} session{p.sessions === 1 ? '' : 's'} · {p.commands} cmd
                {p.failed ? ` · ${p.failed} failed` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}

      {SECTIONS.map(({ type, label, icon: Icon }) => {
        const items = note.items?.[type] ?? []
        if (!items.length) return null
        return (
          <div key={type} className="eodsection">
            <h4>
              <Icon aria-hidden /> {label} <span>{items.length}</span>
            </h4>
            <ul>
              {items.map((it) => (
                <li key={it.id}>
                  <Item it={it} />
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </motion.section>
  )
}

function Item({ it }: { it: EodItem }) {
  const title = <span className="t">{it.title}</span>
  // A session links into the archive, which is this app; everything else is
  // somewhere else and opens in a new tab.
  const inApp = it.url.includes('/admin?session=')
  const head = !it.url ? (
    title
  ) : inApp ? (
    <Link to={it.url.slice(it.url.indexOf('/admin'))}>{title}</Link>
  ) : (
    <a href={it.url} target="_blank" rel="noreferrer noopener">
      {title}
    </a>
  )
  return (
    <>
      {head}
      {it.type === 'session' && (
        <span className="meta">
          {it.commands ?? 0} cmd{it.failed ? ` · ${it.failed} failed` : ''}
          {it.files?.length ? ` · ${it.files.length} file${it.files.length === 1 ? '' : 's'}` : ''}
        </span>
      )}
      {it.severity && <span className="meta">{it.severity}</span>}
      {it.summary && <p>{it.summary}</p>}
    </>
  )
}
