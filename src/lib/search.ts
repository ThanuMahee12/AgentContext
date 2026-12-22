/** Keyword search over what the browser already holds.
 *
 *  Documents are loaded for every member by `useContent`, and sessions for a
 *  collaborator by `useArchive`, so search is a pass over memory rather than a
 *  query - instant, and it cannot reach anything the rules did not already
 *  hand this reader.
 *
 *  Every term must match somewhere (AND), so adding a word narrows. Where it
 *  matches decides rank: a title hit beats a tag, a tag beats the description,
 *  the description beats the body. Ties go to the newer document.
 */

import type { Doc, Kind } from './sections'
import type { Session } from '../types'

export interface Hit {
  key: string
  group: string
  title: string
  snippet: string
  href: string
  date: string
  score: number
}

export function terms(query: string): string[] {
  return [
    ...new Set(
      query
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length > 1),
    ),
  ]
}

/** Markdown reduced to the words a reader sees, for matching and snippets. */
function plain(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`|~-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Around the first place any term appears, or the opening if none does. */
function snippet(text: string, ts: string[], width = 140): string {
  const low = text.toLowerCase()
  let at = -1
  for (const t of ts) {
    const i = low.indexOf(t)
    if (i >= 0 && (at < 0 || i < at)) at = i
  }
  if (at < 0) return text.slice(0, width)
  let start = Math.max(0, at - 40)
  // Begin on a word, not halfway through one.
  if (start > 0) {
    const space = text.indexOf(' ', start)
    if (space >= 0 && space < at) start = space + 1
  }
  return (
    (start ? '…' : '') + text.slice(start, start + width) + (start + width < text.length ? '…' : '')
  )
}

function score(ts: string[], fields: Array<[string, number]>): number {
  let total = 0
  for (const t of ts) {
    let best = 0
    for (const [text, weight] of fields) if (text.includes(t)) best = Math.max(best, weight)
    if (!best) return 0 // AND: a term found nowhere rules the record out
    total += best
  }
  return total
}

export function searchDocs(docs: Array<Doc & { kindMeta: Kind }>, query: string): Hit[] {
  const ts = terms(query)
  if (!ts.length) return []
  const out: Hit[] = []
  for (const d of docs) {
    const body = plain(d.body ?? '')
    const title = d.title.toLowerCase()
    const s = score(ts, [
      [title, 10],
      [(d.tags ?? []).join(' ').toLowerCase(), 6],
      [(d.description ?? '').toLowerCase(), 3],
      [body.toLowerCase(), 1],
    ])
    if (!s) continue
    out.push({
      key: `${d.kind}/${d.id}`,
      group: d.kindMeta.label,
      title: d.title,
      snippet: snippet(d.description ? `${d.description} — ${body}` : body, ts),
      href: `${d.kindMeta.path}/${d.path}`,
      date: d.date,
      // Starting the title with the first term is the strongest signal a
      // keyword can give; it is usually the page someone is looking for.
      score: s + (title.startsWith(ts[0]) ? 5 : 0),
    })
  }
  return out.sort((a, b) => b.score - a.score || b.date.localeCompare(a.date))
}

export function searchSessions(sessions: Session[], query: string): Hit[] {
  const ts = terms(query)
  if (!ts.length) return []
  const out: Hit[] = []
  for (const s of sessions) {
    if (s.is_sidechain) continue
    const preview = s.preview ?? ''
    const sc = score(ts, [
      [(s.project ?? '').toLowerCase(), 8],
      [`${s.git_branch ?? ''} ${s.provider} ${s.os_user}`.toLowerCase(), 4],
      [(s.cwd ?? '').toLowerCase(), 2],
      [preview.toLowerCase(), 2],
    ])
    if (!sc) continue
    out.push({
      key: `session/${s.session_id}`,
      group: 'Sessions',
      title: `${s.project} · ${s.session_id.slice(0, 8)}`,
      snippet: snippet(preview || s.cwd || '', ts),
      href: `/admin?session=${encodeURIComponent(s.session_id)}`,
      date: s.date ?? s.started ?? '',
      score: sc,
    })
  }
  return out.sort((a, b) => b.score - a.score || b.date.localeCompare(a.date))
}

/** A string split into plain and matched runs, for <mark>-ing the terms. */
export function highlight(text: string, ts: string[]): Array<{ text: string; hit: boolean }> {
  if (!ts.length) return [{ text, hit: false }]
  const re = new RegExp(
    `(${ts.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`,
    'gi',
  )
  return text
    .split(re)
    .filter(Boolean)
    .map((part) => ({ text: part, hit: ts.includes(part.toLowerCase()) }))
}
