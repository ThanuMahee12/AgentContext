/** Every server read in the app, as hooks.
 *
 * CLAUDE.md is explicit that server state goes through TanStack Query and never
 * through `useEffect` + `useState`, but three screens still did it by hand:
 * Admin, ContentAdmin and Published each carried their own
 * loading/error/data triple, their own fetch-on-mount effect, and their own
 * spelling of "what went wrong". Catchup went further and re-implemented
 * Admin's archive read inside its own `queryFn`.
 *
 * Collecting them here means a screen asks for data and gets caching,
 * deduplication and a shared error shape for free - and the same read from two
 * screens is one request, which is the whole reason the query client exists.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  updateDoc,
  where,
} from 'firebase/firestore'

import { db } from '../firebase'
import { isCollaborator, useAuth } from './auth'
import { getPublished } from './published'
import { keys } from './queryClient'
import { kinds, type KindId, type Review } from './sections'
import { normalize } from './useContent'
import { getSource } from './source'
import type { ContextItem, PublishedPage, Session } from '../types'

const source = getSource()

/** Firebase errors carry a machine code and a long message; the code is what
 *  identifies the fault, so it wins when present. */
export function describeError(err: unknown): string {
  const e = err as { code?: string; message?: string }
  return e?.code ? e.code : (e?.message ?? String(err)).slice(0, 120)
}

// ---------------------------------------------------------------------------
// The private archive

export interface Archive {
  sessions: Session[]
  context: ContextItem[]
  /** Human-readable notes about the halves that failed, if any. */
  problems: string[]
}

/**
 * Sessions and extracted links together.
 *
 * Settled, not `all`. A rejection in either half used to empty both, which
 * rendered as "No sessions captured yet" - indistinguishable from an empty
 * database. A permission error and having no data must not look the same, so
 * this resolves with whatever succeeded and reports the rest in `problems`.
 *
 * That also means the query itself rarely rejects, so callers read `problems`
 * rather than `isError`.
 */
export function useArchive({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: keys.archive,
    enabled,
    queryFn: async (): Promise<Archive> => {
      const [s, c] = await Promise.allSettled([source.sessions(), source.context()])
      const problems: string[] = []
      if (s.status === 'rejected') problems.push(`sessions: ${describeError(s.reason)}`)
      if (c.status === 'rejected') problems.push(`links: ${describeError(c.reason)}`)
      return {
        sessions: s.status === 'fulfilled' ? s.value : [],
        context: c.status === 'fulfilled' ? c.value : [],
        problems,
      }
    },
  })
}

// ---------------------------------------------------------------------------
// Public per-day counts

export interface Totals {
  date: string
  sessions: number
  messages: number
  commands: number
  files: number
  failed: number
}

/** Counts per day, and nothing else. This is the one private-adjacent thing a
 *  signed-out visitor is allowed to see, so it is read from its own public
 *  collection rather than derived from the archive. */
export function useDailyTotals() {
  return useQuery({
    queryKey: keys.daily,
    queryFn: async (): Promise<Record<string, Totals>> => {
      const snap = await getDocs(collection(db, 'daily'))
      const out: Record<string, Totals> = {}
      for (const d of snap.docs) {
        const v = d.data() as Partial<Totals>
        out[d.id] = {
          date: d.id,
          sessions: Number(v.sessions ?? 0),
          messages: Number(v.messages ?? 0),
          commands: Number(v.commands ?? 0),
          files: Number(v.files ?? 0),
          failed: Number(v.failed ?? 0),
        }
      }
      return out
    },
  })
}

// ---------------------------------------------------------------------------
// Documents, and promoting one

export const PUBLISHED = 'published'
export const DRAFT = 'draft'

export interface DocRow {
  /** `collection/docId` - document ids are only unique within a kind. */
  id: string
  collection: string
  docId: string
  title: string
  section: string
  date: string
  status: string
  visibility: string
  agent: string
  description: string
  /** The kind, for grouping, and where the document's page lives. */
  kind: KindId
  href: string
}

/** Every document in every content collection, drafts included. Requires
 *  being signed in: the rule allows an unpublished document only to
 *  `canView()`. */
export function useDocs() {
  return useQuery({
    queryKey: keys.allDocs,
    queryFn: async (): Promise<DocRow[]> => {
      const snaps = await Promise.all(kinds.map((k) => getDocs(collection(db, k.collection))))
      const rows = snaps.flatMap((snap, n) =>
        snap.docs.map((d) => {
          const v = d.data() as Partial<DocRow>
          return {
            id: `${kinds[n].collection}/${d.id}`,
            collection: kinds[n].collection,
            docId: d.id,
            title: v.title || d.id,
            section: kinds[n].label,
            date: v.date || '',
            status: v.status || '',
            // Absent means draft. The publisher and the security rule both treat
            // it that way; showing it as anything else here would mislead.
            visibility: v.visibility || DRAFT,
            agent: v.agent || '',
            description: v.description || '',
            kind: kinds[n].id,
            // The same undated path the section page resolves, so the link
            // lands on the document rather than on its section root.
            href: `${kinds[n].path}/${normalize(d.data(), kinds[n].id, d.id).path}`,
          }
        }),
      )
      rows.sort(
        (a, b) => (b.date || '').localeCompare(a.date || '') || a.title.localeCompare(b.title),
      )
      return rows
    },
  })
}

