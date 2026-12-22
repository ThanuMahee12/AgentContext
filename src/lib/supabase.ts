/** The relational half: what connects documents, sessions, MRs and tickets.
 *
 *  Firestore holds the records; Supabase holds the links between them, written
 *  by AgentProbe when it publishes and pushes. Read only from here.
 *
 *  The key below is a publishable key, meant to ship in a browser. It reaches
 *  nothing by itself: every table has row level security, and the only policy
 *  that grants a read checks a Firebase ID token from this project, for the
 *  owner's address (supabase/migrations/0005_dashboard_read.sql in AgentProbe).
 *  So the client sends the signed-in user's Firebase token, never a Supabase
 *  session of its own.
 */

import { createClient } from '@supabase/supabase-js'

import { auth } from '../firebase'

const URL = 'https://jsfrlihcpklamoyejtae.supabase.co'
const PUBLISHABLE_KEY = 'sb_publishable_l_3B1a7ptd1UVngXFzWF0g_72kTgVFc'

export const supabase = createClient(URL, PUBLISHABLE_KEY, {
  accessToken: async () => (await auth.currentUser?.getIdToken()) ?? null,
})

/** A merge request, pull request or ticket, as AgentProbe recorded it. */
export interface Ref {
  id: number
  system: string
  kind: string
  external_id: string
  url: string | null
}

/** One record within two hops of the page being read. */
export interface Neighbour {
  kind: string
  id: string
  rel: string
  hops: number
}

export interface Trail {
  refs: Array<Ref & { rel: string }>
  records: Neighbour[]
}

/** Everything linked to a record, through the MRs and tickets between them. */
export async function neighbourhood(kind: string, id: string): Promise<Trail> {
  const { data, error } = await supabase.rpc('neighbourhood', { p_kind: kind, p_id: id })
  if (error) throw new Error(error.message)
  const rows = (data ?? []) as Neighbour[]

  const refRows = rows.filter((r) => r.kind === 'refs')
  const records = rows.filter((r) => r.kind !== 'refs')
  if (!refRows.length) return { refs: [], records }

  const ids = [...new Set(refRows.map((r) => Number(r.id)))]
  const res = await supabase.from('refs').select('id,system,kind,external_id,url').in('id', ids)
  if (res.error) throw new Error(res.error.message)
  // A direct relation ("reviews", "mentions") says more than "touches", so it
  // wins when a ref is reached both ways.
  const rel = new Map<number, string>()
  for (const r of refRows) {
    const n = Number(r.id)
    if (!rel.has(n) || r.rel !== 'touches') rel.set(n, r.rel)
  }
  return {
    refs: (res.data as Ref[]).map((r) => ({ ...r, rel: rel.get(r.id) ?? '' })),
    records,
  }
}