/** Promote a document to the public page, or pull it back.
 *
 *  Writes the cache directly on success instead of invalidating: the new value
 *  is known, and a refetch here would re-read every document to learn one
 *  field. The row stays put while it updates, which matters on a list the
 *  reader is working down. */
export function useSetVisibility() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, visibility }: { id: string; visibility: string }) => {
      const [coll, docId] = id.split('/')
      await updateDoc(doc(db, coll, docId), { visibility })
      return { id, visibility }
    },
    onSuccess: ({ id, visibility }) => {
      client.setQueryData<DocRow[]>(keys.allDocs, (cur) =>
        cur?.map((d) => (d.id === id ? { ...d, visibility } : d)),
      )
      // The members' list carries visibility too, and a document page reads
      // its badge from there, so it must be re-read rather than served stale.
      client.invalidateQueries({ queryKey: keys.memberDocs })
    },
  })
}

// ---------------------------------------------------------------------------
// A single published page

/** `null` is a real, cacheable answer here - "this slug is not published" is
 *  what the Not-found view renders, not an error state. */
export function usePublishedPage(slug: string) {
  return useQuery({
    queryKey: keys.published(slug),
    enabled: !!slug,
    queryFn: (): Promise<PublishedPage | null> => getPublished(slug),
  })
}

export interface ReviewRow {
  id: string
  title: string
  date: string
  visibility: string
  review: Review
}

/** Every review, drafts included - the queue is where unfinished ones live.
 *  Signed in only, for the same reason as `useDocs`. */
export function useReviews() {
  return useQuery({
    queryKey: keys.reviews,
    queryFn: async (): Promise<ReviewRow[]> => {
      const snap = await getDocs(collection(db, 'reviews'))
      return snap.docs
        .map((d) => {
          const v = d.data()
          return {
            id: d.id,
            title: String(v.title || d.id),
            date: String(v.date || ''),
            visibility: String(v.visibility || DRAFT),
            review: (v.review ?? {}) as Review,
          }
        })
        .filter((r) => r.review.num)
    },
  })
}

export interface EodItem {
  id: string
  type: 'session' | 'meeting' | 'ref' | 'doc' | 'task' | 'note'
  ts: string
  title: string
  summary: string
  url: string
  project?: string
  provider?: string
  commands?: number
  failed?: number
  files?: string[]
  kind?: string
  severity?: string
  manual?: boolean
}

export interface EodNote {
  id: string
  date: string
  host: string
  os_user: string
  generated_at: string
  counts: Record<EodItem['type'], number>
  commands: number
  failed: number
  projects: Array<{ project: string; sessions: number; commands: number; failed: number }>
  items: Record<EodItem['type'], EodItem[]>
}

/** A day's end-of-day notes - one per machine that worked that day.
 *  Collaborators only; the rules refuse everyone else. */
export function useEod(date: string, enabled: boolean) {
  return useQuery({
    queryKey: keys.eod(date),
    enabled: enabled && !!date,
    queryFn: async (): Promise<EodNote[]> => {
      const snap = await getDocs(query(collection(db, 'eod'), where('date', '==', date)))
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EodNote, 'id'>) }))
    },
  })
}

/** The newest note anywhere, for the "new" marker beside Daily Catchup. */
export function useLatestEod(enabled: boolean) {
  return useQuery({
    queryKey: keys.eodLatest,
    enabled,
    staleTime: 60_000,
    queryFn: async (): Promise<EodNote | null> => {
      const snap = await getDocs(
        query(collection(db, 'eod'), orderBy('generated_at', 'desc'), limit(1)),
      )
      const d = snap.docs[0]
      return d ? { id: d.id, ...(d.data() as Omit<EodNote, 'id'>) } : null
    },
  })
}

const SEEN_KEY = 'agentix:eod-seen'

/** When the reader last opened Daily Catchup. Per browser, and only a
 *  convenience: losing it shows the marker once more, nothing worse. */
export function markEodSeen() {
  try {
    localStorage.setItem(SEEN_KEY, new Date().toISOString())
  } catch {}
}

export function eodSeenAt(): string {
  try {
    return localStorage.getItem(SEEN_KEY) ?? ''
  } catch {
    return ''
  }
}

/** True when a note was published after the reader last opened Catchup. */
export function useEodFresh(): boolean {
  const { role } = useAuth()
  const { data } = useLatestEod(isCollaborator(role))
  return Boolean(data && data.generated_at > eodSeenAt())
}
